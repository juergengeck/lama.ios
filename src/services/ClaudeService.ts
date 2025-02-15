import type { LLMSettings } from '@src/recipes/llm-types';
import type { JournalEntry } from '@src/recipes/JournalRecipes';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager';
import type { OneObjectTypeNames } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';

interface ClaudeMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface ClaudeResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  content: string;
  model: string;
  stop_reason: string | null;
  stop_sequence: string | null;
  usage: {
    input_tokens: number;
    output_tokens: number;
  };
}

export class ClaudeAPIError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly param?: string
  ) {
    super(message);
    this.name = 'ClaudeAPIError';
  }
}

/**
 * Service for interacting with Anthropic's Claude API
 */
export class ClaudeService {
  private apiKey: string;
  private model: string;
  private email: string;
  private baseUrl = 'https://api.anthropic.com/v1/messages';
  private channelManager: ChannelManager;
  private personId: SHA256IdHash<OneObjectTypeNames>;

  constructor(settings: LLMSettings, channelManager: ChannelManager, personId: SHA256IdHash<OneObjectTypeNames>) {
    if (settings.type !== 'anthropic') {
      throw new Error('Invalid settings type for Claude service');
    }
    this.apiKey = settings.apiKey || '';
    this.model = settings.model;
    this.email = settings.email || '';
    this.channelManager = channelManager;
    this.personId = personId;
  }

  /**
   * Update service settings
   */
  public updateSettings(settings: LLMSettings): void {
    if (settings.type !== 'anthropic') {
      throw new Error('Invalid settings type for Claude service');
    }
    this.apiKey = settings.apiKey || '';
    this.model = settings.model;
    this.email = settings.email || '';
  }

  /**
   * Clean up resources
   */
  public async shutdown(): Promise<void> {
    // Nothing to clean up for now
  }

  private async addJournalEntry(data: {
    messageId: string;
    content: string;
    role: 'user' | 'assistant';
    tokens?: number;
  }): Promise<void> {
    const entry: JournalEntry = {
      $type$: 'JournalEntry',
      $version$: 1,
      timestamp: Date.now(),
      type: data.role === 'user' ? 'llm-user-message' : 'llm-assistant-message',
      data: {
        content: data.content,
        tokens: data.tokens || 0
      }
    };

    await this.channelManager.postToChannel('journal', entry);
  }

  private async handleResponse(response: Response): Promise<any> {
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error?.message || 'API request failed');
    }
    return response.json();
  }

  public async sendMessage(message: string): Promise<string> {
    try {
      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: 'user', content: message }],
          max_tokens: 4096
        })
      });

      const data = await this.handleResponse(response);
      
      await this.addJournalEntry({
        messageId: data.id,
        content: message,
        role: 'user'
      });

      const tokens = data.usage?.total_tokens;
      const tokenCount = typeof tokens === 'string' ? parseInt(tokens, 10) : typeof tokens === 'number' ? tokens : 0;

      await this.addJournalEntry({
        messageId: data.id,
        content: data.content[0].text,
        role: 'assistant',
        tokens: tokenCount
      });

      return data.content[0].text;
    } catch (error) {
      console.error('Failed to send message to Claude:', error);
      await this.addJournalEntry({
        messageId: 'error',
        content: error instanceof Error ? error.message : 'Unknown error',
        role: 'assistant'
      });
      throw error;
    }
  }

  async chat(
    messages: ClaudeMessage[], 
    temperature: number = 0.7, 
    maxTokens: number = 4096
  ): Promise<ClaudeResponse> {
    try {
      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2024-02-15'
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature,
          max_tokens: maxTokens
        })
      });

      const data = await this.handleResponse(response);

      await this.addJournalEntry({
        messageId: data.id,
        content: data.usage.total_tokens.toString(),
        role: 'assistant'
      });

      return data;
    } catch (err) {
      console.error('[ClaudeService] Chat error:', err);
      throw err;
    }
  }

  async streamChat(
    messages: ClaudeMessage[], 
    onToken: (token: string) => void,
    temperature: number = 0.7,
    maxTokens: number = 4096
  ): Promise<ClaudeResponse> {
    try {
      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2024-02-15'
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          temperature,
          max_tokens: maxTokens,
          stream: true
        })
      });

      if (!response.ok) {
        const error = await response.json();
        const apiError = new ClaudeAPIError(
          error.error?.message || 'Failed to communicate with Claude',
          response.status,
          error.error?.type,
          error.error?.param
        );

        await this.addJournalEntry({
          messageId: error.error?.message_id || 'unknown',
          content: apiError.message,
          role: 'assistant'
        });

        throw apiError;
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Failed to get response reader');
      }

      let fullResponse: ClaudeResponse | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        // Parse the chunk and extract the token
        const chunk = new TextDecoder().decode(value);
        const lines = chunk.split('\n').filter(line => line.trim());
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = JSON.parse(line.slice(6));
            if (data.type === 'message_start') {
              fullResponse = data;
              await this.addJournalEntry({
                messageId: data.message.id,
                content: '',
                role: 'user'
              });
            } else if (data.type === 'content_block_start') {
              // Handle content block start
            } else if (data.type === 'content_block_delta') {
              onToken(data.delta?.text || '');
            } else if (data.type === 'message_delta') {
              if (fullResponse) {
                Object.assign(fullResponse, data.delta);
              }
            } else if (data.type === 'message_stop') {
              if (fullResponse) {
                await this.addJournalEntry({
                  messageId: fullResponse.id,
                  content: data.usage?.total_tokens.toString(),
                  role: 'assistant'
                });
              }
            }
          }
        }
      }

      if (!fullResponse) {
        throw new Error('No response received from Claude');
      }

      return fullResponse;
    } catch (err) {
      console.error('[ClaudeService] Stream chat error:', err);
      throw err;
    }
  }
} 
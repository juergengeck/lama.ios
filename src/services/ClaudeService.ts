import type { AnthropicSettings } from '@src/recipes/llm-types';
import type { JournalEntry } from '@src/recipes/JournalRecipes';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { PersonId } from '@refinio/one.core/lib/recipes.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager';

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

export class ClaudeService {
  private apiKey: string;
  private model: AnthropicSettings['model'];
  private baseUrl = 'https://api.anthropic.com/v1/messages';
  private channelManager: ChannelManager;
  private personId: SHA256IdHash<PersonId>;

  constructor(
    apiKey: string, 
    model: AnthropicSettings['model'],
    channelManager: ChannelManager,
    personId: SHA256IdHash<PersonId>
  ) {
    this.apiKey = apiKey;
    this.model = model;
    this.channelManager = channelManager;
    this.personId = personId;
  }

  private async addJournalEntry(data: {
    type: 'api.request' | 'api.response' | 'api.error';
    messageId: string;
    tokens?: number;
    error?: string;
  }): Promise<void> {
    const entry: JournalEntry = {
      $type$: 'JournalEntry',
      $version$: 1,
      type: 'claude.api',
      timestamp: Date.now(),
      data: {
        ...data,
        personId: this.personId,
        model: this.model
      }
    };

    const id = await calculateIdHashOfObj(entry);
    await this.channelManager.postToChannel('journal', {
      ...entry,
      id
    });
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

      const data = await response.json();

      if (!response.ok) {
        const error = new ClaudeAPIError(
          data.error?.message || 'Failed to communicate with Claude',
          response.status,
          data.error?.type,
          data.error?.param
        );

        await this.addJournalEntry({
          type: 'api.error',
          messageId: data.error?.message_id || 'unknown',
          error: error.message
        });

        throw error;
      }

      await this.addJournalEntry({
        type: 'api.response',
        messageId: data.id,
        tokens: data.usage.total_tokens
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
          type: 'api.error',
          messageId: error.error?.message_id || 'unknown',
          error: apiError.message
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
                type: 'api.request',
                messageId: data.message.id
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
                  type: 'api.response',
                  messageId: fullResponse.id,
                  tokens: data.usage?.total_tokens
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
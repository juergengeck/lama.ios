import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { AIAssistantTopic, AIProviderConfig, AISummaryConfig } from '../types/ai.js';
import type { Message } from '@refinio/one.models/lib/models/Chat/Message.js';

const DEFAULT_SUMMARY_CONFIG: AISummaryConfig = {
  enabled: true,
  interval: 50,  // Generate summary every 50 messages
  maxLength: 500,
  style: 'concise'
};

/**
 * Model for managing AI assistant functionality
 * Coordinates between different AI providers and manages summaries
 */
export class AIAssistantModel extends TopicModel {
  protected declare _topic: AIAssistantTopic;

  constructor() {
    super('ai-assistant');
  }

  protected override createTopic(): AIAssistantTopic {
    return {
      ...super.createTopic(),
      type: 'ai-assistant',
      capabilities: [],
      routing: {
        localFirst: true
      },
      summary: {
        config: DEFAULT_SUMMARY_CONFIG
      },
      providerConfigs: {}
    };
  }

  /**
   * Get provider configuration
   */
  getProviderConfig(providerId: string): AIProviderConfig | undefined {
    return this._topic.providerConfigs[providerId];
  }

  /**
   * Update provider configuration
   */
  async updateProviderConfig(providerId: string, config: Partial<AIProviderConfig>): Promise<void> {
    const existing = this._topic.providerConfigs[providerId] || {
      id: providerId,
      name: providerId,
      enabled: true,
      settings: {},
      lastUpdated: Date.now()
    };

    this._topic.providerConfigs[providerId] = {
      ...existing,
      ...config,
      lastUpdated: Date.now()
    };

    await this.save();
  }

  /**
   * Update summary configuration
   */
  async updateSummaryConfig(config: Partial<AISummaryConfig>): Promise<void> {
    this._topic.summary.config = {
      ...this._topic.summary.config,
      ...config
    };
    await this.save();
  }

  /**
   * Generate summary for the given message range
   */
  async generateSummary(messages: Message[], provider: string): Promise<void> {
    if (!this._topic.summary.config.enabled) return;

    // Get the first and last message IDs
    const startId = messages[0]?.id;
    const endId = messages[messages.length - 1]?.id;
    if (!startId || !endId) return;

    // TODO: Use the specified provider to generate summary
    const summary = {
      text: 'Generated summary will go here',
      messageRange: [startId, endId] as [string, string],
      timestamp: Date.now(),
      provider
    };

    this._topic.summary.lastSummary = summary;
    await this.save();
  }

  /**
   * Check if we should generate a new summary
   */
  shouldGenerateSummary(messageCount: number): boolean {
    if (!this._topic.summary.config.enabled) return false;
    
    // Generate if we have no summary yet
    if (!this._topic.summary.lastSummary) return true;

    // Generate if we've passed the interval
    return messageCount >= this._topic.summary.config.interval;
  }

  /**
   * Get the preferred provider for a given capability
   */
  getPreferredProvider(capability: string): string | undefined {
    // First check if we have a specific preferred provider
    if (this._topic.routing.preferredProvider) {
      const config = this.getProviderConfig(this._topic.routing.preferredProvider);
      if (config?.enabled) return config.id;
    }

    // Then try local provider if localFirst is true
    if (this._topic.routing.localFirst) {
      const localConfig = this.getProviderConfig('local');
      if (localConfig?.enabled) return localConfig.id;
    }

    // Finally, return any enabled provider with the capability
    return Object.values(this._topic.providerConfigs)
      .find(config => config.enabled)?.id;
  }
} 
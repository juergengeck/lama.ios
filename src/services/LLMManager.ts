/**
 * Service for managing LLM identities and topics
 */
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { LLMProviderConfig } from '@src/recipes/LLMRecipes';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';

export class LLMManager {
  private static instance: LLMManager | null = null;
  private readonly personId: SHA256IdHash<Person>;
  private readonly channelManager: ChannelManager;
  private readonly leuteModel: LeuteModel;
  private readonly topicModel: TopicModel;

  private constructor(
    personId: SHA256IdHash<Person>,
    channelManager: ChannelManager,
    leuteModel: LeuteModel,
    topicModel: TopicModel
  ) {
    this.personId = personId;
    this.channelManager = channelManager;
    this.leuteModel = leuteModel;
    this.topicModel = topicModel;
  }

  public static async getInstance(
    personId: SHA256IdHash<Person>,
    channelManager: ChannelManager,
    leuteModel: LeuteModel,
    topicModel: TopicModel
  ): Promise<LLMManager> {
    if (!this.instance) {
      this.instance = new LLMManager(
        personId,
        channelManager,
        leuteModel,
        topicModel
      );
    }
    return this.instance;
  }

  public static clearInstance(): void {
    this.instance = null;
  }

  /**
   * Creates or finds an identity for an LLM provider
   * @param displayName The display name for the identity
   * @param email Optional email for the identity
   */
  public async createLLMIdentity(displayName: string, email?: string): Promise<SHA256IdHash<Person>> {
    try {
      // Check if identity already exists
      const others = await this.leuteModel.others();
      for (const someone of others) {
        const name = await someone.getMainProfileDisplayName();
        if (name === displayName) {
          const identities = someone.identities();
          if (identities && identities.length > 0) {
            return identities[0]; // Return existing identity
          }
        }
      }

      // Create new identity if none exists
      const someoneId = await this.leuteModel.createSomeoneWithShallowIdentity(email || displayName);
      const someone = await SomeoneModel.constructFromLatestVersion(someoneId);
      const identities = someone.identities();
      if (!identities || identities.length === 0) {
        throw new Error('Failed to create identity for LLM');
      }

      // Create profile and add as contact
      const personId = identities[0];
      await this.leuteModel.createProfileForPerson(personId, personId);
      await this.leuteModel.addSomeoneElse(someoneId);

      return personId;
    } catch (err) {
      // If error is about person already existing, this is actually a success case
      if (err instanceof Error && err.message.includes('Person already exists')) {
        // Find the existing person
        const others = await this.leuteModel.others();
        for (const someone of others) {
          const name = await someone.getMainProfileDisplayName();
          if (name === displayName) {
            const identities = someone.identities();
            if (identities && identities.length > 0) {
              return identities[0];
            }
          }
        }
      }
      throw err;
    }
  }

  /**
   * Creates a topic for chatting with an LLM provider
   */
  public async createModelTopic(config: LLMProviderConfig & { personId: SHA256IdHash<Person> }) {
    try {
      const { personId, name } = config;

      // Check if topic already exists
      const topics = await this.topicModel.topics;
      for (const [id, topic] of Object.entries(topics)) {
        if (!topic || typeof topic === 'function') continue;
        
        // Get channel info to check participants
        const channelData = await this.channelManager.getObjectsWithType(
          'ChannelInfo',
          { channelId: id }
        );
        const channelInfo = channelData[0];
        const participants = channelInfo?.sharedWith || [];
        
        if (participants.length === 2 && 
            participants.includes(this.personId) && 
            participants.includes(personId)) {
          return topic;
        }
      }

      // Create new topic
      return this.topicModel.createOneToOneTopic(
        this.personId,  // Owner
        personId,       // LLM identity
        this.personId   // Channel owner
      );
    } catch (err) {
      console.error('[LLMManager] Failed to create/find topic:', err);
      throw err;
    }
  }
} 
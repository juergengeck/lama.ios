/**
 * Service for managing LLM identities and topics
 */
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { LLMSettings } from '../types/llm';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import { iterateObjects } from '@refinio/one.core/lib/util/iterate-objects';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects';
import { createPerson } from '@refinio/one.models/lib/misc/person.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import type { SettingsManager } from '../settings/SettingsManager';
import { generateNewIdentity } from '@refinio/one.models/lib/misc/IdentityExchange';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks';

interface JournalEntry {
    $type$: 'JournalEntry';
    $version$: number;
    name: string;
    timestamp: number;
    type: string;
    data: Record<string, unknown>;
}

export class LLMManager {
  private static instance: LLMManager | null = null;
  private readonly personId: SHA256IdHash<Person>;
  private readonly channelManager: ChannelManager;
  private readonly leuteModel: LeuteModel;
  private readonly topicModel: TopicModel;
  private readonly settingsManager: SettingsManager;

  private constructor(
    personId: SHA256IdHash<Person>,
    channelManager: ChannelManager,
    leuteModel: LeuteModel,
    topicModel: TopicModel,
    settingsManager: SettingsManager
  ) {
    this.personId = personId;
    this.channelManager = channelManager;
    this.leuteModel = leuteModel;
    this.topicModel = topicModel;
    this.settingsManager = settingsManager;
  }

  public static async getInstance(
    personId: SHA256IdHash<Person>,
    channelManager: ChannelManager,
    leuteModel: LeuteModel,
    topicModel: TopicModel,
    settingsManager: SettingsManager
  ): Promise<LLMManager> {
    if (!this.instance) {
      this.instance = new LLMManager(
        personId,
        channelManager,
        leuteModel,
        topicModel,
        settingsManager
      );
    }
    return this.instance;
  }

  public static clearInstance(): void {
    this.instance = null;
  }

  /**
   * Creates or finds an identity for an LLM provider
   * @param name The display name for the identity
   * @param email The email for the identity
   */
  public async createLLMIdentity(name: string, email: string): Promise<SHA256IdHash<Person>> {
    if (!email || !name) {
      throw new Error('Both name and email are required for LLM identity creation');
    }

    // Normalize email immediately
    const normalizedEmail = email.toLowerCase();

    try {
      console.log('[LLMManager] Creating/finding identity for:', { name, email: normalizedEmail });

      // First try to find existing identity by iterating through others
      const others = await this.leuteModel.others();
      for (const someone of others) {
        const identities = someone.identities();
        if (identities && identities.length > 0) {
          const person = await getObjectByIdHash(identities[0], 'Person');
          if (person?.obj.email === normalizedEmail) {
            console.log('[LLMManager] Found existing identity:', identities[0]);
            
            // Update profile name if needed
            const profile = await this.leuteModel.getMainProfile(identities[0]);
            if (profile) {
              await profile.setStatus(name, 'lama.ai-assistant');
              await profile.saveAndLoad();
            }
            
            return identities[0];
          }
        }
      }

      try {
        // Create new person with email
        console.log('[LLMManager] Creating new person with:', { email: normalizedEmail });
        const personId = await createPerson(normalizedEmail);

        // Create profile and someone objects
        console.log('[LLMManager] Creating profile and someone objects');
        const profile = await this.leuteModel.createProfileForPerson(personId, personId);
        await profile.setStatus(name, 'lama.ai-assistant');
        await profile.saveAndLoad();

        // Create someone with shallow identity
        const someoneId = await this.leuteModel.createSomeoneWithShallowIdentity(personId);
        const someone = await this.leuteModel.getSomeone(personId);
        if (!someone) {
          throw new Error('Failed to get someone object after creation');
        }

        // Add to contacts
        await this.leuteModel.addSomeoneElse(someoneId);

        // Create journal entry
        const journalEntry: JournalEntry & { $type$: 'JournalEntry' } = {
          $type$: 'JournalEntry',
          $version$: 1,
          name: `identity-created-${Date.now()}`,
          timestamp: Date.now(),
          type: 'identity-created',
          data: {
            personId,
            someoneId,
            profileId: profile.idHash,
            email: normalizedEmail,
            name
          }
        };

        // Store journal entry and post to channel
        const storedEntry = await storeVersionedObject(journalEntry);
        await this.channelManager.postToChannel('journal', storedEntry.obj);

        console.log('[LLMManager] Identity setup complete:', personId);
        return personId;
      } catch (err) {
        if (err instanceof Error && err.message === 'Person already exists') {
          // If person exists, try to find it again
          const others = await this.leuteModel.others();
          for (const someone of others) {
            const identities = someone.identities();
            if (identities && identities.length > 0) {
              const person = await getObjectByIdHash(identities[0], 'Person');
              if (person?.obj.email === normalizedEmail) {
                console.log('[LLMManager] Found existing identity after creation attempt:', identities[0]);
                return identities[0];
              }
            }
          }
        }
        throw err;
      }
    } catch (err) {
      console.error('[LLMManager] Error in createLLMIdentity:', {
        error: err,
        errorMessage: err instanceof Error ? err.message : 'Unknown error',
        errorStack: err instanceof Error ? err.stack : undefined,
        name,
        email: normalizedEmail,
      });
      throw err;
    }
  }

  /**
   * Creates a topic for chatting with an LLM provider
   * @param config LLM settings and person ID for the assistant
   * @returns The created or existing topic
   */
  public async createModelTopic(config: LLMSettings & { personId: SHA256IdHash<Person> }): Promise<Topic> {
    try {
      const { personId, name, type, capabilities } = config;
      console.log('[LLMManager] Creating model topic:', { personId, name, type });

      // Get settings for summary configuration
      const settings = await this.settingsManager.getValue('ai');
      const providerSettings = settings?.providers?.[type];

      // Check if topic already exists by checking channel info
      console.log('[LLMManager] Checking for existing topics...');
      const topics = await this.topicModel.topics;
      for (const [id, topic] of Object.entries(topics)) {
        if (!topic || typeof topic === 'function') continue;
        
        try {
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
            console.log('[LLMManager] Found existing topic:', {
              topicId: id,
              participants: {
                owner: this.personId,
                assistant: personId
              }
            });
            return topic;
          }
        } catch (err) {
          console.warn('[LLMManager] Error checking topic:', id, err);
          continue;
        }
      }

      console.log('[LLMManager] Creating new topic...');
      
      // Create base topic
      const topic = await this.topicModel.createOneToOneTopic(
        this.personId,  // Owner
        personId,       // LLM identity
        this.personId   // Channel owner
      );

      // Create and store LLM metadata
      const llmMetadata = {
        $type$: 'LLM' as const,
        $version$: 1,
        name,
        type,
        capabilities: capabilities || [],
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId
      };

      const storedMetadata = await storeVersionedObject(llmMetadata);

      // Create AI topic
      const aiTopic = {
        ...topic,
        type: 'ai-assistant' as const,
        capabilities: capabilities || [],
        summary: {
          config: {
            enabled: providerSettings?.enabled ?? true,
            maxTokens: providerSettings?.maxTokens ?? 4096,
            temperature: providerSettings?.temperature ?? 0.7
          }
        },
        metadata: storedMetadata.obj
      };

      // Store topic and update channel
      const storedTopic = await storeVersionedObject(aiTopic);
      await this.channelManager.postToChannel(topic.id, storedTopic.obj);

      // Create journal entry
      const journalEntry: JournalEntry & { $type$: 'JournalEntry' } = {
        $type$: 'JournalEntry',
        $version$: 1,
        name: `topic-created-${Date.now()}`,
        timestamp: Date.now(),
        type: 'topic-created',
        data: {
          topicId: topic.id,
          provider: type,
          model: name,
          participants: {
            owner: this.personId,
            assistant: personId
          }
        }
      };

      const storedEntry = await storeVersionedObject(journalEntry);
      await this.channelManager.postToChannel('journal', storedEntry.obj);

      console.log('[LLMManager] Topic creation complete:', topic.id);
      return aiTopic;
    } catch (err) {
      console.error('[LLMManager] Failed to create/find topic:', {
        error: err,
        errorMessage: err instanceof Error ? err.message : 'Unknown error',
        errorStack: err instanceof Error ? err.stack : undefined,
        config: {
          personId: config.personId,
          name: config.name,
          type: config.type
        }
      });
      throw err;
    }
  }

  /**
   * Ensures a profile and someone object exist for a given personId
   * @param personId The person ID to ensure objects for
   * @param name The display name for the identity
   * @returns The profile and someone objects
   */
  private async ensureProfileAndSomeone(
    personId: SHA256IdHash<Person>, 
    name: string
  ): Promise<{ profile: ProfileModel; someone: SomeoneModel }> {
    console.log('[LLMManager] Creating or finding identity for:', personId);
    
    try {
      // Attempt to create someone first - this is idempotent
      console.log('[LLMManager] Creating someone with shallow identity...');
      const someoneId = await this.leuteModel.createSomeoneWithShallowIdentity(personId);
      console.log('[LLMManager] Created/found someone with ID:', someoneId);

      // Get someone object
      console.log('[LLMManager] Getting someone object...');
      const someone = await this.leuteModel.getSomeone(personId);
      console.log('[LLMManager] Retrieved someone:', someone?.idHash);

      if (!someone) {
        throw new Error('Failed to create/get someone object');
      }

      // Create profile if it doesn't exist
      console.log('[LLMManager] Getting/creating profile...');
      const profile = await this.leuteModel.createProfileForPerson(personId, personId);
      console.log('[LLMManager] Retrieved profile:', profile?.idHash);

      if (!profile) {
        throw new Error('Failed to create/get profile');
      }

      // Set initial profile name and status
      await profile.setStatus(name, 'lama.ai-assistant');
      await profile.saveAndLoad();

      return { profile, someone };
    } catch (err) {
      console.error('[LLMManager] Error in ensureProfileAndSomeone:', {
        error: err,
        errorMessage: err instanceof Error ? err.message : 'Unknown error',
        errorStack: err instanceof Error ? err.stack : undefined,
        personId,
        name
      });
      throw err;
    }
  }
} 
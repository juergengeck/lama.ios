import type { ChatMessage, Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import type { Person, Recipe, OneObjectTypeNames, BLOB } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { LLMAssistantTopic, LLMSummaryConfig, LLMBackend, LLMInfo, ModelState, LLMCapability } from '../types/llm'
import type { LLM } from '../recipes/llm'
import type { LLMSettings, LLMProcessingStatus, LLMResponse } from '../types/llm'
import { LLMManager } from './llm/LLMManager'
import { LamaOneModel } from './LamaOneModel'
import type { GenerateParams, GenerateResult } from '../types/llm'
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js'
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js'
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js'
import { storeUnversionedObject, getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js'
import { storeVersionedObject, getCurrentVersion } from '@refinio/one.core/lib/storage-versioned-objects.js'
import { createError } from '@refinio/one.core/lib/errors.js'
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel'
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel'
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js'
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object'
import * as FileSystem from 'expo-file-system'
import type { ObjectData } from '@refinio/one.models/lib/models/ChannelManager.js'
import type { JournalEntry } from '../recipes/JournalRecipes'
import type { PersonDescriptionTypes } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions'
import * as BufferUtils from '@refinio/one.core/lib/system/expo/buffer'
import type { SettingsManager } from '../settings/SettingsManager'
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js'
import type { LLMProvider } from '../types/llm'

interface MessageData {
  sender: string
  text: string
}

interface AIContactInfo {
  someone: {
    $type$: 'Someone'
    mainProfile: SHA256IdHash<Profile>
    identities: Map<SHA256IdHash<Person>, Set<SHA256IdHash<Profile>>>
  }
  profile: Profile
  metadata: LLM
}

/**
 * Convert a standard Topic to an LLMAssistantTopic
 */
function convertToAITopic(topic: Topic, metadata: LLM): LLMAssistantTopic {
  if (!metadata.personId) {
    throw new Error('Invalid metadata: missing personId');
  }

  const aiTopic: LLMAssistantTopic = {
    $type$: topic.$type$,
    id: topic.id,
    channel: topic.channel,
    name: topic.name,
    type: 'ai-assistant',
    capabilities: metadata.capabilities || [],
    summary: {
      config: {
        enabled: false,
        maxLength: 500,
        version: 1
      }
    },
    metadata
  };
  return aiTopic;
}

/**
 * Model for managing AI assistant functionality
 * Uses LLM metadata to track capabilities and state
 * Handles owner identity for management and LLM identity for chat
 */
export class AIAssistantModel {
  private readonly topicModel: TopicModel
  private readonly leuteModel: LeuteModel
  private readonly channelManager: ChannelManager
  private readonly ownerPersonId: SHA256IdHash<Person>
  private readonly ownerProfileId: SHA256IdHash<Profile>
  private readonly settingsManager: SettingsManager
  private currentRoom?: TopicRoom
  private currentTopic?: LLMAssistantTopic
  private myPersonId?: SHA256IdHash<Person>  // Owner's personId for management
  private unsubscribe?: () => void
  private llmManager?: LLMManager

  constructor(
    topicModel: TopicModel,
    leuteModel: LeuteModel,
    channelManager: ChannelManager,
    ownerPersonId: SHA256IdHash<Person>,
    ownerProfileId: SHA256IdHash<Profile>,
    settingsManager: SettingsManager
  ) {
    this.topicModel = topicModel
    this.leuteModel = leuteModel
    this.channelManager = channelManager
    this.ownerPersonId = ownerPersonId
    this.ownerProfileId = ownerProfileId
    this.settingsManager = settingsManager

    // Initialize LLMManager
    LLMManager.getInstance(
      this.ownerPersonId,
      this.channelManager,
      this.leuteModel,
      this.topicModel,
      this.settingsManager
    ).then(manager => {
      this.llmManager = manager;
      // Initialize best model
      manager.initializeBestModel().catch(err => {
        console.log('[AIAssistantModel] Note: Could not auto-load model:', err);
      });
    }).catch(err => {
      console.error('[AIAssistantModel] Failed to get LLMManager instance:', err);
    });
  }

  /**
   * Get the owner's profile ID
   */
  get profileId(): SHA256IdHash<Profile> {
    return this.ownerProfileId;
  }

  /**
   * Get the channel manager instance
   */
  getChannelManager(): ChannelManager {
    return this.channelManager;
  }

  /**
   * Get the current LLM status
   */
  async getModelStatus(): Promise<{
    state: ModelState;
    isInitialized: boolean;
    metalEnabled: boolean;
    metalReason?: string;
  }> {
    const model = await this.getCurrentModel();
    if (!model) {
        return {
            state: 'offline',
            isInitialized: false,
            metalEnabled: false,
            metalReason: 'No model loaded'
        };
    }

    const modelInfo = await this.getModelInfo();
    return {
        state: model.loaded ? 'ready' : 'loading',
        isInitialized: !!modelInfo,
        metalEnabled: modelInfo?.backend === 'mlx',
        metalReason: modelInfo?.backend !== 'mlx' ? 'Metal acceleration not available' : undefined
    };
  }

  /**
   * Generate text using the current model
   */
  async generate(params: GenerateParams): Promise<{ text: string; tokens: number }> {
    if (!this.llmManager) {
      throw new Error('LLMManager not initialized');
    }
    const model = await this.llmManager.getModel();
    const result = await model.generate(params);
    return {
      text: result.text,
      tokens: result.text.split(/\s+/).length // Approximate token count
    };
  }

  /**
   * Get current model configuration
   */
  getCurrentModel(): LLM | null {
    if (!this.llmManager) {
        return null;
    }
    return this.llmManager.getCurrentModel() || null;
  }

  /**
   * Check if a model is configured and available
   */
  async isModelAvailable(): Promise<boolean> {
    return !!this.llmManager;
  }

  /**
   * Enter a topic room for chat
   */
  async enterTopicRoom(topicId: string): Promise<void> {
    // Clean up any existing model first
    await this.cleanup();

    // Get and enter the room
    const room = await this.topicModel.enterTopicRoom(topicId);
    this.currentRoom = room;
    this.currentTopic = room.topic as LLMAssistantTopic;
    
    // Subscribe to channel updates for this room
    if (this.unsubscribe) {
      this.unsubscribe();
    }
    this.unsubscribe = this.channelManager.onUpdated.listen(() => {
      this.handleNewMessage(topicId);
    });

    // Handle any existing messages
    await this.handleNewMessage(topicId);
  }

  async addMessage(message: ChatMessage): Promise<void> {
    if (!this.currentRoom) {
      throw new Error('Must enter a topic room first')
    }
    await this.currentRoom.sendMessage(message.text)
  }

  async updateMessage(message: ChatMessage): Promise<void> {
    throw new Error('Message updates not supported')
  }

  async deleteMessage(messageId: string): Promise<void> {
    throw new Error('Message deletion not supported')
  }

  /**
   * Update AI metadata
   */
  private async updateAIMetadata(profile: Profile | ProfileModel, someone: Someone | SomeoneModel, metadata: LLM): Promise<void> {
    // one.core will handle versioning and id object storage
    await storeVersionedObject(metadata)
  }

  /**
   * Process a message using the appropriate AI model based on metadata
   */
  private async processAIMessage(message: ObjectData<ChatMessage>, metadata: LLM): Promise<void> {
    if (!this.currentRoom || !this.myPersonId) return

    // Create and store processing status
    const processingStatus: LLMProcessingStatus = {
      $type$: 'LLMProcessingStatus',
      messageId: message.channelEntryHash,
      provider: metadata.modelType || 'local',
      startTime: Date.now()
    }

    const { hash: processingHash } = await storeUnversionedObject(processingStatus)
    await this.currentRoom.sendMessageWithAttachmentAsHash(
      'Processing message...',
      [processingHash],
      this.myPersonId
    )

    try {
      const startTime = Date.now()
      let result: { text: string; tokens: number }

      if (metadata.modelType === 'local') {
        if (!this.llmManager) {
          throw new Error('LLMManager not initialized');
        }
        const model = await this.llmManager.getModel();
        const params: GenerateParams = {
          prompt: message.data.text,
          temperature: metadata.temperature,
          maxTokens: metadata.maxTokens
        }
        result = await this.generate(params)
      } else {
        // Cloud model processing would go here
        throw new Error('Cloud AI not implemented')
      }

      // Create and store AI response
      const response: LLMResponse = {
        $type$: 'LLMResponse',
        messageId: message.channelEntryHash,
        provider: metadata.modelType || 'local',
        model: metadata.name,
        tokens: result.tokens,
        processingTime: Date.now() - startTime,
        content: result.text
      }

      const { hash: responseHash } = await storeUnversionedObject(response)
      await this.currentRoom.sendMessageWithAttachmentAsHash(
        result.text,
        [responseHash],
        this.myPersonId
      )
    } catch (error) {
      console.error('Error processing message:', error)
      throw error
    }
  }

  /**
   * Handle new messages in the current topic
   */
  private async handleNewMessage(channelId: string): Promise<void> {
    const messages = await this.channelManager.getObjectsWithType('ChatMessage', {
        channelId,
        orderBy: Order.Descending
    });

    if (!messages || messages.length === 0) return;

    const message = messages[0];
    if (message.data.sender === this.myPersonId) return;

    if (!this.currentTopic?.metadata) return;

    try {
        await this.processAIMessage(message, this.currentTopic.metadata);
    } catch (error) {
        console.error('Error handling message:', error);
        
        if (this.currentRoom && this.myPersonId) {
            await this.currentRoom.sendMessage(
                error instanceof Error ? error.message : 'Unknown error',
                this.myPersonId
            );
        }
    }
  }

  /**
   * Clean up model resources when done
   */
  async cleanup(): Promise<void> {
    if (this.llmManager) {
      await this.llmManager.cleanup();
      this.llmManager = undefined;
    }
  }

  /**
   * Create a new AI contact with the given LLM configuration
   */
  async createAIContact(
    displayName: string, 
    llmType: 'local' | 'cloud' | 'anthropic' | 'huggingface', 
    llmConfig: LLM
  ): Promise<SHA256IdHash<Person>> {
    console.log('[AIAssistantModel] Creating AI contact:', {
      displayName,
      llmType,
      llmConfig: {
        ...llmConfig,
        // Redact sensitive data from logs
        path: llmConfig.path ? '[PATH]' : undefined
      }
    });

    if (!llmConfig.personId) {
      console.error('[AIAssistantModel] Model configuration missing personId');
      throw new Error('Model configuration must include personId');
    }

    try {
      // Get provider settings to get the API key owner email
      const settings = await this.settingsManager.getValue('llm');
      const providerSettings = settings?.providers?.[llmType];
      
      if (!providerSettings) {
        throw new Error(`Provider settings not found for ${llmType}`);
      }

      // Create metadata
      console.log('[AIAssistantModel] Creating LLM metadata');
      const metadata: LLM = {
        $type$: 'LLM',
        $version$: 1,
        id: llmConfig.id,
        name: displayName || `ai-${llmType}-${Date.now()}`,
        llmName: llmConfig.llmName || displayName,
        architecture: llmConfig.architecture || 'unknown',
        capabilities: (llmConfig.capabilities || ['chat']) as LLMCapability[],
        temperature: llmConfig.temperature,
        maxTokens: llmConfig.maxTokens,
        parameters: llmConfig.parameters || 0,
        contextLength: llmConfig.contextLength || 2048,
        quantization: llmConfig.quantization || 'int8',
        createdAt: new Date().toISOString(),
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: llmConfig.personId,
        deleted: false,
        modelType: llmType,
        size: llmConfig.size,
        threads: llmConfig.threads,
        backend: llmConfig.backend,
        path: llmConfig.path,
        loaded: llmConfig.loaded,
        apiKeyOwner: providerSettings.email || ''
      };

      console.log('[AIAssistantModel] Storing LLM metadata:', {
        id: metadata.id,
        name: metadata.name,
        personId: metadata.personId,
        modelType: metadata.modelType,
        apiKeyOwner: metadata.apiKeyOwner // Log that we're including it
      });

      // Store metadata
      const storedMetadata = await storeVersionedObject(metadata);
      console.log('[AIAssistantModel] Stored LLM metadata with hash:', storedMetadata.hash);

      // Create identity in leute model
      console.log('[AIAssistantModel] Creating identity in LeuteModel');
      const mainIdentity = await this.leuteModel.myMainIdentity();
      console.log('[AIAssistantModel] Got main identity:', mainIdentity);

      // Create new identity for the AI
      console.log('[AIAssistantModel] Creating complete identity for AI');
      const email = `${metadata.name.toLowerCase()}@${llmType.toLowerCase()}.local`;
      
      /**
       * Create a complete identity for the AI assistant.
       * 
       * createSomeoneWithShallowIdentity does several things:
       * 1. Creates a new Someone container to hold identities
       * 2. Creates a new Person identity with the given email
       * 3. Creates a default Profile for this Person
       * 4. Links everything together (Someone -> Person -> Profile)
       * 5. Returns the Someone ID
       * 
       * This gives us a complete new contact with:
       * - Someone: Container for all identities of this AI
       * - Person: The actual identity with email
       * - Profile: The profile data describing this identity
       */
      console.log('[AIAssistantModel] Creating complete identity for AI');
      const someone = await this.leuteModel.createSomeoneWithShallowIdentity(email);
      
      // Get the Someone model and its main profile
      const someoneModel = await SomeoneModel.constructFromLatestVersion(someone);
      const mainProfile = await someoneModel.mainProfile();
      if (!mainProfile) {
        throw new Error('Failed to get AI profile');
      }

      console.log('[AIAssistantModel] Created identity:', {
        someone,
        profileId: mainProfile.idHash,
        personId: mainProfile.personId,
        owner: mainProfile.owner
      });

      /**
       * Update the profile with AI-specific information
       * - PersonName: Display name for the AI
       * - PersonStatus: Current status (ready) and location
       */
      console.log('[AIAssistantModel] Updating profile with AI info');
      mainProfile.personDescriptions = [
        {
          $type$: 'PersonName',
          name: displayName
        },
        {
          $type$: 'PersonStatus',
          value: 'ready',
          timestamp: Date.now(),
          location: 'lama.ai-assistant'
        }
      ];
      await mainProfile.saveAndLoad();
      console.log('[AIAssistantModel] Profile updated');

      // Create journal entry for contact creation
      console.log('[AIAssistantModel] Creating journal entry');
      const journalEntry = {
        $type$: 'JournalEntry',
        $version$: 1,
        timestamp: Date.now(),
        type: 'llm-contact-created',
        data: {
          personId: mainProfile.personId,
          profileId: mainProfile.idHash,
          name: displayName,
          modelType: llmType,
          capabilities: metadata.capabilities,
          architecture: metadata.architecture
        }
      } as const;

      console.log('[AIAssistantModel] Posting journal entry');
      await this.channelManager.postToChannel('journal', journalEntry);
      console.log('[AIAssistantModel] Journal entry posted');

      // Return the person ID
      console.log('[AIAssistantModel] Contact creation complete:', {
        personId: mainProfile.personId,
        profileId: mainProfile.idHash,
        name: displayName
      });

      return mainProfile.personId;
    } catch (error) {
      console.error('[AIAssistantModel] Failed to create AI contact:', error);
      throw error instanceof Error 
        ? error 
        : new Error(`Failed to create AI contact: ${error}`);
    }
  }

  /**
   * Set up an AI assistant for a provider
   * @param providerId The provider ID (e.g., 'anthropic', 'cloud')
   * @param enabled Whether to enable or disable the provider
   */
  async setProviderEnabled(providerId: string, enabled: boolean): Promise<void> {
    console.log(`[AIAssistantModel] ${enabled ? 'Enabling' : 'Disabling'} provider:`, {
      providerId,
      enabled
    });

    if (enabled) {
      try {
        // Get current settings
        console.log('[AIAssistantModel] Getting LLM settings');
        const settings = await this.settingsManager.getValue('llm');
        console.log('[AIAssistantModel] Current settings:', {
          hasSettings: !!settings,
          hasProviders: !!settings?.providers,
          providerIds: settings?.providers ? Object.keys(settings.providers) : []
        });

        if (!settings?.providers) {
          const error = new Error('No provider settings found');
          console.error('[AIAssistantModel] Provider settings missing:', error);
          throw error;
        }

        // Get provider settings
        const providerSettings = settings.providers[providerId];
        console.log('[AIAssistantModel] Provider settings:', {
          providerId,
          hasSettings: !!providerSettings,
          type: providerSettings?.type,
          enabled: providerSettings?.enabled,
          hasApiKey: !!providerSettings?.apiKey,
          hasEmail: !!providerSettings?.email
        });

        if (!providerSettings) {
          const error = new Error(`Provider settings not found: ${providerId}`);
          console.error('[AIAssistantModel] Provider settings missing:', error);
          throw error;
        }

        // Get LLM manager instance
        console.log('[AIAssistantModel] Getting LLM manager');
        const manager = await LLMManager.getInstance(
          this.ownerPersonId,
          this.channelManager,
          this.leuteModel,
          this.topicModel,
          this.settingsManager
        );
        console.log('[AIAssistantModel] Got LLM manager instance');

        // Get provider metadata
        console.log('[AIAssistantModel] Getting provider metadata');
        const metadata = await manager.getProviderMetadata(providerId);
        console.log('[AIAssistantModel] Provider metadata:', {
          displayName: metadata.displayName,
          capabilities: metadata.capabilities,
          hasMetadata: !!metadata
        });

        // Create AI contact for the provider if it doesn't exist
        const displayName = metadata.displayName || (
          providerId === 'anthropic' ? 'Claude' : 
          providerId === 'cloud' ? 'Cloud AI' :
          providerId === 'huggingface' ? 'HuggingFace AI' : 
          'AI Assistant'
        );

        // Create basic metadata for the AI assistant
        console.log('[AIAssistantModel] Creating AI metadata');
        const idHash = await calculateIdHashOfObj({ name: displayName });
        console.log('[AIAssistantModel] Generated ID hash:', idHash);

        const llmMetadata: LLM = {
          $type$: 'LLM',
          $version$: 1,
          id: idHash.toString(),
          name: displayName,
          llmName: displayName,
          architecture: 'cloud',
          capabilities: (metadata.capabilities || ['chat']) as LLMCapability[],
          temperature: providerSettings.temperature || 0.7,
          maxTokens: providerSettings.maxTokens || 8192,
          parameters: 0,
          contextLength: 8192,
          quantization: 'int8',
          createdAt: new Date().toISOString(),
          lastInitialized: Date.now(),
          lastUsed: new Date().toISOString(),
          usageCount: 0,
          personId: await this.leuteModel.myMainIdentity(),
          deleted: false,
          modelType: providerId as 'cloud' | 'anthropic' | 'huggingface' | 'local',
          size: 0,
          threads: 1,
          backend: 'llama',
          path: '',
          loaded: false
        };

        // Create the AI contact
        console.log('[AIAssistantModel] Creating AI contact with metadata:', {
          id: llmMetadata.id,
          name: llmMetadata.name,
          modelType: llmMetadata.modelType,
          capabilities: llmMetadata.capabilities
        });

        const personId = await this.createAIContact(displayName, providerId as 'cloud' | 'local', llmMetadata);
        console.log('[AIAssistantModel] Created AI contact:', personId);

        // Initialize AI topics
        console.log('[AIAssistantModel] Initializing AI topics');
        const registry = this.topicModel.topics;
        const allTopics = await registry.all();
        const aiTopics = allTopics
          .filter((t: Topic) => 'type' in t && t.type === 'ai-assistant')
          .map((t: Topic) => convertToAITopic(t, llmMetadata));
        
        let finalTopics;
        if (aiTopics.length === 0) {
          console.log('[AIAssistantModel] No existing topics, creating new ones');
          const newTopic = await this.topicModel.createGroupTopic('AI Chat');
          finalTopics = [convertToAITopic(newTopic, llmMetadata)];
          console.log('[AIAssistantModel] Created new topics:', finalTopics.map((t: LLMAssistantTopic) => t.id));
        } else {
          console.log('[AIAssistantModel] Using existing topics:', aiTopics.map((t: LLMAssistantTopic) => t.id));
          finalTopics = aiTopics;
        }

        // Create journal entry for provider enablement
        console.log('[AIAssistantModel] Creating journal entry');
        const journalEntry = {
          $type$: 'JournalEntry',
          $version$: 1,
          timestamp: Date.now(),
          type: 'llm-provider-enabled',
          data: {
            providerId,
            name: displayName,
            capabilities: llmMetadata.capabilities,
            personId,
            topics: finalTopics.map((t: LLMAssistantTopic) => t.id)
          }
        } as const;

        await this.channelManager.postToChannel('journal', journalEntry);
        console.log('[AIAssistantModel] Posted journal entry');

        // Update provider settings
        console.log('[AIAssistantModel] Updating provider settings');
        const updatedSettings = {
          ...providerSettings,
          enabled,
          lastUpdated: Date.now()
        };
        await this.settingsManager.setValue('llm', {
          ...settings,
          providers: {
            ...settings.providers,
            [providerId]: updatedSettings
          }
        });
        console.log('[AIAssistantModel] Provider settings updated');
      } catch (error) {
        console.error('[AIAssistantModel] Failed to enable provider:', error);
        throw error;
      }
    } else {
      try {
        // Get current settings
        const settings = await this.settingsManager.getValue('llm');
        if (!settings?.providers) {
          throw new Error('No provider settings found');
        }

        // Update provider settings
        const updatedSettings = {
          ...settings.providers[providerId],
          enabled: false,
          lastUpdated: Date.now()
        };
        await this.settingsManager.setValue('llm', {
          ...settings,
          providers: {
            ...settings.providers,
            [providerId]: updatedSettings
          }
        });

        // Create journal entry for provider disablement
        const journalEntry = {
          $type$: 'JournalEntry',
          $version$: 1,
          timestamp: Date.now(),
          type: 'llm-provider-disabled',
          data: {
            providerId
          }
        } as const;

        await this.channelManager.postToChannel('journal', journalEntry);
      } catch (error) {
        console.error('[AIAssistantModel] Failed to disable provider:', error);
        throw error;
      }
    }

    console.log(`[AIAssistantModel] Provider ${providerId} ${enabled ? 'enabled' : 'disabled'} successfully`);
  }

  /**
   * Import a model from a file
   */
  async importModel(buffer: ArrayBuffer, metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Person ID required');
    }

    const llmManager = await LLMManager.getInstance(
      metadata.personId as SHA256IdHash<Person>,
      this.channelManager,
      this.leuteModel,
      this.topicModel,
      this.settingsManager
    );

    // Create temporary file
    const tempPath = `${FileSystem.cacheDirectory}/temp-${Date.now()}.gguf`;
    const binaryBuffer = BufferUtils.fromBinary(buffer);
    const base64Data = binaryBuffer.toString('base64');
    await FileSystem.writeAsStringAsync(tempPath, base64Data, { encoding: FileSystem.EncodingType.Base64 });

    try {
      // Import the model file
      await llmManager.importFromFile(tempPath, metadata);
    } finally {
      // Clean up temp file
      await FileSystem.deleteAsync(tempPath);
    }
  }

  /**
   * Update model configuration
   */
  async updateModel(metadata: LLM): Promise<void> {
    if (metadata.modelType === 'local') {
      if (!this.llmManager) {
        throw new Error('LLMManager not initialized');
      }
      await this.llmManager.updateModel(metadata);
    }
  }

  async loadModel(metadata: LLM): Promise<void> {
    // Create one-to-one topic for chat between owner and LLM
    await this.topicModel.createOneToOneTopic(
      this.ownerPersonId,
      metadata.personId,
      this.ownerPersonId  // Owner is the channel owner
    );
  }

  async loadModelMetadata(metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Invalid metadata: missing personId');
    }

    // ... rest of the function ...
  }

  async initializeAI(manager: LLMManager): Promise<void> {
    try {
        // Implementation
    } catch (err: unknown) {
        console.error('Failed to initialize AI:', err);
        throw err;
    }
  }

  async loadAI(metadata: LLM): Promise<void> {
    if (!metadata.personId) {
      throw new Error('Invalid metadata: missing personId');
    }

    await this.loadModel(metadata);
  }

  async updateAIStatus(status: ModelState): Promise<void> {
    const model = await this.getCurrentModel();
    if (!model) {
      throw new Error('No model loaded');
    }

    // Update model status
    await this.updateModelStatus(model.personId, status);
  }

  private async updateModelStatus(personId: SHA256IdHash<Person>, status: ModelState): Promise<void> {
    const profile = await this.leuteModel.getMainProfile(personId);
    profile.setStatus(status, 'lama.ai-assistant');
    await profile.saveAndLoad();
  }

  /**
   * Initialize AI topics
   */
  async initializeAITopics(): Promise<void> {
    // Get current model
    const model = await this.llmManager?.getModel().catch(err => {
      console.log('[AIAssistantModel] Note: No model available yet:', err);
      return null;
    });
    
    if (!model) {
      // No model yet - this is an expected state
      console.log('[AIAssistantModel] No model configured yet - skipping topic initialization');
      return;
    }

    // Get model info
    const modelInfo = await this.getModelInfo().catch(err => {
      console.warn('[AIAssistantModel] Could not get model info:', err);
      return null;
    });

    if (!modelInfo) {
      console.log('[AIAssistantModel] No model info available - using defaults');
      return;
    }

    // Create AI topic if it doesn't exist
    const topics = await this.topicModel.topics;
    const aiTopic = Object.values(topics).find(t => {
      if (!t || typeof t === 'function') return false;
      const topic = t as Topic;
      return (topic as LLMAssistantTopic).type === 'ai-assistant';
    }) as LLMAssistantTopic | undefined;

    if (!aiTopic) {
      // Create new AI topic
      const mainIdentity = await this.leuteModel.myMainIdentity();
      const topic = await this.topicModel.createOneToOneTopic(
        this.ownerPersonId,
        mainIdentity,
        this.ownerPersonId  // Owner is the channel owner
      );

      // Add AI assistant metadata
      const idHash = await calculateIdHashOfObj({ name: modelInfo.name || 'AI Assistant' });
      const aiTopicData = convertToAITopic(topic, {
        $type$: 'LLM',
        $version$: 1,
        id: idHash.toString(),
        name: modelInfo.name || 'AI Assistant',
        llmName: modelInfo.name || 'AI Assistant',
        architecture: modelInfo.backend || 'unknown',
        capabilities: ['chat'] as LLMCapability[],
        temperature: 0.7,
        maxTokens: 2048,
        parameters: 1100000000,
        contextLength: 2048,
        quantization: 'int8',
        createdAt: new Date().toISOString(),
        lastInitialized: Date.now(),
        lastUsed: new Date().toISOString(),
        usageCount: 0,
        personId: mainIdentity,
        deleted: false,
        modelType: 'local',
        size: modelInfo.size || 0,
        threads: 4,
        backend: modelInfo.backend || 'llama',
        path: modelInfo.path,
        loaded: false
      } as const);

      // Store the AI topic metadata
      const result = await storeVersionedObject(aiTopicData.metadata as unknown as LLM);
      aiTopicData.metadata = result.obj;

      // Create journal entry for new topic
      const journalEntry = {
        $type$: 'JournalEntry',
        $version$: 1,
        timestamp: Date.now(),
        type: 'llm-topic-created',
        data: {
          topicId: topic.id,
          modelId: aiTopicData.metadata.path || '',
          name: aiTopicData.metadata.name,
          capabilities: aiTopicData.metadata.capabilities,
          architecture: aiTopicData.metadata.architecture,
          parameters: aiTopicData.metadata.parameters,
          size: aiTopicData.metadata.size
        }
      } as const;

      // Store the journal entry
      await storeVersionedObject(journalEntry as unknown as JournalEntry);
    }
  }

  /**
   * Get all AI contacts with proper type assertions
   */
  async getAIContacts(): Promise<SomeoneModel[]> {
    const contacts = await this.leuteModel.others()
    const aiContacts: SomeoneModel[] = []

    for (const someone of contacts) {
      const profile = await someone.mainProfile()
      if (!profile?.loadedVersion) continue
      aiContacts.push(someone)
    }

    return aiContacts
  }

  // Fix other error handlers
  private handleError(err: unknown): void {
    console.error('AI error:', err);
  }

  private async handleGenerateError(err: unknown): Promise<void> {
    console.error('Generation error:', err);
  }

  private async handleStreamError(err: unknown): Promise<void> {
    console.error('Stream error:', err);
  }

  /**
   * Get model information
   */
  async getModelInfo(): Promise<LLMInfo | null> {
    if (!this.llmManager) {
        throw new Error('LLMManager not initialized');
    }
    const model = await this.llmManager.getModel();
    if (!model) {
        return null;
    }
    const currentModel = this.getCurrentModel();
    if (!currentModel) {
        return null;
    }
    return {
        name: currentModel.name,
        path: currentModel.path || '',
        size: currentModel.size || 0,
        backend: currentModel.backend || 'llama',
        device: 'cpu',
        capabilities: currentModel.capabilities
    };
  }
} 
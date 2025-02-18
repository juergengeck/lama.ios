import type { ChatMessage, Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js'
import type { Person, Recipe, OneObjectTypeNames, BLOB } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { LLMAssistantTopic, LLMSummaryConfig, LLMBackend, LLMInfo, ModelState, LLMCapability } from '@src/recipes/llm'
import type { LLM } from '../recipes/llm'
import type { LLMSettings, LLMProcessingStatus, LLMResponse } from '@src/recipes/llm'
import { LLMManager } from './llm/LLMManager'
import { LamaOneModel } from './LamaOneModel'
import type { GenerateParams, GenerateResult } from '@src/recipes/llm'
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
import type { LLMProvider } from '@src/recipes/llm'
import { Model } from '@refinio/one.models/lib/models/Model.js'
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js'
import { createSomeoneWithDescription } from '@src/utils/identity'
import type { PersonName, PersonStatus } from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions'
import { calculatePersonIdHash } from '@src/utils/identity'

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
        maxLength: 500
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
    const settings = await this.settingsManager.getValue('llm');
    
    // Type guard for provider settings
    const isProviderSettings = (value: unknown): value is { enabled: boolean; backend?: string } => {
      return typeof value === 'object' && value !== null && 'enabled' in value;
    };
    
    const provider = settings?.providers ? 
      Object.entries(settings.providers).find(([_, p]) => isProviderSettings(p) && p.enabled) : undefined;
    
    if (!provider) {
        return {
            state: 'offline',
            isInitialized: false,
            metalEnabled: false,
            metalReason: 'No provider enabled'
        };
    }

    const [providerId] = provider;
    const isLocal = providerId === 'local';
    const llmConfig = await this.settingsManager.getValue('llm');
    const providerConfig = llmConfig?.providers?.[providerId];

    if (!isProviderSettings(providerConfig)) {
        return {
            state: 'error',
            isInitialized: false,
            metalEnabled: false,
            metalReason: 'Invalid provider configuration'
        };
    }

    return {
        state: 'ready',
        isInitialized: true,
        metalEnabled: isLocal && providerConfig.backend === 'mlx',
        metalReason: isLocal && providerConfig.backend !== 'mlx' ? 
            'Metal acceleration not available' : undefined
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
    // Store metadata using one.core helper
    await storeVersionedObject({
        ...metadata,
        $type$: 'LLM'
    });
  }

  /**
   * Process a message using the appropriate AI model based on metadata
   */
  private async processAIMessage(message: ObjectData<ChatMessage>, metadata: LLM): Promise<void> {
    if (!this.currentRoom || !this.myPersonId) return

    // Create and store processing status
    const processingStatus: LLMProcessingStatus = {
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
        messageId: message.channelEntryHash,
        provider: metadata.modelType || 'local',
        model: metadata.llmName,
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
    llmType: 'local' | 'cloud' | 'anthropic' | 'openai', 
    llmConfig: LLM
  ): Promise<SHA256IdHash<Person>> {
    console.log('[AIAssistantModel] Creating AI contact:', {
        displayName,
        llmType,
        llmConfig: {
            ...llmConfig,
            path: llmConfig.path ? '[PATH]' : undefined
        }
    });

    try {
        // Get provider settings
        const settings = await this.settingsManager.getValue('llm');
        const providerSettings = settings?.providers?.[llmType];
        
        if (!providerSettings) {
            throw new Error(`Provider settings not found for ${llmType}`);
        }

        // Create LLM metadata
        const metadata = await storeVersionedObject<LLM>({
            $type$: 'LLM',
            llmName: displayName,
            architecture: llmConfig.architecture || 'unknown',
            capabilities: llmConfig.capabilities || ['chat'],
            temperature: llmConfig.temperature,
            maxTokens: llmConfig.maxTokens,
            parameters: llmConfig.parameters || 0,
            contextLength: llmConfig.contextLength || 2048,
            quantization: llmConfig.quantization || 'int8',
            createdAt: new Date().toISOString(),
            lastInitialized: Date.now(),
            lastUsed: new Date().toISOString(),
            usageCount: 0,
            personId: await this.leuteModel.myMainIdentity(),
            deleted: false,
            modelType: llmType,
            size: llmConfig.size || 0,
            threads: llmConfig.threads || 1,
            backend: llmConfig.backend || 'llama',
            path: llmConfig.path || '',
            loaded: llmConfig.loaded || false,
            apiKeyOwner: providerSettings.email || ''
        });

        // Create identity in leute model
        const email = `${metadata.obj.llmName.toLowerCase()}@${llmType.toLowerCase()}.local`;
        const someone = await this.leuteModel.createSomeoneWithShallowIdentity(email);
        
        // Get the Someone model and its main profile
        const someoneModel = await SomeoneModel.constructFromLatestVersion(someone);
        const mainProfile = await someoneModel.mainProfile();
        if (!mainProfile) {
            throw new Error('Failed to get AI profile');
        }

        // Update profile with AI-specific information
        await storeVersionedObject({
            ...mainProfile,
            personDescriptions: [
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
            ]
        });

        // Create journal entry
        await storeVersionedObject({
            $type$: 'JournalEntry',
            name: displayName,
            timestamp: Date.now(),
            type: 'llm-contact-created',
            data: {
                personId: mainProfile.personId,
                profileId: mainProfile.idHash,
                name: displayName,
                modelType: llmType,
                capabilities: metadata.obj.capabilities,
                architecture: metadata.obj.architecture
            }
        });

        await this.channelManager.postToChannel('journal', {
            $type$: 'JournalEntry',
            name: displayName,
            timestamp: Date.now(),
            type: 'llm-contact-created',
            data: {
                personId: mainProfile.personId,
                profileId: mainProfile.idHash,
                name: displayName,
                modelType: llmType,
                capabilities: metadata.obj.capabilities,
                architecture: metadata.obj.architecture
            }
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
  async setProviderEnabled(providerId: 'local' | 'cloud' | 'anthropic' | 'openai', enabled: boolean): Promise<void> {
    console.log(`[AIAssistantModel] ${enabled ? 'Enabling' : 'Disabling'} provider:`, {
        providerId,
        enabled
    });

    // Get current settings
    const settings = await this.settingsManager.getValue('llm');
    const providerSettings = settings?.providers?.[providerId];
    
    if (!providerSettings) {
        throw new Error(`Provider settings not found for ${providerId}`);
    }

    // Update provider settings first
    await this.settingsManager.setValue('llm', {
        ...settings,
        providers: {
            ...settings.providers,
            [providerId]: {
                ...providerSettings,
                enabled,
                lastUpdated: Date.now()
            }
        }
    });

    // Only verify contact if enabling
    if (enabled) {
        // Get existing contacts
        const contacts = await this.getAIContacts();
        const existingContact = contacts.find(async (contact) => {
            const profile = await contact.mainProfile();
            if (!profile) return false;
            const descriptions = profile.personDescriptions;
            return descriptions.some(desc => 
                desc.$type$ === 'PersonStatus' && 
                desc.location === 'lama.ai-assistant' &&
                desc.value === providerId
            );
        });

        // If contact doesn't exist, create it
        if (!existingContact) {
            console.log(`[AIAssistantModel] Creating new contact for provider ${providerId}`);
            const displayName = providerId === 'anthropic' ? 'Claude' : 
                            providerId === 'cloud' ? 'Cloud AI' :
                            providerId === 'openai' ? 'OpenAI Assistant' :
                            'Local AI Assistant';

            // Create LLM metadata
            const llmMetadata = await storeVersionedObject<LLM>({
                $type$: 'LLM',
                llmName: displayName,
                architecture: 'cloud',
                capabilities: providerSettings.capabilities || ['chat'],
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
                modelType: providerId,
                size: 0,
                threads: 1,
                backend: 'llama',
                path: '',
                loaded: false
            });

            // Calculate email and check if person exists
            const email = `${llmMetadata.obj.llmName.toLowerCase()}@${providerId.toLowerCase()}.local`;
            const personId = await calculatePersonIdHash(email);
            const existingProfile = await this.leuteModel.getMainProfile(personId).catch(() => null);

            if (!existingProfile) {
                await this.createAIContact(displayName, providerId, llmMetadata.obj);
            } else {
                console.log(`[AIAssistantModel] Using existing contact for provider ${providerId}`);
            }
        } else {
            console.log(`[AIAssistantModel] Using existing contact for provider ${providerId}`);
        }
    }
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
        this.ownerPersonId
      );

      // Store LLM metadata first
      const llmMetadata = await storeVersionedObject({
        $type$: 'LLM',
        llmName: modelInfo.llmName || 'AI Assistant',
        architecture: modelInfo.backend || 'unknown',
        capabilities: ['chat'],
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
      });

      // Store AI topic with reference to LLM metadata
      const aiTopicData = await storeVersionedObject({
        ...topic,
        type: 'ai-assistant' as const,
        capabilities: ['chat'],
        summary: {
          config: {
            enabled: true,
            maxTokens: 4096,
            temperature: 0.7
          }
        },
        metadata: llmMetadata.obj
      });

      // Post to channel
      await this.channelManager.postToChannel(topic.id, aiTopicData.obj);

      // Create journal entry
      await storeVersionedObject({
        $type$: 'JournalEntry',
        timestamp: Date.now(),
        type: 'llm-topic-created',
        data: {
          topicId: topic.id,
          modelId: llmMetadata.obj.path || '',
          llmName: llmMetadata.obj.llmName,
          capabilities: llmMetadata.obj.capabilities,
          architecture: llmMetadata.obj.architecture,
          parameters: llmMetadata.obj.parameters,
          size: llmMetadata.obj.size
        }
      });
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
        llmName: currentModel.llmName,
        path: currentModel.path || '',
        size: currentModel.size || 0,
        backend: currentModel.backend || 'llama',
        device: 'cpu',
        capabilities: currentModel.capabilities
    };
  }

  /**
   * Creates a contact and topic for the AI assistant
   */
  async createAssistantContactAndTopic(
    name: string = 'AI Assistant',
    email: string = 'ai@lama.local'
  ): Promise<{ personId: SHA256IdHash<Person>, topic: Topic }> {
    // Create the contact
    const personId = await createSomeoneWithDescription(this.leuteModel, name, email);

    // Create the topic
    const topic = await this.topicModel.createOneToOneTopic(
      await this.leuteModel.myMainIdentity(), // Owner
      personId,                               // AI assistant
      await this.leuteModel.myMainIdentity()  // Channel owner
    );

    // Configure as AI topic
    const aiTopic = {
      ...topic,
      type: 'ai-assistant' as const,
      capabilities: ['chat'],
      summary: {
        config: {
          enabled: true,
          maxTokens: 4096,
          temperature: 0.7
        }
      }
    };

    // Store the configured topic
    const storedTopic = await storeVersionedObject(aiTopic);
    await this.channelManager.postToChannel(topic.id, storedTopic.obj);

    return { personId, topic: aiTopic };
  }
} 
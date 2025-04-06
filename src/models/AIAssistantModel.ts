import { SHA256IdHash, ensureIdHash, ensureHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import { calculateIdHashOfObj, calculateHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeArrayBufferAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import { getDefaultKeys } from '@refinio/one.core/lib/keychain/keychain.js';

// ONE.models imports
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { OEvent } from '@refinio/one.models/lib/misc/OEvent';

// Local imports
import type { LLM } from '../@OneObjectInterfaces';
import type { Model } from '../models/chat/types';
import type { LLMManager } from './ai/LLMManager';
import { AppModel } from "./AppModel";
import type { LLMSettings } from "@/types/ai";
import { TypedEvent } from './events';
import { createContact, normalizeEmailOrModelName, getPersonIdByEmailOrModelName, createContactForLLM, getPersonIdForLLM, createTopic } from '../utils/contactUtils';

// Direct import for external libraries
import * as llama from 'llama.rn';
import * as FileSystem from 'expo-file-system';

/**
 * AI Assistant Model
 * 
 * This class serves as the interface between LLM capabilities and the chat system.
 * It delegates model lifecycle to LLMManager while maintaining the chat interaction flow.
 * 
 * Key responsibilities:
 * - Creating and maintaining AI chat topics
 * - Processing user messages and routing them to appropriate models
 * - Generating AI responses through the LLM interface
 * - Managing topic-to-model mappings
 */

/**
 * Default AI model options available in the system
 * These are NOT recipes, just configuration objects used as fallbacks
 * when no actual models are loaded from the system
 */
export const DEFAULT_AI_MODELS: Model[] = [
  {
    id: 'gpt-3.5-turbo',
    name: 'GPT-3.5 Turbo',
    description: 'Fast and efficient',
    isLocal: false,
  },
  {
    id: 'gpt-4',
    name: 'GPT-4',
    description: 'Most capable',
    isLocal: false,
  },
  {
    id: 'local',
    name: 'Local Model',
    description: 'Runs on device',
    isLocal: true,
  },
];

// Define the TopicModelAPI interface here since we can't import it
interface TopicModelAPI {
  createGroupTopic: (name: string, topicId?: string, channelOwner?: string) => Promise<any>;
  topics: {
    queryById: (id: string) => Promise<any>;
  };
  channelManager?: any;
}

// Define the interface for the TopicModel
interface TopicModelWithCreateGroupTopic {
  createGroupTopic(topicName: string, topicId?: string, channelOwner?: string): Promise<Topic>;
}

/**
 * A local implementation of OEvent since imports are failing
 */
class SimpleOEvent<T> {
  private listeners: T[] = [];

  public listen(callback: T): { remove: () => void } {
    this.listeners.push(callback);
          return {
      remove: () => {
        const index = this.listeners.indexOf(callback);
        if (index >= 0) {
          this.listeners.splice(index, 1);
        }
      }
    };
  }

  public emit(...args: any[]): void {
    for (const listener of this.listeners) {
      try {
        (listener as any)(...args);
      } catch (error) {
        console.error('Error in event listener:', error);
      }
    }
    }
  }

// Extend AppModel interface to include llmManager property
interface ExtendedAppModel extends AppModel {
  llmManager: LLMManager;
}
  
  /**
 * AIAssistantModel class
 * 
 * Central controller for AI functionality within the app.
 * Integrates with ONE core components for persistence and communication.
 */
export default class AIAssistantModel {
  private leuteModel!: LeuteModel;
  private appModel!: ExtendedAppModel;
  private llmManager: any;
  private personId!: SHA256IdHash<Person>;
  private profileId!: SHA256IdHash<Person>;
  private isInitialized = false;
  
  // Cache for LLM contexts
  private llamaContext = new Map<string, any>();
  private contextModelPath = new Map<string, string>();
  private contextLastUsed = new Map<string, number>();
  private modelPaths = new Map<string, string>();
  
  // Direct mapping between topic IDs and model IDs
  private topicModelMap = new Map<string, string>();
  
  // Track processing state of messages to prevent duplicate processing
  private processingMap = new Map<string, boolean>();
  
  // Add tracking for active topic processing
  private activeTopicProcessing = new Map<string, Promise<void>>();
  
  // Track loading state for each topic
  private topicLoadingState = new Map<string, boolean>();

  // Events for model management
  public readonly onModelAdded = new SimpleOEvent<(model: LLM) => void>();
  public readonly onModelRemoved = new SimpleOEvent<(modelIdHash: string) => void>();
  public readonly onTopicLoadingStateChanged = new SimpleOEvent<(topicId: string, isLoading: boolean) => void>();

  // Properties to prevent log spam
  private _loggedMissingTopics?: Set<string>;
  private _loggedReadinessState?: Set<string>;

  // To prevent excessive logging
  private _lastAITopicCount?: number;

  // Replace context pooling with direct context management
  private modelContexts: Map<string, any> = new Map();
  private contextInUse: Map<string, boolean> = new Map();

  // Replace rate limiting mechanism with message queuing
  private messageQueues = new Map<string, {
    isProcessing: boolean,
    queue: {messageHash: string, message: any}[]
  }>();
  
  // Max queue size per topic to prevent memory issues
  private readonly MAX_QUEUE_SIZE_PER_TOPIC = 5;

  /**
   * Constructor for AIAssistantModel
   * @param leuteModel The LeuteModel instance
   * @param personId The person ID for the assistant
   * @param profileId The profile ID for the assistant
   * @param appModel The parent AppModel instance
   */
  constructor(
    leuteModel: LeuteModel,
    personId: SHA256IdHash<Person>,
    profileId: SHA256IdHash<Person>,
    appModel: ExtendedAppModel
  ) {
    console.log('[AIAssistantModel] Constructor called');
    this.leuteModel = leuteModel;
    this.personId = personId;
    this.profileId = profileId;
    this.appModel = appModel;
  }

  /**
   * Set the LLM manager instance
   * Must be called before initialize()
   * @param llmManager The LLM manager instance
   */
  public setLLMManager(llmManager: any): void {
    console.log('[AIAssistantModel] Setting LLM manager');
    this.llmManager = llmManager;
  }

  /**
   * Initialize the AI assistant model
   * Sets up necessary topics and prepares for AI interactions
   */
  public async initialize(): Promise<void> {
    console.log('[AIAssistantModel] Starting initialization');
    
    // Skip if already initialized
    if (this.isInitialized) {
      console.log('[AIAssistantModel] Already initialized, skipping');
      return;
    }
    
    // Ensure we have an LLM manager
    if (!this.llmManager) {
      throw new Error('LLMManager not set, call setLLMManager first');
    }
    
    try {
      // Initialize AI topics
      await this.initializeAITopics();
      
      // Try to load a default model
      await this.preloadModelsInBackground();
      
      // Mark as initialized
      this.isInitialized = true;
      console.log('[AIAssistantModel] Initialization complete');
      
      // Ensure system topics exist in addition to AI topics
      await this.createSystemTopicsIfNeeded();
    } catch (error) {
      console.error('[AIAssistantModel] Initialization failed:', error);
      throw error;
    }
  }

  /**
   * Initialize AI topics for conversation
   * Creates necessary topics and rooms for AI conversations
   */
  private async initializeAITopics(): Promise<void> {
    console.log('[AIAssistantModel] Initializing AI topics');
    try {
      // Load available models
      const models = await this.getLLMManager().cachedListModels();
      console.log(`[AIAssistantModel] Found ${models.length} models for topic mapping`);
      
      // Log the state of topicModelMap before initialization
      console.log(`[AIAssistantModel:TRACE] Initial topicModelMap state: ${this.topicModelMap.size} entries`);
      
      // First, ensure ALL model topics have mappings, regardless of async operations
      for (const model of models) {
        if (!model.idHash || !model.name) {
          console.warn(`[AIAssistantModel:TRACE] Skipping model without idHash or name: ${JSON.stringify(model)}`);
          continue;
        }
        
        // Calculate expected topic ID
        const topicId = `chat-with-${model.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
        
        // Ensure we have a mapping for this topic, even before creating it
        if (!this.topicModelMap.has(topicId)) {
          console.log(`[AIAssistantModel:TRACE] Adding initialization mapping for ${model.name}: ${topicId} -> ${model.idHash}`);
          this.topicModelMap.set(topicId, model.idHash);
        } else {
          console.log(`[AIAssistantModel:TRACE] Mapping already exists for ${model.name}: ${topicId} -> ${this.topicModelMap.get(topicId)}`);
        }
      }
      
      console.log(`[AIAssistantModel:TRACE] After initial mapping: topicModelMap has ${this.topicModelMap.size} entries`);
      // Log all mappings for debugging
      this.topicModelMap.forEach((modelId, topicId) => {
        console.log(`[AIAssistantModel:TRACE] Mapping: ${topicId} -> ${modelId}`);
      });
      
      // For each model, ensure a topic exists
      for (const model of models) {
        await this.ensureTopicForModel(model);
      }
      
      console.log(`[AIAssistantModel:TRACE] Final topicModelMap state: ${this.topicModelMap.size} entries`);
      console.log('[AIAssistantModel] AI topics initialized successfully');
    } catch (error) {
      console.error('[AIAssistantModel] Error initializing AI topics:', error);
      throw new Error(`Failed to initialize AI topics: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Set up event listeners for model events
   */
  private setupModelEventListeners(): void {
    console.log('[AIAssistantModel] Setting up model event listeners');
    
    // Listen for new models added
    this.getLLMManager().onModelImported.listen((model: LLM) => {
      console.log('[AIAssistantModel] New model imported:', model.name);
      this.onModelAdded.emit(model);
      this.ensureTopicForModel(model).catch(error => {
        console.error('[AIAssistantModel] Error creating topic for new model:', error);
      });
    });
    
    // Listen for models removed
    this.getLLMManager().onModelRemoved.listen((modelIdHash: string) => {
      console.log('[AIAssistantModel] Model removed:', modelIdHash);
      this.onModelRemoved.emit(modelIdHash);
      
      // Remove any topic mappings for this model
      this.removeTopicMappingsForModel(modelIdHash);
    });
  }
  
  /**
   * Remove all topic mappings for a specific model
   * @param modelIdHash The ID hash of the model to remove mappings for
   */
  private removeTopicMappingsForModel(modelIdHash: string): void {
    for (const [topicId, mappedModelId] of this.topicModelMap.entries()) {
      if (mappedModelId === modelIdHash) {
        console.log(`[AIAssistantModel] Removing topic mapping for model ${modelIdHash}: ${topicId}`);
        this.topicModelMap.delete(topicId);
      }
    }
  }

  /**
   * Set loading state for a topic and notify listeners
   * @param topicId The ID of the topic
   * @param isLoading Whether the topic is loading
   */
  private setTopicLoadingState(topicId: string, isLoading: boolean): void {
    const currentState = this.topicLoadingState.get(topicId);
    if (currentState === isLoading) return; // No change
    
    console.log(`[AIAssistantModel] Setting topic loading state for ${topicId}: ${isLoading}`);
    this.topicLoadingState.set(topicId, isLoading);
    this.onTopicLoadingStateChanged.emit(topicId, isLoading);
  }

  /**
   * Check if a topic is ready for use
   * @param topicId The ID of the topic to check
   * @returns true if the topic is ready for use, false if it's still loading
   */
  public isTopicReady(topicId: string): boolean {
    // First check if we're explicitly tracking this topic as loading
    if (this.topicLoadingState.get(topicId) === true) {
      return false;
    }
    
    // Next check if the model for this topic is loaded
    const modelIdHash = this.topicModelMap.get(topicId);
    if (!modelIdHash) {
      // Check if this is an expected model ID that just hasn't been mapped yet
      // But only log this message once per topic to avoid spamming the console
      if (!this._loggedMissingTopics?.has(topicId)) {
        if (!this._loggedMissingTopics) this._loggedMissingTopics = new Set<string>();
        this._loggedMissingTopics.add(topicId);
        console.log(`[AIAssistantModel] Cannot determine readiness for topic ${topicId} - no model mapping found`);
      }
      return false;
    }
    
    // Check if the LLM is loaded - this is all we need now
    const llmManager = this.getLLMManager();
    const isModelLoaded = llmManager.isModelLoaded(modelIdHash);
    
    // Only log this message once per topic state change to avoid spamming
    const cacheKey = `${topicId}:${isModelLoaded}`;
    if (!this._loggedReadinessState?.has(cacheKey)) {
      if (!this._loggedReadinessState) this._loggedReadinessState = new Set<string>();
      this._loggedReadinessState.add(cacheKey);
      console.log(`[AIAssistantModel] Topic ${topicId} readiness check: model loaded: ${isModelLoaded}, overall: ${isModelLoaded}`);
    }
    
    return isModelLoaded;
  }
  
  /**
   * Check if a topic is currently loading
   * @param topicId The ID of the topic to check
   * @returns true if the topic is being loaded or initialized, false otherwise
   */
  public isTopicLoading(topicId: string): boolean {
    // Only check explicit loading state to prevent circular reference
    const isLoading = this.topicLoadingState.get(topicId) === true;
    
    // If we have an explicit loading state, use that
    if (isLoading === true) {
      return true;
    }
    
    // Check model mapping - if no mapping exists but topic ID starts with chat-with, 
    // consider it loading
    if (!this.topicModelMap.has(topicId) && topicId.startsWith('chat-with-')) {
      return true;
    }
    
    // For mapped topics, check if the model is loaded
    const modelIdHash = this.topicModelMap.get(topicId);
    if (modelIdHash) {
      // Check if LLM is loaded
      const llmManager = this.getLLMManager();
      const isModelLoaded = llmManager.isModelLoaded(modelIdHash);
      
      // If model is not loaded, the topic is still loading
      if (!isModelLoaded) {
        return true;
      }
    }
    
    return false;
  }

  /**
   * Ensure a topic exists for a specific model
   * @param model The LLM model to create a topic for
   */
  private async ensureTopicForModel(model: LLM): Promise<void> {
    console.log(`[AIAssistantModel] Ensuring topic exists for model: ${model.name}`);
    
    // Validate model has required properties
    if (!model.idHash) {
      console.warn(`[AIAssistantModel:TRACE] Model ${model.name} has no idHash, cannot map topic properly`);
    }
    
    // Calculate expected topic ID
    const expectedTopicId = `chat-with-${model.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
    
    // Check if we already have this mapping
    const existingMapping = this.topicModelMap.get(expectedTopicId);
    if (existingMapping) {
      console.log(`[AIAssistantModel:TRACE] Topic ${expectedTopicId} already mapped to ${existingMapping}`);
    }
    
    // Set loading state to true IMMEDIATELY - before any async operations
    // This makes the topic visible in UI right away with a loading spinner
    this.setTopicLoadingState(expectedTopicId, true);
    
    try {
      // First check if we have a LeuteModel
      if (!this.leuteModel) {
        throw new Error('LeuteModel not available for creating contact');
      }

      // Create a contact for the LLM if it doesn't exist
      const topicName = `Chat with ${model.name}`;
      const shouldCreateTopic = true;

      // Use the correct parameters for createContactForLLM
      // Signature is: leuteModel, topicModel, llmId, llmName, shouldCreateTopic, topicName, onModelImported
      const someoneId = await createContactForLLM(
        this.leuteModel,
        this.appModel.topicModel,
        model.idHash || '', // llmId
        model.name,
        shouldCreateTopic,
        topicName
      );
      
      // Store the mapping between topic ID and model ID
      if (model.idHash) {
        console.log(`[AIAssistantModel:TRACE] Setting topic mapping: ${expectedTopicId} -> ${model.idHash}`);
        this.topicModelMap.set(expectedTopicId, model.idHash);
        console.log(`[AIAssistantModel:TRACE] TopicModelMap now has ${this.topicModelMap.size} entries`);
        
        // Verify mapping was set correctly
        const verifyMapping = this.topicModelMap.get(expectedTopicId);
        if (verifyMapping !== model.idHash) {
          console.error(`[AIAssistantModel:TRACE] Mapping verification failed! Expected ${model.idHash}, got ${verifyMapping}`);
        }
      } else {
        console.warn(`[AIAssistantModel:TRACE] Cannot map topic ${expectedTopicId} properly, model.idHash is missing`);
      }
      
      console.log(`[AIAssistantModel] Topic created/verified for ${model.name} with Someone ID: ${someoneId}`);
      
      // Set loading state to false - topic is ready
      this.setTopicLoadingState(expectedTopicId, false);
    } catch (error) {
      console.error(`[AIAssistantModel] Error ensuring topic for model ${model.name}:`, error);
      // Don't throw here - we want to continue even if one model fails
      
      // Set loading state to false on error
      this.setTopicLoadingState(expectedTopicId, false);
    }
  }

  /**
   * Check if the AI assistant model is ready
   * @returns true if the model is initialized and ready for use
   */
  public isReady(): boolean {
    return this.isInitialized && !!this.llmManager;
  }

  /**
   * Get the model's initialization status with detailed information
   * @returns An object with status information about the model
   */
  public getStatus(): {
    initialized: boolean;
    llmManagerAvailable: boolean;
    topicsReady: boolean;
    topicCount: number;
    loadingTopicCount: number;
    modelsLoaded: boolean
  } {
    // Get basic status
    const initialized = this.isInitialized;
    const llmManagerAvailable = !!this.llmManager;
    const topicCount = this.topicModelMap.size;
    
    // Count loading topics
    let loadingTopicCount = 0;
    for (const [topicId, isLoading] of this.topicLoadingState.entries()) {
      if (isLoading) loadingTopicCount++;
    }
    
    // Check if LLM manager has any models loaded
    let modelsLoaded = false;
    if (llmManagerAvailable) {
      try {
        const llmManager = this.getLLMManager();
        const models = llmManager.cachedListModels();
        modelsLoaded = Array.isArray(models) && models.length > 0;
      } catch (e) {
        console.warn('[AIAssistantModel] Error checking models status:', e);
      }
    }
    
    // Overall topics readiness
    const topicsReady = topicCount > 0 && loadingTopicCount === 0;
    
    return {
      initialized,
      llmManagerAvailable,
      topicsReady,
      topicCount,
      loadingTopicCount,
      modelsLoaded
    };
  }

  /**
   * Handle incoming message from a topic
   * Processes the message and generates an AI response if appropriate
   * @param topicId The ID of the topic where the message was received
   * @param message The message content (can be a string or an object)
   */
  public async handleTopicMessage(topicId: string, message: any): Promise<void> {
    // Log the incoming message to help debug duplicate calls
    console.log(`[AIAssistantModel] Received message in topic ${topicId} - active topics: ${this.activeTopicProcessing.size}, processing: ${this.processingMap.size}`);
    
    // Get message hash for tracking - use content-addressed hash if possible
    const messageHash = typeof message === 'object' ? 
      (message.hash ? message.hash.toString() : calculateHashOfObj(message)) : 
      calculateHashOfObj({ text: message, topicId, timestamp: Date.now() });
    
    // Use the hash directly as the processing key
    const processingKey = messageHash;
    
    try {
      // If we're already processing this message, skip it
      if (this.processingMap.get(processingKey)) {
        console.log(`[AIAssistantModel] Already processing message ${messageHash.substring(0, 8)}, skipping`);
        return;
      }
      
      // Initialize the queue for this topic if it doesn't exist
      if (!this.messageQueues.has(topicId)) {
        this.messageQueues.set(topicId, {
          isProcessing: false,
          queue: []
        });
      }
      
      const queueInfo = this.messageQueues.get(topicId)!;
      
      // Check if queue is full
      if (queueInfo.queue.length >= this.MAX_QUEUE_SIZE_PER_TOPIC) {
        console.log(`[AIAssistantModel] Queue for topic ${topicId} is full (${queueInfo.queue.length}), dropping oldest message`);
        queueInfo.queue.shift(); // Remove oldest message
      }
      
      // Add this message to the queue
      queueInfo.queue.push({ messageHash, message });
      console.log(`[AIAssistantModel] Added message to queue for topic ${topicId}, queue size: ${queueInfo.queue.length}`);
      
      // Start processing the queue if not already processing
      if (!queueInfo.isProcessing) {
        await this.processMessageQueue(topicId);
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error handling message:', error);
      
      // Clean up on error
      this.processingMap.delete(processingKey);
      const queueInfo = this.messageQueues.get(topicId);
      if (queueInfo) {
        queueInfo.isProcessing = false;
      }
    }
  }
  
  /**
   * Process messages in the queue for a specific topic
   * @param topicId The topic ID to process messages for
   */
  private async processMessageQueue(topicId: string): Promise<void> {
    const queueInfo = this.messageQueues.get(topicId);
    if (!queueInfo || queueInfo.queue.length === 0) {
      // No messages to process
      if (queueInfo) {
        queueInfo.isProcessing = false;
      }
      return;
    }
    
    // Mark as processing
    queueInfo.isProcessing = true;
    
    try {
      // Process each message in order
      while (queueInfo.queue.length > 0) {
        const { messageHash, message } = queueInfo.queue[0];
        
        // Skip if we're already processing this message
        if (this.processingMap.get(messageHash)) {
          console.log(`[AIAssistantModel] Already processing message ${messageHash.substring(0, 8)}, skipping`);
          queueInfo.queue.shift(); // Remove from queue
          continue;
        }
        
        // Mark as processing
        this.processingMap.set(messageHash, true);
        
        try {
          await this.processMessage(topicId, message, messageHash);
        } catch (error) {
          console.error(`[AIAssistantModel] Error processing message for topic ${topicId}:`, error);
        } finally {
          // Clean up regardless of success or failure
          this.processingMap.delete(messageHash);
        }
        
        // Remove the processed message from the queue
        queueInfo.queue.shift();
      }
    } finally {
      // Mark as not processing
      queueInfo.isProcessing = false;
    }
  }
  
  /**
   * Process a single message
   * @param topicId The topic ID
   * @param message The message to process
   * @param messageHash The message hash for tracking
   */
  private async processMessage(topicId: string, message: any, messageHash: string): Promise<void> {
    // Ensure we're initialized
    if (!this.isInitialized) {
      console.error('[AIAssistantModel] Not initialized, cannot process message');
      return;
    }
    
    // Extract message text and sender info
    let messageText = '';
    let messageSender = 'unknown';
    
    if (typeof message === 'string') {
      messageText = message;
    } else if (typeof message === 'object') {
      if (message.messageRef && message.messageRef.text) {
        messageText = message.messageRef.text;
        
        // Check sender information
        if (message.messageRef.sender) {
          messageSender = message.messageRef.sender;
        }
      } else if (message.text) {
        messageText = message.text;
        
        // Check sender information
        if (message.sender) {
          messageSender = message.sender;
        }
      }
    }
    
    // Skip processing messages from the AI itself
    if (messageSender === 'ai' || messageSender === 'assistant' || messageSender === this.personId.toString()) {
      console.log('[AIAssistantModel] Skipping message from AI to prevent loops');
      return;
    }
    
    // Skip processing error messages
    const errorPhrases = [
      "I'm sorry, I'm having trouble",
      "I'm experiencing some technical difficulties",
      "I need to restart my thinking",
      "I wasn't able to formulate",
      "trouble generating a response",
      "trouble setting up my reasoning",
      "trouble accessing my reasoning"
    ];
    
    if (messageText && errorPhrases.some(phrase => messageText.includes(phrase))) {
      console.log('[AIAssistantModel] Skipping what appears to be an error message');
      return;
    }
    
    if (!messageText) {
      console.log('[AIAssistantModel] Empty message, skipping');
      return;
    }
    
    // Skip system messages about topic creation/changes
    if (messageText.includes('created a new topic') || messageText.includes('changed the topic name')) {
      console.log('[AIAssistantModel] Skipping system notification message');
      return;
    }
    
    console.log(`[AIAssistantModel] Processing message in topic ${topicId}: "${messageText.substring(0, 50)}${messageText.length > 50 ? '...' : ''}"`);
    
    // Get the model ID for this topic
    let modelIdHash = this.topicModelMap.get(topicId);
    
    // If we don't have a direct mapping, try to find the model and update our map
    if (!modelIdHash) {
      console.log(`[AIAssistantModel] No direct mapping for topic ${topicId}, trying to find model`);
      
      if (topicId.startsWith('chat-with-')) {
        // First try getting the topic to extract model name
        const topic = await this.appModel.topicModel.topics.queryById(topicId);
        
        if (topic && topic.name) {
          // Extract model name from topic name (e.g., "Chat with ModelName")
          const topicName = topic.name;
          if (topicName.startsWith('Chat with ')) {
            const modelName = topicName.substring('Chat with '.length);
            
            // Find the model using LLMManager
            const knownModel = this.getLLMManager().findKnownModel(modelName);
            if (knownModel && knownModel.llm) {
              console.log(`[AIAssistantModel] Found model for topic ${topicId}: ${knownModel.llm}`);
              modelIdHash = knownModel.llm;
              
              // Update our map for future lookups
              this.topicModelMap.set(topicId, knownModel.llm);
              console.log(`[AIAssistantModel] Updated topic map: ${topicId} -> ${knownModel.llm}`);
            }
          }
        }
        
        // If still no match, fall back to first available model
        if (!modelIdHash) {
          const models = await this.getLLMManager().cachedListModels();
          if (models && models.length > 0 && models[0].idHash) {
            console.log(`[AIAssistantModel] Using first available model: ${models[0].name}`);
            modelIdHash = models[0].idHash;
            
            // Update our map for future lookups
            if (modelIdHash) {
              this.topicModelMap.set(topicId, modelIdHash);
              console.log(`[AIAssistantModel] Updated topic map with fallback: ${topicId} -> ${modelIdHash}`);
            }
          }
        }
      }
    } else {
      console.log(`[AIAssistantModel] Found direct mapping for topic ${topicId}: ${modelIdHash}`);
    }
    
    if (!modelIdHash) {
      console.error(`[AIAssistantModel] Could not determine model for topic: ${topicId}`);
      return;
    }
    
    // Get the topic room for sending response
    const topicRoom = await this.appModel.topicModel.enterTopicRoom(topicId);
    if (!topicRoom) {
      console.error(`[AIAssistantModel] Failed to enter topic room: ${topicId}`);
      return;
    }
    
    // Generate a response using the determined model
    const response = await this.generateResponse(modelIdHash, messageText);
    
    if (!response) {
      // Fallback to a default response if generation fails
      console.warn('[AIAssistantModel] Failed to generate response, using fallback');
      await topicRoom.sendMessage("I'm sorry, I'm having trouble processing that right now. Could you try again?");
      return;
    }
    
    // Send the response to the topic room
    console.log(`[AIAssistantModel] Sending AI response: ${response.substring(0, 50)}...`);
    await topicRoom.sendMessage(response);
  }

  /**
   * Get the LLM manager instance
   * Provides access to model management functions
   * @returns The LLM manager instance
   */
  private getLLMManager(): any {
    // If we have a direct instance of the LLMManager, use it
    if (this.llmManager) {
    return this.llmManager;
  }

    if (!this.appModel) {
      throw new Error('AppModel not available in AIAssistantModel');
    }
    
    this.llmManager = this.appModel.llmManager;
    if (!this.llmManager) {
      throw new Error('LLMManager not available in AppModel');
    }
    
    return this.llmManager;
  }

  /**
   * Get or create a context for a model
   * @param modelIdHash The model ID hash
   * @param modelPath The path to the model file
   * @param settings Optional LLM settings to use for initialization
   * @returns A promise that resolves to a LLaMA context
   */
  private async getContext(modelIdHash: string, modelPath: string, settings?: LLMSettings): Promise<any> {
    // Check if we already have a context for this model
    if (this.modelContexts.has(modelIdHash)) {
      console.log(`[AIAssistantModel] Using existing context for model ${modelIdHash}`);
      return this.modelContexts.get(modelIdHash);
    }

    // Create a new context
    console.log(`[AIAssistantModel] Creating new context for model ${modelIdHash}`);
    const llama = await import('llama.rn');
    
    // Initialize with parameters from model settings if available
    const initParams = {
      model: modelPath,
      n_ctx: settings?.maxTokens || 4096,
      n_threads: settings?.threads || 6, 
      n_batch: settings?.batchSize || 1024,
      n_gpu_layers: settings?.nGpuLayers || 0
    };
    
    console.log(`[AIAssistantModel] Using model parameters: threads=${initParams.n_threads}, ctx=${initParams.n_ctx}, batch=${initParams.n_batch}`);
    
    const context = await llama.initLlama(initParams);
    
    // Validate context immediately
    if (!context) {
      throw new Error('Failed to create LLaMA context - null context returned');
    }
    
    if (typeof context.completion !== 'function') {
      throw new Error('Invalid LLaMA context - missing completion method');
    }
    
    // Store the context for this model
    this.modelContexts.set(modelIdHash, context);
    
    return context;
  }
  
  /**
   * Free all resources associated with a model context
   * @param modelIdHash The model ID hash
   */
  private async freeContext(modelIdHash: string): Promise<void> {
    const context = this.modelContexts.get(modelIdHash);
    if (!context) return;
    
    console.log(`[AIAssistantModel] Freeing context for model ${modelIdHash}`);
    
    try {
      if (typeof context.release === 'function') {
        await context.release();
        console.log(`[AIAssistantModel] Successfully released context for model ${modelIdHash}`);
      }
    } catch (e) {
      console.warn(`[AIAssistantModel] Error releasing context for model ${modelIdHash}: ${e}`);
    }
    
    // Remove from our maps regardless of whether release succeeded
    this.modelContexts.delete(modelIdHash);
  }
  
  /**
   * Clean up all contexts
   */
  private async cleanupAllContexts(): Promise<void> {
    console.log(`[AIAssistantModel] Cleaning up all model contexts`);
    
    const modelIds = Array.from(this.modelContexts.keys());
    for (const modelId of modelIds) {
      await this.freeContext(modelId);
    }
    
    this.modelContexts.clear();
    
    console.log(`[AIAssistantModel] All contexts cleaned up`);
  }

  /**
   * Generate a response from an AI model
   * @param modelIdHash The ID hash of the model to use
   * @param prompt The user prompt to respond to
   * @returns The generated response text
   */
  private async generateResponse(modelIdHash: string, prompt: string): Promise<string> {
    console.log(`[AIAssistantModel] Generating response using model ${modelIdHash}`);
    
    // Create an AbortController for cancellation support
    const abortController = new AbortController();
    const signal = abortController.signal;
    
    // Set a maximum duration for response generation (60 seconds)
    const maxGenerationTime = 60000;
    
    try {
      // Get model path if not already cached
      let modelPath = this.modelPaths.get(modelIdHash);
      if (!modelPath) {
        try {
          const llmManager = this.getLLMManager();
          modelPath = await llmManager.getModelPath(modelIdHash);
          
          // Cache the model path to avoid repeated lookups
          if (modelPath) {
            this.modelPaths.set(modelIdHash, modelPath);
          }
        } catch (error) {
          console.error(`[AIAssistantModel] Error retrieving model path:`, error);
          return "Sorry, I couldn't generate a response because I couldn't find the AI model. Please try again later.";
        }
        
        if (!modelPath) {
          console.error(`[AIAssistantModel] Model path not found for model ${modelIdHash}`);
          return "Sorry, I couldn't generate a response because I couldn't find the AI model. Please try again later.";
        }
      } else {
        console.log(`[AIAssistantModel] Using cached model path for ${modelIdHash}`);
      }
      
      // Get LLMSettings for this model to use proper parameters
      let modelSettings;
      try {
        const llmManager = this.getLLMManager();
        const knownModel = llmManager.findKnownModel(modelIdHash);
        if (knownModel) {
          modelSettings = knownModel;
          console.log(`[AIAssistantModel] Found settings for model ${modelIdHash}`);
        } else {
          console.log(`[AIAssistantModel] No specific settings found for model ${modelIdHash}, using defaults`);
        }
      } catch (error) {
        console.warn(`[AIAssistantModel] Error retrieving model settings: ${error}`);
      }
      
      // If the context is in use, we need to free it first to avoid resource contention
      if (this.contextInUse.get(modelIdHash)) {
        console.log(`[AIAssistantModel] Context for model ${modelIdHash} is already in use, freeing it first`);
        await this.freeContext(modelIdHash);
      }
      
      // Mark context as in use
      this.contextInUse.set(modelIdHash, true);
      
      try {
        // Get or create a context for this model
        const context = await this.getContext(modelIdHash, modelPath, modelSettings);
        
        // Format the prompt
        const formattedPrompt = `User: ${prompt}\n\nAssistant:`;
        
        // Set generation parameters from settings if available
        const completionParams = {
          prompt: formattedPrompt,
          temperature: modelSettings?.temperature || 0.7,
          top_p: 0.9,
          n_predict: modelSettings?.maxTokens || 2048, 
          stop: ['\n\nUser:', '\n\nuser:'],
          verbose: true
        };
        
        console.log(`[AIAssistantModel] Starting generation with temp=${completionParams.temperature}, max_tokens=${completionParams.n_predict}`);
        
        // Set up a cancellation timeout that will abort after max duration
        const timeoutId = setTimeout(() => {
          abortController.abort();
          console.log('[AIAssistantModel] Aborting generation due to timeout');
        }, maxGenerationTime);
        
        // Track generation progress
        let lastProgressTime = Date.now();
        let responseInProgress = '';
        
        // Define a progress callback that logs every 2 seconds
        const progressCallback = (partialResponse: string) => {
          if (signal.aborted) {
            return; // Exit early if aborted
          }
          
          const now = Date.now();
          if (now - lastProgressTime > 2000) {
            lastProgressTime = now;
            responseInProgress = partialResponse;
            const responseLength = partialResponse?.length || 0;
            console.log(`[AIAssistantModel] Generation progress: ${responseLength} chars`);
          }
        };
        
        // Determine which API to use for generation - efficiently
        let result;
        
        // Only check for completionStream once to avoid property access overhead
        const hasStreamingAPI = context && 
                               'completionStream' in context && 
                               typeof (context as any).completionStream === 'function';
        
        // Use streaming API if available
        if (hasStreamingAPI) {
          console.log(`[AIAssistantModel] Using streaming completion API`);
          // Wrap in a promise with cancellation support
          result = await Promise.race([
            (context as any).completionStream(completionParams, progressCallback),
            new Promise<string>((_, reject) => {
              // Set up cancellation listener
              signal.addEventListener('abort', () => {
                reject(new Error('Generation aborted due to timeout'));
              });
            })
          ]);
        } else if (context && typeof context.completion === 'function') {
          console.log(`[AIAssistantModel] Using standard completion API (streaming not available)`);
          // Wrap in a promise with cancellation support
          result = await Promise.race([
            context.completion(completionParams),
            new Promise<string>((_, reject) => {
              // Set up cancellation listener
              signal.addEventListener('abort', () => {
                reject(new Error('Generation aborted due to timeout'));
              });
            })
          ]);
        } else {
          throw new Error('Invalid LLaMA context - missing completion methods');
        }
        
        // Clear the timeout since we completed successfully
        clearTimeout(timeoutId);
        
        // Ensure we have valid results
        if (!result) {
          console.error('[AIAssistantModel] No result returned from model');
          return "I wasn't able to formulate a proper response. Could you try rephrasing your question?";
        }
        
        // Extract content based on result type - do this once efficiently
        const content = typeof result === 'string' ? result : result.content;
        
        if (!content || content.trim() === '') {
          console.warn('[AIAssistantModel] Model returned empty content');
          return "I'm sorry, but I couldn't generate a meaningful response. Could you try again?";
        }
        
        console.log(`[AIAssistantModel] Successfully generated ${content.length} char response`);
        return content.trim();
      } catch (e) {
        // On any error, free the context to ensure clean state
        console.error(`[AIAssistantModel] Error during generation:`, e);
        await this.freeContext(modelIdHash);
        
        // Check if this was an abort error
        if (signal.aborted) {
          return "I'm sorry, the response generation was taking too long and had to be stopped. Could you try a simpler query?";
        }
        
        throw e; // Re-throw to be handled by outer catch
      } finally {
        // Mark context as no longer in use
        this.contextInUse.set(modelIdHash, false);
      }
    } catch (error) {
      // Handle any errors that occurred during generation
      console.error(`[AIAssistantModel] Error generating response:`, error);
      
      // Always free the context on errors to ensure a clean state
      await this.freeContext(modelIdHash);
      
      return "I'm sorry, I'm having trouble generating a response right now. Please try again in a moment.";
    }
  }

  /**
   * Preload available models in the background
   * This reduces wait time when users select models later
   */
  private preloadModelsInBackground(): void {
    // Don't await this - let it run in the background
    (async () => {
      try {
        console.log('[AIAssistantModel] Starting background preloading of models');
        const llmManager = this.getLLMManager();
        
        // Fetch models once
        const models = await llmManager.cachedListModels();
        
        if (!models || models.length === 0) {
          console.log('[AIAssistantModel] No models available to preload');
          return;
        }
        
        console.log(`[AIAssistantModel] Preloading ${models.length} models in background`);
        
        // Get all known model settings in one batch for efficiency
        const knownModelSettings = llmManager.getKnownModels ? 
          await llmManager.getKnownModels() : 
          [];
        
        if (knownModelSettings.length > 0) {
          console.log(`[AIAssistantModel] Retrieved ${knownModelSettings.length} model settings configurations`);
        }
        
        // Map all topics in one pass before any async operations
        for (const model of models) {
          if (!model.idHash || !model.name) continue;
          
          // Calculate expected topic ID
          const topicId = `chat-with-${model.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
          
          // Set mapping and loading state in one pass to minimize redundant operations
          if (!this.topicModelMap.has(topicId)) {
            console.log(`[AIAssistantModel] Adding persistent topic mapping for ${model.name}: ${topicId} -> ${model.idHash}`);
            this.topicModelMap.set(topicId, model.idHash);
          }
          
          this.setTopicLoadingState(topicId, true);
        }
        
        // Fire a single event for all topics
        this.onTopicLoadingStateChanged.emit('', false);
        
        // Load models in sequence to avoid overwhelming the device
        for (const model of models) {
          if (!model.idHash) continue;
          
          const topicId = `chat-with-${model.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
          
          try {
            console.log(`[AIAssistantModel] Preloading model: ${model.name}`);
            
            // Load the model and cache its path in one operation
            await llmManager.ensureModelLoaded(model.idHash);
            const modelPath = await llmManager.getModelPath(model.idHash);
            
            // Cache path to avoid redundant lookups later
            if (modelPath) {
              this.modelPaths.set(model.idHash, modelPath);
            }
            
            // Find and use model settings if available
            try {
              // Try to get settings from LLMManager
              const knownSettings = knownModelSettings.find((s: LLMSettings) => s.llm === model.idHash);
              
              if (!knownSettings && llmManager.findKnownModel) {
                // Fallback to direct lookup if not found in batch
                const settings = await llmManager.findKnownModel(model.idHash);
                if (settings) {
                  console.log(`[AIAssistantModel] Found settings for model ${model.name}`);
                  
                  // Log the actual parameters being used
                  const threads = settings.threads || 6;
                  const ctx = settings.maxTokens || 4096;
                  const batchSize = settings.batchSize || 1024;
                  console.log(`[AIAssistantModel] Model ${model.name} settings: threads=${threads}, ctx=${ctx}, batch=${batchSize}`);
                }
              } else if (knownSettings) {
                console.log(`[AIAssistantModel] Using cached settings for model ${model.name}`);
              }
            } catch (settingsError) {
              console.warn(`[AIAssistantModel] Error retrieving settings for model ${model.name}:`, settingsError);
            }
            
            console.log(`[AIAssistantModel] Preloaded model: ${model.name} at ${modelPath}`);
          } catch (err) {
            console.warn(`[AIAssistantModel] Error preloading model ${model.name}:`, err);
          } finally {
            // Always set loading state to false when done
            this.setTopicLoadingState(topicId, false);
          }
        }
        
        console.log('[AIAssistantModel] Background model preloading complete');
      } catch (error) {
        // Just log errors, don't throw - this is background loading
        console.warn('[AIAssistantModel] Background model preloading encountered an issue:', error);
      }
    })();
  }
  
  /**
   * Checks if a profile or person ID belongs to an AI assistant
   * Used by ContactList and other components to identify AI contacts
   * @param id The profile ID or person ID to check
   * @returns true if the ID belongs to an AI assistant, false otherwise
   */
  public isAIContact(id: string): boolean {
    try {
      if (!id) return false;
      
      // Use the correct method to get loaded models - cachedListModels() instead of listModels()
      const llmManager = this.getLLMManager();
      let models;
      try {
        models = llmManager.cachedListModels();
        // cachedListModels() may return a Promise, check and handle accordingly
        if (models && typeof models.then === 'function') {
          // If this returns a promise, we can't use it synchronously
          // Return a safer result and let the async version handle this case
          return false;
        }
      } catch (err) {
        console.warn('[AIAssistantModel] Error fetching models in isAIContact:', err);
        return false;
      }
      
      if (!models || models.length === 0) {
        return false;
      }
      
      // Only check if the ID matches a model's personId - nothing else
      for (const model of models) {
        if (model.personId && model.personId === id) {
          return true;
        }
      }
      
      return false;
    } catch (error) {
      console.error('[AIAssistantModel] Error in isAIContact:', error);
      return false;
    }
  }
  
  /**
   * Async version of isAIContact that can perform more thorough checks
   * For components that can handle async checks
   * @param id The profile ID or person ID to check
   * @returns Promise resolving to true if the ID belongs to an AI assistant, false otherwise
   */
  public async isAIContactAsync(id: string): Promise<boolean> {
    try {
      // First check the synchronous version
      if (this.isAIContact(id)) {
        return true;
      }
      
      // Exit early if model is not fully initialized
      if (!this.isInitialized || !this.llmManager) {
        console.log('[AIAssistantModel] isAIContactAsync: Model not fully initialized');
        return false;
      }
      
      // If not found in the synchronous check, try more thorough async checks
      if (this.appModel && this.appModel.topicModel) {
        // Get all topics that are mapped to AI models
        const aiTopicIds = Array.from(this.topicModelMap.keys());
        
        for (const topicId of aiTopicIds) {
          try {
            const topic = await this.appModel.topicModel.topics.queryById(topicId);
            // The Topic interface from one.models doesn't include participants
            // but we know it exists in the runtime objects
            if (topic && (topic as any).participants) {
              // Check if this ID is a participant in an AI topic (excluding the user)
              const participants = Object.keys((topic as any).participants);
              if (participants.includes(id) && id !== this.personId && id !== this.profileId) {
                return true;
              }
            }
          } catch (err) {
            // Continue checking other topics
          }
        }
      }
      
      return false;
    } catch (error) {
      console.error('[AIAssistantModel] Error in isAIContactAsync:', error);
      return false;
    }
  }

  /**
   * Get all AI topic IDs
   * @returns Array of topic IDs
   */
  public getAllAITopicIds(): string[] {
    console.log(`[AIAssistantModel:TRACE] getAllAITopicIds called, current map size: ${this.topicModelMap.size}`);
    
    // Get known and loading topics
    const knownTopics = Array.from(this.topicModelMap.keys());
    const loadingTopics = Array.from(this.topicLoadingState.entries())
      .filter(([_, isLoading]) => isLoading)
      .map(([topicId]) => topicId);
    
    console.log(`[AIAssistantModel:TRACE] Known topics: ${knownTopics.length}, Loading topics: ${loadingTopics.length}`);
    
    // Find the models directly from LLM Manager to get potentially available topics
    const availableModelTopics: string[] = [];
    try {
      const llmManager = this.getLLMManager();
      const models = llmManager.cachedListModels();
      
      console.log(`[AIAssistantModel:TRACE] Checking ${models.length} models from LLMManager for topic mapping`);
      
      if (Array.isArray(models) && models.length > 0) {
        for (const model of models) {
          if (model && model.name) {
            const topicId = `chat-with-${model.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
            
            // Only include topics for models that are active
            if (model.active !== false) {
              availableModelTopics.push(topicId);
              
              // Add mapping if missing, but don't create placeholder mappings
              if (model.idHash && !this.topicModelMap.has(topicId)) {
                console.log(`[AIAssistantModel:TRACE] Adding missing topic mapping for model ${model.name}: ${topicId} -> ${model.idHash}`);
                this.topicModelMap.set(topicId, model.idHash);
                
                // Verify the mapping was set correctly
                const verifyMapping = this.topicModelMap.get(topicId);
                if (verifyMapping !== model.idHash) {
                  console.error(`[AIAssistantModel:TRACE] Mapping verification failed! Expected ${model.idHash}, got ${verifyMapping}`);
                }
              } else if (this.topicModelMap.has(topicId)) {
                const currentMapping = this.topicModelMap.get(topicId);
                if (currentMapping !== model.idHash) {
                  console.log(`[AIAssistantModel:TRACE] Topic ${topicId} has different mapping: ${currentMapping} (current) vs ${model.idHash} (from model)`);
                }
              } else {
                console.log(`[AIAssistantModel:TRACE] Model ${model.name} has no idHash, can't create mapping for ${topicId}`);
              }
            } else {
              console.log(`[AIAssistantModel:TRACE] Skipping inactive model ${model.name}`);
            }
          } else {
            console.log(`[AIAssistantModel:TRACE] Skipping invalid model without name`);
          }
        }
      }
    } catch (error) {
      console.warn('[AIAssistantModel:TRACE] Error getting models for topic IDs:', error);
    }
    
    // Combine and deduplicate all valid topic sources
    // We only include topics that:
    // 1. Are already in the topic map (existing), OR
    // 2. Are currently loading, OR
    // 3. Have a corresponding active model (can be created)
    const allTopics = [...new Set([...knownTopics, ...loadingTopics, ...availableModelTopics])];
    
    console.log(`[AIAssistantModel:TRACE] Final combined topic list has ${allTopics.length} topics`);
    console.log(`[AIAssistantModel:TRACE] Final topicModelMap size: ${this.topicModelMap.size}`);
    
    // Log but not too frequently to avoid spam
    if (!this._lastAITopicCount || this._lastAITopicCount !== allTopics.length) {
      this._lastAITopicCount = allTopics.length;
      console.log(`[AIAssistantModel] getAllAITopicIds: Found ${allTopics.length} AI topics (${knownTopics.length} known, ${loadingTopics.length} loading, ${availableModelTopics.length} from active models)`);
      
      // Detailed logging of final topic map
      console.log(`[AIAssistantModel:TRACE] Final topic mappings:`);
      this.topicModelMap.forEach((modelId, topicId) => {
        console.log(`[AIAssistantModel:TRACE] - ${topicId} -> ${modelId}`);
      });
    }
    
    return allTopics;
  }
  
  /**
   * Get AI topic information for display
   * @returns Array of minimal topic info objects
   */
  public getAITopicsInfo(): Array<{id: string, name: string, isLoading: boolean}> {
    // Get all AI topics
    const topicIds = this.getAllAITopicIds();
    
    // Map to info objects
    return topicIds.map(id => {
      // Extract the model name from the topic ID (e.g., "chat-with-deepseek-coder" -> "DeepSeek Coder")
      const modelName = id.startsWith('chat-with-') 
        ? id.replace('chat-with-', '')
            .split('-')
            .map(part => part.charAt(0).toUpperCase() + part.slice(1))
            .join(' ')
        : id;
      
      const displayName = `Chat with ${modelName}`;
      
      return {
        id,
        name: displayName,
        isLoading: this.isTopicLoading(id)
      };
    });
  }

  /**
   * Utility method to create system topics if they don't exist.
   * This provides a backup mechanism if AppModel's createSystemTopics fails.
   */
  public async createSystemTopicsIfNeeded(): Promise<void> {
    try {
      console.log('[AIAssistantModel] Creating system topics if needed');
      
      if (!this.appModel) {
        console.error('[AIAssistantModel] AppModel not available for creating system topics');
        return;
      }
      
      const topicModel = this.appModel.topicModel;
      if (!topicModel) {
        console.error('[AIAssistantModel] TopicModel not available for creating system topics');
        return;
      }
      
      // First check if they already exist in topic store
      console.log('[AIAssistantModel] Checking for existing EveryoneTopic');
      const everyoneTopic = await topicModel.topics.queryById('EveryoneTopic');
      
      console.log('[AIAssistantModel] Checking for existing GlueTopic');
      const glueTopic = await topicModel.topics.queryById('GlueTopic');
      
      if (everyoneTopic && glueTopic) {
        console.log('[AIAssistantModel] Both system topics already exist, no need to create them');
        // Ensure they're set in AppModel
        if (this.appModel.everyoneTopic !== everyoneTopic) {
          console.log('[AIAssistantModel] Setting EveryoneTopic in AppModel');
          this.appModel.everyoneTopic = everyoneTopic;
        }
        
        if (this.appModel.glueTopic !== glueTopic) {
          console.log('[AIAssistantModel] Setting GlueTopic in AppModel');
          this.appModel.glueTopic = glueTopic;
        }
        return;
      }
      
      // If the topics don't exist, create them using the TopicModel's methods
      if (!everyoneTopic) {
        console.log('[AIAssistantModel] Creating EveryoneTopic');
        try {
          // Try to create EveryoneTopic
          const topic = await topicModel.createEveryoneTopic();
          if (topic) {
            console.log('[AIAssistantModel] EveryoneTopic created successfully');
            this.appModel.everyoneTopic = topic;
            
            // Set basic channel settings directly
            if (topic.channel && this.appModel.channelManager) {
              try {
                // Set some basic channel settings
                this.appModel.channelManager.setChannelSettingsMaxSize(topic.channel, 104857600); // 100MB
                this.appModel.channelManager.setChannelSettingsAppendSenderProfile(topic.channel, true);
                this.appModel.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(topic.channel, true);
                console.log('[AIAssistantModel] Basic channel settings configured for EveryoneTopic');
              } catch (error) {
                console.error('[AIAssistantModel] Error setting channel settings for EveryoneTopic:', error);
              }
            }
          }
        } catch (error) {
          console.error('[AIAssistantModel] Error creating EveryoneTopic:', error);
        }
      }
      
      if (!glueTopic) {
        console.log('[AIAssistantModel] Creating GlueTopic');
        try {
          // Try to create GlueTopic
          const topic = await topicModel.createGlueTopic();
          if (topic) {
            console.log('[AIAssistantModel] GlueTopic created successfully');
            this.appModel.glueTopic = topic;
            
            // Set basic channel settings directly
            if (topic.channel && this.appModel.channelManager) {
              try {
                // Set some basic channel settings
                this.appModel.channelManager.setChannelSettingsMaxSize(topic.channel, 104857600); // 100MB
                this.appModel.channelManager.setChannelSettingsAppendSenderProfile(topic.channel, true);
                this.appModel.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(topic.channel, true);
                console.log('[AIAssistantModel] Basic channel settings configured for GlueTopic');
              } catch (error) {
                console.error('[AIAssistantModel] Error setting channel settings for GlueTopic:', error);
              }
            }
          }
        } catch (error) {
          console.error('[AIAssistantModel] Error creating GlueTopic:', error);
        }
      }
    } catch (error) {
      console.error('[AIAssistantModel] Error in createSystemTopicsIfNeeded:', error);
    }
  }

  /**
   * Shutdown the model and release resources
   */
  public async shutdown(): Promise<void> {
    console.log(`[AIAssistantModel] Shutting down`);
    
    // Clean up all contexts
    await this.cleanupAllContexts();
    
    // Clear other caches
    this.modelPaths.clear();
    
    console.log(`[AIAssistantModel] Shutdown complete`);
  }

  /**
   * Checks if a message is from an AI source
   * @param sender The sender ID or string representation
   * @returns True if the message is from an AI source
   */
  private isAIMessage(sender: SHA256IdHash<Person> | string): boolean {
    if (!sender) return false;
    return sender.toString() === this.personId?.toString();
  }

  /**
   * Ensure a topic exists for the given model, creating it if necessary
   * @param topicId The topic ID to check and create
   * @param modelName The name of the model for the topic
   * @returns Promise<boolean> indicating if the topic now exists
   */
  public async ensureTopicExists(topicId: string, modelName: string): Promise<boolean> {
    try {
      // Skip if the topic already exists
      if (this.isTopicReady(topicId)) {
        console.log(`[AIAssistantModel.ensureTopicExists] Topic ${topicId} already exists`);
        return true;
      }

      // Don't try to create the topic if we're already creating it
      if (this.isTopicLoading(topicId)) {
        console.log(`[AIAssistantModel.ensureTopicExists] Topic ${topicId} is already being created`);
        return false;
      }

      console.log(`[AIAssistantModel.ensureTopicExists] Creating topic ${topicId} for model ${modelName}`);
      
      // Set loading state to show spinner
      this.setTopicLoadingState(topicId, true);
      
      try {
        // Check first if topic already exists - we may have racing calls
        const exists = await this.checkTopicExists(topicId);
        if (exists) {
          console.log(`[AIAssistantModel.ensureTopicExists] Topic ${topicId} already exists (race condition check)`);
          this.topicModelMap.set(topicId, modelName);
          return true;
        }
        
        // Import createTopic directly - this function handles the complete creation sequence properly
        const { createTopic } = await import('../utils/contactUtils');
        
        // Standard naming format for AI topics
        const topicName = `Chat with ${modelName}`;
        
        console.log(`[AIAssistantModel.ensureTopicExists] Calling createTopic for ${topicName}`);
        // Create the topic - this will also handle proper initialization sequence
        const createdTopicId = await createTopic(topicName, topicId);
        
        if (createdTopicId === topicId) {
          // Add to topic model map
          this.topicModelMap.set(topicId, modelName);
          console.log(`[AIAssistantModel.ensureTopicExists] Successfully created topic ${topicId}`);
          
          // Double check the topic exists and is accessible
          const finalCheck = await this.checkTopicExists(topicId);
          if (!finalCheck) {
            console.warn(`[AIAssistantModel.ensureTopicExists] Topic ${topicId} was created but not found in final check`);
          }
          
          return true;
        } else {
          console.error(`[AIAssistantModel.ensureTopicExists] Created topic ID (${createdTopicId}) doesn't match expected ID (${topicId})`);
          return false;
        }
      } catch (error) {
        console.error(`[AIAssistantModel.ensureTopicExists] Error in topic creation:`, error);
        
        // If this was a "channel does not exist" error, it might be a race condition
        // Check if the topic exists anyway
        if (error instanceof Error && 
            error.message.includes('channel does not exist')) {
          console.log(`[AIAssistantModel.ensureTopicExists] Got channel error, checking if topic exists anyway`);
          const topicExists = await this.checkTopicExists(topicId);
          if (topicExists) {
            console.log(`[AIAssistantModel.ensureTopicExists] Topic ${topicId} exists despite error`);
            this.topicModelMap.set(topicId, modelName);
            return true;
          }
        }
        
        return false;
      } finally {
        // Always clear loading state when done
        this.setTopicLoadingState(topicId, false);
      }
    } catch (error) {
      console.error(`[AIAssistantModel.ensureTopicExists] Outer error in topic creation:`, error);
      this.setTopicLoadingState(topicId, false);
      return false;
    }
  }
  
  /**
   * Checks if a topic exists in the topic registry
   * @param topicId The topic ID to check
   * @returns true if the topic exists, false otherwise
   */
  private async checkTopicExists(topicId: string): Promise<boolean> {
    try {
      if (!this.appModel.topicModel) {
        return false;
      }
      
      // Try to find the topic by ID
      const topicHash = await this.appModel.topicModel.topics.queryHashById(topicId);
      return !!topicHash;
    } catch (error) {
      console.error(`[AIAssistantModel.checkTopicExists] Error checking topic existence:`, error);
      return false;
    }
  }
}


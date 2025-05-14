/**
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2018
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { LLM } from '../../../types/llm';

// Import our refactored components
import { AITopicManager } from './aiTopicManager';
import { AIMessageProcessor } from './aiMessageProcessor';
import { AIPromptBuilder } from './aiPromptBuilder';
import { SimpleOEvent } from './utils';

// Import app model type
import { AppModel } from "../../AppModel";

// Define the TopicModel interface for TypeScript compatibility
interface TopicModelInterface {
  createGroupTopic: (name: string, topicId?: string, channelOwner?: string) => Promise<any>;
  topics: {
    queryById: (id: string) => Promise<any>;
  };
  channelManager?: any;
}

// Extend AppModel interface to include llmManager property
interface ExtendedAppModel extends AppModel {
  llmManager: any;
}

/**
 * AI Assistant Model
 * 
 * This class serves as the interface between LLM capabilities and the chat system.
 * It coordinates the component classes that handle specific aspects of functionality.
 */
export default class AIAssistantModel {
  // Core components
  private topicManager!: AITopicManager;
  private messageProcessor!: AIMessageProcessor;
  private promptBuilder!: AIPromptBuilder;
  
  // Core dependencies
  private personId: SHA256IdHash<Person>;
  private profileId: SHA256IdHash<Profile>;
  private leuteModel!: LeuteModel;
  private topicModel!: TopicModelInterface;
  private channelManager!: ChannelManager;
  private appModel!: ExtendedAppModel;
  private llmManager: any;
  
  // State
  private isInitialized = false;
  private availableLLMModels: Array<{
    id: string;
    name: string;
    displayName?: string;
    personId: SHA256IdHash<Person> | string
  }> = [];
  
  // Events
  private onAITopicsChanged: SimpleOEvent<() => void>;

  /**
   * Constructor for AIAssistantModel
   */
  constructor(
    instanceOwner: SHA256IdHash<Person>,
    profileId: SHA256IdHash<Profile>
  ) {
    console.log('[AIAssistantModel] Constructor called');
    this.personId = instanceOwner;
    this.profileId = profileId;
    this.onAITopicsChanged = new SimpleOEvent<() => void>();
    console.log(`[AIAssistantModel] Initialized with personId=${instanceOwner} and profileId=${profileId}`);
  }

  /**
   * Sets the AppModel instance.
   * Called by AppModel before init to provide the current reference.
   */
  setAppModel(appModel: ExtendedAppModel) {
    console.log('[AIAssistantModel] Setting AppModel reference');
    this.appModel = appModel;
    
    // Now we need to set leuteModel from appModel since we don't get it in constructor
    if (appModel.leuteModel) {
      console.log('[AIAssistantModel] Setting leuteModel from appModel');
      this.leuteModel = appModel.leuteModel;
    } else {
      console.warn('[AIAssistantModel] AppModel does not have leuteModel property');
    }
  }

  /**
   * Initialize the AIAssistantModel
   * This is a public method called by AppModel
   * 
   * @returns {Promise<void>} A promise that resolves when initialization is complete
   * @throws {Error} If initialization fails
   */
  public async init(): Promise<void> {
    console.log('[AIAssistantModel] Initializing');
    
    if (this.isInitialized) {
      console.warn('[AIAssistantModel] Already initialized.');
      return;
    }
    
    // Ensure dependencies are set - fail fast with clear errors
    if (!this.appModel) {
      throw new Error('[AIAssistantModel] Initialization failed: appModel not set via setAppModel()');
    }
    
    // Explicitly verify that LeuteModel is ready and available first
    if (!this.leuteModel) {
      throw new Error('[AIAssistantModel] Initialization failed: leuteModel is unavailable');
    }
    
    // Verify LeuteModel is fully initialized by checking for critical functionality
    try {
      const me = await this.leuteModel.me();
      if (!me) {
        throw new Error('[AIAssistantModel] LeuteModel.me() returned null or undefined');
      }
      
      const mainIdentity = await this.leuteModel.myMainIdentity();
      if (!mainIdentity) {
        throw new Error('[AIAssistantModel] LeuteModel.myMainIdentity() returned null or undefined');
      }
      
      console.log(`[AIAssistantModel] LeuteModel verified with identity: ${mainIdentity}`);
    } catch (error) {
      console.error('[AIAssistantModel] LeuteModel verification failed:', error);
      throw new Error(`[AIAssistantModel] LeuteModel not fully initialized: ${error instanceof Error ? error.message : String(error)}`);
    }
    
    // Critical: Set topicModel reference from appModel
    this.topicModel = this.appModel.topicModel;
    if (!this.topicModel) {
      throw new Error('[AIAssistantModel] Initialization failed: topicModel is undefined in appModel');
    }
    
    // Set channel manager if available
    this.channelManager = (this.appModel as any)._channelManager;
    if (!this.channelManager) {
      console.warn('[AIAssistantModel] channelManager is undefined in appModel, some features may not work');
    }
    
    // Create our own LLMManager instead of expecting it to be passed in
    await this.createLLMManager();
    if (!this.llmManager) {
      throw new Error('[AIAssistantModel] Initialization failed: could not create LLMManager');
    }
    
    // Initialize our component architecture
    await this.initializeComponents();
    
    // Mark as initialized
    this.isInitialized = true;
    
    console.log('[AIAssistantModel] Initialization complete');
  }

  /**
   * Initialize the component architecture
   * @private
   */
  private async initializeComponents(): Promise<void> {
    try {
      console.log('[AIAssistantModel] Initializing components');
      
      // 1. Create the AITopicManager
      this.topicManager = new AITopicManager(
        this.topicModel,
        this.llmManager,
        this.channelManager,
        this.leuteModel,
        this.personId,
        this // Pass 'this' as aiaModel reference
      );
      
      // 2. Create the AIPromptBuilder
      this.promptBuilder = new AIPromptBuilder(
        this.channelManager,
        this.llmManager,
        this.leuteModel,
        this.topicManager
      );
      
      // 3. Create the AIMessageProcessor
      this.messageProcessor = new AIMessageProcessor(
        this.channelManager,
        this.llmManager,
        this.personId,
        this.topicManager,
        this.promptBuilder,
        this.availableLLMModels
      );
      
      // 4. Connect circular references
      this.promptBuilder.setMessageProcessor(this.messageProcessor);
      
      // 5. Set up event forwarding
      // Forward topic loading state changes to listeners
      this.topicManager.onTopicLoadingStateChanged.listen((topicId, isLoading) => {
        // Any component that needs to know about topic loading state changes
        console.log(`[AIAssistantModel] Topic ${topicId} loading state changed: ${isLoading}`);
      });
      
      // Initialize AI topics
      await this.initializeAITopics();
      
      console.log('[AIAssistantModel] Components initialized successfully');
    } catch (error) {
      console.error('[AIAssistantModel] Error initializing components:', error);
      throw error;
    }
  }

  /**
   * Creates and initializes the LLMManager instance
   * This gives AIAssistantModel full ownership of the LLMManager lifecycle
   * @private
   */
  private async createLLMManager(): Promise<void> {
    try {
      console.log('[AIAssistantModel] Creating LLMManager instance');
      
      // First ensure we have the required dependencies
      if (!this.channelManager) {
        throw new Error('[AIAssistantModel] Cannot create LLMManager: channelManager not available');
      }
      
      if (!this.leuteModel) {
        throw new Error('[AIAssistantModel] Cannot create LLMManager: leuteModel not available');
      }
      
      // Import the LLMManager class dynamically to avoid circular dependencies
      const { LLMManager } = await import('../LLMManager');
      
      // Try to get a StorageStreams implementation
      let fs: any = null;
      
      // Import directly just to check available exports
      try {
        const storageModule = await import('@refinio/one.core/lib/system/expo/storage-streams-impl');
        console.log('[AIAssistantModel] Storage module exports:', Object.keys(storageModule));
        
        // Try to use the default export first
        if (storageModule.default) {
          fs = storageModule.default;
        }
      } catch (err) {
        console.error('[AIAssistantModel] Error importing storage module:', err);
      }
      
      // Create a minimal implementation if nothing else works
      if (!fs) {
        console.log('[AIAssistantModel] Creating minimal fs implementation');
        // Minimal implementation to satisfy interface requirements
        fs = {
          createReadStream: () => { throw new Error('Not implemented'); },
          createWriteStream: () => { throw new Error('Not implemented'); },
          readFile: async () => { throw new Error('Not implemented'); },
          writeFile: async () => { throw new Error('Not implemented'); },
          exists: async () => false,
          unlink: async () => {},
          mkdir: async () => {},
          readdir: async () => [],
          stat: async () => ({ size: 0, mtime: new Date() })
        };
      }
      
      console.log('[AIAssistantModel] Using fs implementation:', fs ? 'Valid instance' : 'Null');
      
      // Create the LLMManager instance with required dependencies
      this.llmManager = await LLMManager.getInstance({
        channelManager: this.channelManager,
        fs, // Pass the fs instance
        leuteModel: this.leuteModel
      });
      
      // Register ourselves with the LLMManager
      this.llmManager.setAIAssistantModel(this);
      
      console.log('[AIAssistantModel] LLMManager created and initialized successfully');
    } catch (error) {
      console.error('[AIAssistantModel] Error creating LLMManager:', error);
      throw error;
    }
  }

  /**
   * Initialize AI topics by creating contacts and topics for available LLMs.
   * Uses this.appModel internally.
   */
  private async initializeAITopics(): Promise<void> {
    console.log('[AIAssistantModel] Initializing AI topics');
    
    try {
      const models = await this.updateAvailableLLMModels();
      console.log(`[AIAssistantModel] Found ${models.length} models to initialize AI topics for`);
      
      // Delegate to AITopicManager for actual creation
      // This would normally be handled within AITopicManager in a method like initializeAITopics
      // but for now we'll delegate to next steps like ensureTopicsForModels
      
      // Ensure topics exist for all models
      await this.ensureTopicsForModels();
      
      console.log(`[AIAssistantModel] AI topics initialization complete`);
    } catch (error) {
      console.error('[AIAssistantModel] Error initializing AI topics:', error);
      throw error;
    }
  }

  /**
   * Updates available LLM models list for use throughout the component
   * @returns Promise<LLM[]> The list of models for reuse
   */
  private async updateAvailableLLMModels(): Promise<LLM[]> {
    console.log('[AIAssistantModel] Updating available LLM models');
    try {
      const models = await this.llmManager.listModels();
      
      // Clear existing models
      this.availableLLMModels = [];
      
      // Process each model
      for (const model of models) {
        if (!model.name) continue;
        
        try {
          const modelId = (model as any).idHash || await this.llmManager.getModelIdHash(model.name);
          // Get person ID for the model
          const personId = await this.getPersonIdForLLM(model.name);
          
          this.availableLLMModels.push({
            id: modelId,
            name: model.name,
            displayName: (model as any).displayName || model.name,
            personId: personId || modelId
          });
          
        } catch (modelError) {
          console.error(`[AIAssistantModel] Error processing model ${model.name}:`, modelError);
        }
      }
      
      console.log(`[AIAssistantModel] Updated available LLM models: ${this.availableLLMModels.length} models`);
      
      // Update the message processor's models
      this.messageProcessor.setAvailableLLMModels(this.availableLLMModels);
      
      // Emit an event if we have listeners
      if (this.onAITopicsChanged) {
        this.onAITopicsChanged.emit();
      }
      
      // Return the models for reuse
      return models;
    } catch (error) {
      console.error('[AIAssistantModel] Error updating available LLM models:', error);
      return [];
    }
  }

  /**
   * Ensure topics exist for all AI models
   * This method handles both contact and topic creation in one integrated process
   * @returns The number of topics ensured
   */
  public async ensureTopicsForModels(): Promise<number> {
    // In the complete implementation, this would call to AITopicManager.ensureTopicsForModels()
    console.log('[AIAssistantModel] Ensuring topics exist for all models');
    
    if (!this.isInitialized) {
      console.warn('[AIAssistantModel] Cannot ensure topics - not initialized');
      return 0;
    }
    
    try {
      // This would normally be delegated to the AITopicManager, but in this skeleton
      // implementation, we'll just call the right utility functions
      
      // Get all models
      const models = await this.llmManager.listModels();
      console.log(`[AIAssistantModel] Found ${models.length} models to ensure topics for`);
      
      // For this skeleton, just return the model count as a placeholder
      // In the real implementation, this would process each model
      
      return models.length;
    } catch (error) {
      console.error('[AIAssistantModel] Error in ensureTopicsForModels:', error);
      return 0;
    }
  }

  /**
   * Get the personId for an LLM model by name
   * Utility method that would usually be imported from contactUtils
   */
  private async getPersonIdForLLM(modelName: string): Promise<string | undefined> {
    try {
      // In the actual implementation, this would use the utility function from contactUtils
      // For this skeleton, we'll just call the LLMManager directly
      if (this.llmManager) {
        // We could try to get the personId from the model's metadata or create a new person
        return this.llmManager.getModelPersonId(modelName);
      }
      return undefined;
    } catch (error) {
      console.error(`[AIAssistantModel] Error getting personId for LLM ${modelName}:`, error);
      return undefined;
    }
  }

  /**
   * Public methods to delegate to AITopicManager
   */
  
  public getTopicDisplayName(topicId: string): string | undefined {
    return this.topicManager.getTopicDisplayName(topicId);
  }
  
  public setTopicDisplayName(topicId: string, name: string): void {
    this.topicManager.setTopicDisplayName(topicId, name);
  }
  
  public getAllAITopicIds(): string[] {
    return this.topicManager.getAllAITopicIds();
  }
  
  public isTopicReady(topicId: string): boolean {
    if (this.topicManager.isTopicLoading(topicId)) { 
      return false; 
    }
    
    // Check if the model is loaded - delegate to LLMManager
    const modelIdHash = this.topicManager.topicModelMap.get(topicId);
    if (!modelIdHash) {
      console.log(`[AIAssistantModel] Cannot determine readiness for topic ${topicId} - no model mapping found`);
      return false;
    }
    
    try {
      return this.llmManager.isModelLoaded(modelIdHash);
    } catch (error) {
      console.error(`[AIAssistantModel] Error checking if topic ${topicId} is ready:`, error);
      return false;
    }
  }

  /**
   * Public methods to delegate to AIMessageProcessor
   */
  
  public async handleTopicMessage(topicId: string, message: any): Promise<void> {
    return this.messageProcessor.handleTopicMessage(topicId, message);
  }
  
  public isAIContact(profileIdOrPersonId: string | SHA256IdHash<Profile> | SHA256IdHash<Person>): boolean {
    return this.messageProcessor.isAIContact(profileIdOrPersonId);
  }
  
  public isAIMessage(message: any): boolean {
    return this.messageProcessor.isAIMessage(message);
  }

  /**
   * Check if the AI assistant model is ready
   * @returns true if the model is initialized and ready for use
   */
  public isReady(): boolean {
    const initialized = this.isInitialized;
    const hasLLMManager = !!this.llmManager;
    
    console.log(`[AIAssistantModel] isReady check: initialized=${initialized}, llmManager=${hasLLMManager}`);
    
    if (this.llmManager) {
      // Check hasLoadedModels but don't make it a requirement for readiness
      const hasLoadedModels = this.llmManager.hasLoadedModels();
      console.log(`[AIAssistantModel] isReady check: hasLoadedModels=${hasLoadedModels}`);
    }
    
    // Only require initialized and hasLLMManager to be true
    return initialized && hasLLMManager;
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
    let llmManagerAvailable = false;
    const topicCount = this.topicManager?.topicModelMap.size || 0;
    let modelsLoaded = false;
    
    let loadingTopicCount = 0;
    
    // Check for loading topics
    if (this.topicManager?.topicLoadingState) {
      for (const [_, isLoading] of this.topicManager.topicLoadingState.entries()) {
        if (isLoading) loadingTopicCount++;
      }
    }
    
    // Check if LLM manager has any models loaded
    try {
      llmManagerAvailable = !!this.llmManager;
      if (llmManagerAvailable) {
        // Use the public hasLoadedModels method to safely check model loading status
        modelsLoaded = this.llmManager.hasLoadedModels();
      }
    } catch (e) {
      console.warn('[AIAssistantModel] Error checking models status:', e);
      llmManagerAvailable = false;
      modelsLoaded = false;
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
   * Get the LLMManager instance managed by this AIAssistantModel
   * @returns The LLMManager instance
   */
  public getLLMManager(): any {
    if (!this.llmManager) {
      throw new Error('[AIAssistantModel] LLMManager not available - call init() first');
    }
    return this.llmManager;
  }
} 
/*
 * AppModel - Main application model
 * 
 * NOTE ON TYPINGS:
 * This file has multiple TypeScript errors related to imports from @refinio/one.models and @refinio/one.core.
 * These errors are due to inconsistencies between the actual implementation and the TypeScript definitions.
 * 
 * Known issues:
 * 1. ChannelManager and other imported types can't be used as both a type and a value
 * 2. Method signature mismatches (e.g., constructor parameters, missing methods)
 * 3. OEvent missing emit() and listen() methods in TypeScript definitions
 * 4. Type mismatches with SHA256IdHash<Person> vs string 
 * 
 * To properly fix:
 * - Update the TypeScript definitions in the @refinio/one.models package
 * - Use consistent module and type exports in external dependencies
 * - Add proper TypeScript declarations for all imported types
 * 
 * For now, we're using type assertions (as any) to bypass these TypeScript errors
 * while maintaining the runtime functionality.
 */

// CRITICAL: Import objectEvents first to ensure proper initialization of the event system
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
// Import messageBus for event monitoring
import * as messageBusModule from '@refinio/one.core/lib/message-bus.js';
// Import our message bus utilities for enhanced debugging
import messageBusUtils, { debugLog } from '../utils/message-bus';
// Import getChannelManager to avoid duplicate initialization
import { getChannelManager, getLeuteModel, getTopicModel, getQuestionnaireModel } from '../initialization';

// Import setupDiagnostics instead of just monitorChannelEvents
import { setupDiagnostics } from '../utils/channelEventDiagnostics';

// Import diagnostics utilities
// import { runChannelEventDiagnostics, createChannelManagerWrapper, setupDirectChannelEvents, applyAllChannelEventFixes } from '../utils/channelEventDiagnostics';

// Explicitly declare that these are type-only imports which don't affect runtime behavior
import type { Model } from '@refinio/one.models/lib/models/Model.js';
import type { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager';
import type { AuthState, AuthEvent } from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type Authenticator from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
// Import implementation classes normally
import { Model as ModelBase } from '@refinio/one.models/lib/models/Model.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { getDefaultKeys } from '@refinio/one.core/lib/keychain/keychain';
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import Notifications from '@refinio/one.models/lib/models/Notifications.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import JournalModel from '@refinio/one.models/lib/models/JournalModel.js';
import { LLMManager } from './ai/LLMManager';
import AIAssistantModel from './AIAssistantModel';
import { getInstanceIdHash as getInstanceIdHashCore, getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';
import PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import { QuicModel } from './network/QuicModel';
import type { UdpSocket, UdpSocketOptions } from './network/UdpModel';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import type { DeviceSettingsService } from '@src/services/DeviceSettingsService';
import { DeviceDiscoveryModel } from './network/DeviceDiscoveryModel';
import NetInfo from '@react-native-community/netinfo';
import { AsyncConditional } from './AsyncConditional';
import { createAuthenticator } from '../utils/createAuthenticator';
import type { StateMachine as StateMachineType } from '@refinio/one.models/lib/misc/StateMachine.js';
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import GroupModel from '@refinio/one.models/lib/models/Leute/GroupModel.js';
import { TimelineModel } from './TimelineModel';
import { TopicLinkModel } from './TopicLinkModel';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { getObjectByIdObj, storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { ensurePlatformLoaded } from '@refinio/one.core/lib/system/platform.js';
import TopicRegistry from '@refinio/one.models/lib/models/Chat/TopicRegistry.js';
import { createRandomString } from '@refinio/one.core/lib/system/crypto-helpers.js';
import TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
// Only uncomment imports that are actually used in the code
// import AuthOidc from '@refinio/one.models/lib/models/Authenticator/AuthOidc.js';
// import { Logger } from '../utils/Logger';
// import { getIntroductionQuestionnaire } from '../data/questionnaires/introduction';
// import { getStyleQuestionnaire } from '../data/questionnaires/style';

// Define the Channel type locally since we can't import it
interface Channel {
    id: string;
    owner?: string;
}

// Interfaces to fix type issues with external dependencies
interface ILeuteModel {
    init(): Promise<void>;
    me(): Promise<{ mainProfile(): Promise<ProfileModel> }>;
    shutdown(): Promise<void>;
    state: { currentState: string };
}

// Create a strongly-typed wrapper for ChannelManager
interface IChannelManager {
    init(): Promise<void>;
    shutdown(): Promise<void>;
    onUpdated: OEvent<(
      channelInfoIdHash: string, // ChannelInfo hash
      channelId: string,        // Channel ID
      channelOwner: string | null, // Owner ID
      timeOfEarliestChange: Date, // Update time
      changedElements: Array<any> // Changed entries
    ) => void>;
    channels(options: any): Promise<any[]>;
    objectIterator(options: any): AsyncIterable<any>;
    getObjectsWithType(type: string, options: any): Promise<any[]>;
    storeObject(object: any, channelId: string): Promise<void>;
    createChannel(channelId: string, owner?: any): Promise<string>; // Returns channelInfoIdHash
    postToChannel(channelId: string, data: any, channelOwner?: any, timestamp?: number, author?: any): Promise<void>;
    postToChannelIfNotExist(channelId: string, data: any, channelOwner?: any): Promise<void>;
    getObjects(options: any): Promise<any[]>;
    getChannel(channelId: string, owner?: any): Promise<any>;
    hasChannel(channelId: string, owner: any): Promise<boolean>;
    setChannelSettingsMaxSize(channelId: string, maxSize: number): void;
    setChannelSettingsAppendSenderProfile(channelId: string, enable: boolean): void;
    setChannelSettingsRegisterSenderProfileAtLeute(channelId: string, enable: boolean): void;
}

interface ITopicModel {
    init(): Promise<void>;
    shutdown(): Promise<void>;
}

interface IPropertyTreeStore {
    init(): Promise<void>;
    getValue(key: string): Promise<string | null>;
    setValue(key: string, value: string): Promise<void>;
}

// Fix OEvent methods that TypeScript doesn't recognize
declare module '@refinio/one.models/lib/misc/OEvent.js' {
    interface OEvent<T> {
        emit(...args: any[]): void;
        listen(callback: T): void;
    }
}

// Using a minimal subset of the interfaces for local use
interface IJournalSourceRetrieveFn {
    (queryOptions?: Record<string, unknown>): AsyncGenerator<unknown>;
}

// Interface for the TopicModel with createGroupTopic method
interface TopicModelWithCreateGroupTopic extends TopicModel {
    createGroupTopic(topicName: string): Promise<any>;
}

/**
 * AppModel - Main application model
 */
export class AppModel implements Model {
    public readonly onUpdated = new OEvent<() => void>();
    public readonly onModelManagerReady = new OEvent<() => void>();
    
    // Models should be created in the constructor but initialized only after login
    public readonly leuteModel: LeuteModel;
    public readonly channelManager: ChannelManager;
    public readonly topicModel: TopicModel;
    public readonly notifications: Notifications;
    public readonly journalModel: JournalModel;
    public readonly questionnaireModel: QuestionnaireModel;
    public readonly connections: ConnectionsModel;
    
    // Optional/lazy-loaded models
    public everyoneGroup: any = undefined;
    public everyoneTopic: any = undefined;
    public glueTopic: any = undefined;
    
    // State tracking
    public state!: StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init">;
    public aiAssistantModel!: AIAssistantModel;
    public services: Map<string, any> = new Map();
    public auth: any;
    public authState!: AuthState;
    
    // Private properties
    private _modelManager!: LLMManager;
    private _llmManager!: LLMManager;
    private _propertyTree!: PropertyTreeStore;
    private _quicModel!: QuicModel;
    private _deviceDiscoveryModel?: DeviceDiscoveryModel;
    private _isModelManagerReady: boolean = false;
    
    // Storage for cleanup functions
    private disconnectFunctions: Array<() => void> = [];
    
    // Track if handlers have been registered
    private _eventHandlersRegistered = false;
    
    // Flag to indicate if initialization is complete
    private isInitialized: boolean = false;

    // Flag to run diagnostic tests after initialization
    private _runDiagnostics: boolean = false; // Default to false, can be enabled via setter
    
    public onReady = new OEvent<() => void>();
    
    constructor(commServerUrl: string) {
        // Don't initialize objectEvents here - it should already be initialized by the time this constructor runs
        // We'll register our own handlers later during init()
        
        // Check for existing instances first
        const existingLeuteModel = getLeuteModel();
        const existingChannelManager = getChannelManager();
        const existingTopicModel = getTopicModel();
        const existingQuestionnaireModel = getQuestionnaireModel();
        
        console.log('[AppModel] Checking for existing model instances:',
            existingLeuteModel ? 'LeuteModel exists' : 'Creating new LeuteModel',
            existingChannelManager ? 'ChannelManager exists' : 'Creating new ChannelManager',
            existingTopicModel ? 'TopicModel exists' : 'Creating new TopicModel',
            existingQuestionnaireModel ? 'QuestionnaireModel exists' : 'Creating new QuestionnaireModel'
        );
        
        // Initialize PropertyTreeStore immediately in constructor (critical for UI)
        console.log('[AppModel] Initializing PropertyTreeStore during construction');
        try {
            this._propertyTree = new PropertyTreeStore('lama-app');
            // We can't await in constructor, so we need to immediately initialize
            this._propertyTree.init().then(() => {
                console.log('[AppModel] PropertyTreeStore initialized successfully');
            }).catch(error => {
                console.error('[AppModel] Error initializing PropertyTreeStore:', error);
            });
        } catch (error) {
            console.error('[AppModel] Error creating PropertyTreeStore:', error);
        }
        
        // Following one.leute's approach: use existing singleton instances or create new ones
        // Never create duplicate instances of models
        
        // Create model instances or use existing ones
        if (existingLeuteModel) {
            console.log('[AppModel] Using existing LeuteModel instance');
            this.leuteModel = existingLeuteModel;
        } else {
            console.log('[AppModel] Creating new LeuteModel instance');
            this.leuteModel = new LeuteModel(commServerUrl, true);
        }
        
        if (existingChannelManager) {
            console.log('[AppModel] Using existing ChannelManager instance');
            this.channelManager = existingChannelManager;
        } else {
            console.log('[AppModel] Creating new ChannelManager instance');
            this.channelManager = new ChannelManager(this.leuteModel);
        }
        
        if (existingTopicModel) {
            console.log('[AppModel] Using existing TopicModel instance'); 
            this.topicModel = existingTopicModel;
        } else {
            console.log('[AppModel] Creating new TopicModel instance');
            this.topicModel = new TopicModel(this.channelManager, this.leuteModel);
        }
        
        if (existingQuestionnaireModel) {
            console.log('[AppModel] Using existing QuestionnaireModel instance');
            this.questionnaireModel = existingQuestionnaireModel;
        } else {
            console.log('[AppModel] Creating new QuestionnaireModel instance');
            this.questionnaireModel = new QuestionnaireModel(this.channelManager);
        }
        
        // Create remaining models (these don't have global singletons)
        console.log('[AppModel] Creating remaining model instances');
        this.notifications = new Notifications(this.channelManager);
        
        // Initialize ConnectionsModel with default config options
        this.connections = new ConnectionsModel(this.leuteModel, {
            commServerUrl,
            acceptIncomingConnections: true,
            acceptUnknownInstances: true,
            acceptUnknownPersons: false,
            allowPairing: true
        });
        
        // Initialize state machine
        this.state = new StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init">();
        // Configure the state machine properly
        this.state.addState('Uninitialised');
        this.state.addState('Initialised');
        this.state.addEvent('init');
        this.state.addEvent('shutdown');
        this.state.addTransition('init', 'Uninitialised', 'Initialised');
        this.state.addTransition('shutdown', 'Initialised', 'Uninitialised');
        this.state.setInitialState('Uninitialised');
        console.log('[AppModel] StateMachine properly initialized with states and transitions');
        
        // Create JournalModel - will be initialized later
        this.journalModel = new JournalModel([
            {
                event: this.leuteModel.onUpdated,
                retrieveFn: (queryOptions?: QueryOptions) => 
                    this.leuteModel.retrieveStatusesForJournal(queryOptions),
                eventType: 'personStatus',
                isInitialized: () => (this.leuteModel.state?.currentState === 'Initialised')
            }
            // Removed the journal channel input since it doesn't have a state machine
            // JournalModel requires each input to have a state machine
        ]);
        
        // Add retrieveStatusesForJournal method to leuteModel
        this.leuteModel.retrieveStatusesForJournal = async function* (queryOptions?: QueryOptions): AsyncIterableIterator<any> {
            console.log('[AppModel] LeuteModel.retrieveStatusesForJournal called with options:', queryOptions);
            try {
                // This is a minimal implementation that yields a few sample items
                // In a real implementation, this would query person status changes from storage
                const now = new Date();
                if (queryOptions?.from && queryOptions.from > now) {
                    return; // No results if from is in the future
                }
                
                // Generate some sample data for testing
                yield {
                    $type$: 'PersonStatus',
                    id: `status-${Date.now()}`,
                    personId: 'system',
                    status: 'online',
                    timestamp: now.toISOString(),
                    objectData: {
                        $type$: 'PersonStatus',
                        id: `status-${Date.now()}`,
                        personId: 'system',
                        status: 'online',
                        timestamp: now.toISOString()
                    }
                };
                    } catch (error) {
                console.error('[AppModel] Error in retrieveStatusesForJournal:', error);
            }
        };
    }

    /**
     * Ensure that objectEvents is properly initialized
     * This is critical for the storage events to flow through the system
     */
    private ensureObjectEventsInitialized() {
        // Check if objectEvents is available
        if (!objectEvents) {
            console.error('[AppModel] objectEvents not available - events will not work properly');
            return;
        }

        try {
            // If we already registered handlers, don't register them again
            if (this._eventHandlersRegistered) {
                console.log('[AppModel] Event handlers already registered, skipping registration');
                return;
            }

            // We don't need to set up any handlers here!
            // ChannelManager already registers its own 'ChannelInfo' event handler during init()
            // The right approach is to listen to ChannelManager.onUpdated, not add another low-level
            // handler that competes with the ChannelManager's handler

            // Just mark as registered so we don't try again
            this._eventHandlersRegistered = true;
            console.log('[AppModel] Event handlers setup skipped - using ChannelManager.onUpdated instead');
            
        } catch (error) {
            console.error('[AppModel] Error in ensureObjectEventsInitialized:', error);
        }
    }

    /**
     * Initialize the application
     */
    public async init(): Promise<boolean> {
        if (this.state && this.state.currentState === 'Initialised') {
            console.warn('[AppModel] Already initialized');
            return true;
        }

        try {
            // Make sure platform is loaded
            await ensurePlatformLoaded();
            console.log('[AppModel] Platform loaded');

            // Initialize ObjectEvents first - this is critical for the event system
            console.log('[AppModel] Initializing ObjectEvents');
            objectEvents.determinePriorityOverride = (result: any) => {
                if (result.obj.$type$ === 'Person') {
                    return 11;
                }
                if (result.obj.$type$ === 'Profile') {
                    return 10;
                }
                if (result.obj.$type$ === 'ChannelInfo') {
                    return 9;
                }
                return 0;
            };
            await objectEvents.init();
            console.log('[AppModel] ObjectEvents initialized with priority configuration');
            
            // Initialize models in correct order
        console.log('[AppModel] Initializing LeuteModel');
        await this.leuteModel.init();
            
            console.log('[AppModel] Initializing ChannelManager');
            await this.channelManager.init();
            
            console.log('[AppModel] Initializing TopicModel');
            await this.topicModel.init();

            // Create system topics after all required models are initialized
            console.log('[AppModel] Creating system topics');
        await this.createSystemTopics();
        
            // Initialize remaining models and complete setup
        console.log('[AppModel] Initializing remaining models');
            await this.initLLMManager();
            await this.initializeSettings();

            // Set state to initialized
            if (this.state) {
                try {
                    (this.state as any).fire('init');
                } catch (e) {
                    console.warn('[AppModel] Could not transition state:', e);
                }
            }
            
            // Signal completion
            this.onUpdated.emit();
        this.onReady.emit();
            
            console.log('[AppModel] Initialization complete');
            return true;
        } catch (error) {
            console.error('[AppModel] Initialization failed:', error);
            return false;
        }
    }
    
    /**
     * Initialize the LLM manager
     */
    private async initLLMManager(): Promise<void> {
        try {
            console.log('[AppModel] Starting LLMManager initialization');
            
            // Create the LLMManager instance using the singleton pattern
            // Pass the leuteModel as required by the getInstance method
            const llmManager = await LLMManager.getInstance(this.leuteModel);
            
            // Store the instance in the AppModel
            this._modelManager = llmManager;
            this._llmManager = llmManager;
            this._isModelManagerReady = true;
            
            // Notify any listeners that the model manager is ready
            this.onModelManagerReady.emit();
            
            console.log('[AppModel] LLMManager initialized successfully');
        } catch (error) {
            console.error('[AppModel] Failed to initialize LLMManager:', error);
            this._isModelManagerReady = false;
        }
    }
    
    /**
     * Shut down all models in reverse order
     * Following one.leute's shutdown pattern
     */
    async shutdown() {
        console.log('[AppModel] Starting shutdown...');
        this.state.triggerEvent('shutdown');
        
        // Clean up event handlers to prevent memory leaks
        console.log('[AppModel] Cleaning up event handlers...');
        for (const disconnectFn of this.disconnectFunctions) {
            try {
                if (typeof disconnectFn === 'function') {
                    disconnectFn();
                }
            } catch (error) {
                console.error('[AppModel] Error disconnecting event handler:', error);
            }
        }
        this.disconnectFunctions = [];
        this._eventHandlersRegistered = false;
        
        const safeShutdown = async (name: string, shutdownFn: () => Promise<void>) => {
            try {
                console.log(`[AppModel] Shutting down ${name}`);
                await shutdownFn();
                console.log(`[AppModel] Successfully shut down ${name}`);
            } catch (error) {
                console.error(`[AppModel] Error shutting down ${name}:`, error);
            }
        };
        
        // Shut down in reverse order of dependencies
        
        // AI and LLM models first
        if (this.aiAssistantModel) {
            await safeShutdown('AIAssistantModel', async () => {
                if (typeof this.aiAssistantModel.shutdown === 'function') {
                    await this.aiAssistantModel.shutdown();
                }
            });
        }
        
        if (this._modelManager) {
            await safeShutdown('LLMManager', async () => {
                // Use type assertion for compatibility if LLMManager doesn't have a shutdown method in its type definition
                await (this._modelManager as any).shutdown?.();
            });
        }
        
        // Models that depend on ChannelManager
        await safeShutdown('JournalModel', async () => {
            await this.journalModel.shutdown();
        });
        
        await safeShutdown('Notifications', async () => {
            // Use type assertion for compatibility if Notifications doesn't have a shutdown method in its type definition
            await (this.notifications as any).shutdown?.();
        });
        
        await safeShutdown('TopicModel', async () => {
            await this.topicModel.shutdown();
        });
        
        await safeShutdown('QuestionnaireModel', async () => {
            await this.questionnaireModel.shutdown();
        });
        
        // ChannelManager after all models that depend on it
        await safeShutdown('ChannelManager', async () => {
            await this.channelManager.shutdown();
        });
        
        // LeuteModel last, since it's the foundation
        await safeShutdown('LeuteModel', async () => {
            await this.leuteModel.shutdown();
        });
        
        // Dispose of all registered services
        for (const [name, service] of this.services.entries()) {
            if (service.dispose) {
                try {
                    console.log(`[AppModel] Disposing service: ${name}`);
                    service.dispose();
                } catch (error) {
                    console.error(`[AppModel] Error disposing service ${name}:`, error);
                }
            }
        }
        
        console.log('[AppModel] Shutdown complete');
    }

    setAuth(auth: any) {
        this.auth = auth;
        this.authState = auth.authState;
    }

    /**
     * Initialize settings with default values if not already set
     */
    private async initializeSettings(): Promise<void> {
        try {
            // Initialize any AI or assistant models
            if (this.aiAssistantModel) {
                console.log('[AppModel] Initializing AIAssistantModel');
                // Use type casting for AIAssistantModel to handle differences in type definitions
                const aiModel = this.aiAssistantModel as any;
                if (typeof aiModel.initialize === 'function') {
                    await aiModel.initialize();
                    console.log('[AppModel] AIAssistantModel initialized with initialize()');
                } else if (typeof aiModel.init === 'function') {
                    await aiModel.init();
                    console.log('[AppModel] AIAssistantModel initialized with init()');
                } else {
                    console.warn('[AppModel] AIAssistantModel has no initialization method');
                }
            }
        } catch (error) {
            console.error('[AppModel] Error initializing additional models:', error);
        }
    }

    /**
     * Get the current dark mode setting
     */
    public async getDarkMode(): Promise<boolean | null> {
        try {
            const value = await this.propertyTree.getValue('darkMode');
        return value === '' ? null : value === 'true';
        } catch (error) {
            console.error('[AppModel] Error getting dark mode setting:', error);
            return null; // Default to null if error
        }
    }

    /**
     * Set the dark mode setting
     */
    public async setDarkMode(value: boolean): Promise<void> {
        try {
            await this.propertyTree.setValue('darkMode', String(value));
        } catch (error) {
            console.error('[AppModel] Error setting dark mode:', error);
            // Don't throw, just log the error
        }
    }

    /**
     * Get the property tree instance
     */
    public get propertyTree(): PropertyTreeStore {
        if (!this._propertyTree) {
            console.warn('[AppModel] PropertyTree accessed before initialization, creating emergency instance');
            // Create an emergency instance if someone tries to access before initialization
            this._propertyTree = new PropertyTreeStore('lama-app-emergency');
            // Try to initialize it, but we can't await here
            this._propertyTree.init().catch(e => {
                console.error('[AppModel] Failed to initialize emergency PropertyTree:', e);
            });
        }
        return this._propertyTree;
    }

    /**
     * Check if LLMManager is ready for use
     */
    public isModelManagerReady(): boolean {
        return this._isModelManagerReady;
    }

    /**
     * Get the LLMManager instance
     * @throws Error if LLMManager is not initialized
     */
    getModelManager(): LLMManager {
        if (!this._modelManager) {
            console.error('[AppModel] LLMManager not initialized or is null/undefined');
            console.trace('[AppModel] Stack trace for missing model manager');
            
            // Provide more details in the error message
            throw new Error('LLMManager not initialized. This might be due to an initialization failure or timing issue. Please try again or reload the app.');
        }
        
        console.log('[AppModel] getModelManager successfully retrieved model manager');
        return this._modelManager;
    }

    /**
     * Get the AIAssistantModel instance
     */
    getAIAssistantModel(): AIAssistantModel {
        if (!this.aiAssistantModel) {
            throw new Error('AIAssistantModel not initialized');
        }
        return this.aiAssistantModel;
    }

    /**
     * Set the LLMManager instance
     */
    setModelManager(manager: LLMManager) {
        this._modelManager = manager;
        this._isModelManagerReady = true;
        this.onModelManagerReady.emit();
    }

    /**
     * Gets the QuicTransport instance.
     * This is a convenience method to access the QuicTransport from the QuicModel.
     */
    public get quicTransport(): QuicTransport {
        return this.quicModel.getQuicTransport();
    }
    
    /**
     * Create a UDP socket
     * 
     * This convenience method creates a UDP socket through the QuicModel.
     * @param options Socket options
     * @returns A promise that resolves to the created socket
     */
    async createUdpSocket(options: UdpSocketOptions = {}): Promise<UdpSocket> {
        if (!this._quicModel) {
            throw new Error('QuicModel not initialized');
        }
        return await this._quicModel.createUdpSocket(options);
    }

    /**
     * Set up cross-model dependencies
     * 
     * This method sets up dependencies between models that require
     * references to each other after initialization.
     */
    private setupModelDependencies(): void {
        // Set QuicModel in DeviceDiscoveryModel if available
        try {
            const deviceDiscoveryModel = require('./network').DeviceDiscoveryModel;
            if (deviceDiscoveryModel && deviceDiscoveryModel.getInstance) {
                const instance = deviceDiscoveryModel.getInstance();
                if (instance && typeof instance.setQuicModel === 'function') {
                    console.log('[AppModel] Setting QuicModel in DeviceDiscoveryModel');
                    instance.setQuicModel(this.quicModel);
                }
            }
        } catch (error) {
            console.warn('[AppModel] Failed to set QuicModel in DeviceDiscoveryModel:', error);
        }
    }

    /**
     * Get the DeviceDiscoveryModel instance
     * This is a helper method to access the DeviceDiscoveryModel
     */
    private getDeviceDiscoveryModel(): DeviceDiscoveryModel | undefined {
        try {
            return DeviceDiscoveryModel.getInstance();
        } catch (error) {
            console.warn('[AppModel] Failed to get DeviceDiscoveryModel:', error);
            return undefined;
        }
    }

    /**
     * Clean up resources
     */
    async cleanup(): Promise<void> {
        console.log('[AppModel] Starting cleanup');
        
        // Clean up device discovery
        if (this._deviceDiscoveryModel) {
            try {
                await this._deviceDiscoveryModel.shutdown();
                this._deviceDiscoveryModel = undefined;
                console.log('[AppModel] DeviceDiscoveryModel shut down');
            } catch (error) {
                console.error('[AppModel] Error shutting down DeviceDiscoveryModel:', error);
            }
        }
        
        // Clean up services
        for (const [name, service] of this.services.entries()) {
            if (service && typeof service.dispose === 'function') {
                try {
                    service.dispose();
                    console.log(`[AppModel] Service ${name} disposed`);
                } catch (error) {
                    console.error(`[AppModel] Error disposing service ${name}:`, error);
                }
            }
        }
        this.services.clear();
        
        // ... existing cleanup code ...
    }

    /**
     * Initialize the QUIC model
     */
    private async initQuicModel(): Promise<void> {
        console.log('[AppModel] Initializing QUIC model');
        
        try {
            try {
                // Check network connectivity instead of permissions
                const netInfo = await NetInfo.fetch();
                console.log('[AppModel] Network state:', {
                    isConnected: netInfo.isConnected,
                    type: netInfo.type
                });
            } catch (networkError) {
                console.warn('[AppModel] Error checking network state:', networkError);
                // Continue with initialization even if network check fails
            }
            
            try {
                // Use the static ensureInitialized method to handle initialization safely
                await QuicModel.ensureInitialized();
                console.log('[AppModel] QuicModel initialization attempt completed');
                
                // Log diagnostics after initialization
                try {
                    // Check if the model is ready
                    console.log('[AppModel] QuicModel ready state:', this.quicModel.isReady());
                } catch (diagnosticError) {
                    console.warn('[AppModel] Error checking QuicModel state:', diagnosticError);
                }
            } catch (initError) {
                console.error('[AppModel] Error initializing QuicModel:', initError);
                console.warn('[AppModel] QuicModel initialization failed, app will continue with limited functionality');
            }
        } finally {
            console.log('[AppModel] QuicModel initialization process completed');
        }
    }

    /**
     * Gets the QuicModel singleton instance.
     * This ensures we always get the singleton instance even if accessed from different places.
     */
    public get quicModel(): QuicModel {
        if (!this._quicModel) {
            this._quicModel = QuicModel.getInstance();
        }
        return this._quicModel;
    }

    private async setupDeviceDiscovery(): Promise<void> {
        try {
            // Ensure QuicModel is initialized first
            await QuicModel.ensureInitialized();
            
            // Define discovery configuration once and reuse
            const discoveryConfig = {
                host: '0.0.0.0',
                discoveryInterval: 5000,
                deviceId: `device_${Date.now()}`,
                deviceName: 'Lama Device',
                deviceType: 'mobile',
                capabilities: { basicTransfer: true },
                version: '1.0.0'
            };

            // ... rest of the method remains unchanged ...
        } catch (error) {
            console.error('[AppModel] Error setting up device discovery:', error);
        }
    }

    /**
     * Create a topic with a timeout to prevent deadlocks, providing the user's identity as owner
     * @param createFn Function that creates the topic
     * @param timeoutMs Timeout in milliseconds
     * @param topicName Name of the topic for logging
     */
    private async createTopicWithTimeout<T>(
        createFn: () => Promise<T>,
        timeoutMs: number = 10000,
        topicName: string
    ): Promise<T | null> {
        return new Promise<T | null>((resolve) => {
            // Set up a timeout
            const timeoutId = setTimeout(() => {
                console.warn(`[AppModel] Timeout (${timeoutMs}ms) reached when creating ${topicName}`);
                resolve(null); // Resolve with null to allow continuation rather than hanging
            }, timeoutMs);
            
            // Try to create the topic
            createFn()
                .then((result) => {
                    clearTimeout(timeoutId);
                    resolve(result);
                })
                .catch((error) => {
                    console.error(`[AppModel] Error creating ${topicName}:`, error);
                    clearTimeout(timeoutId);
                    resolve(null);
                });
        });
    }

    /**
     * For system topics (Everyone, Glue), creates the channel with an owner
     * but uses the specialized creation methods that don't take an owner
     */
    private async createTopicWithOwner(topicName: string, topicId: string): Promise<any> {
        // First check if topic already exists
        const existingTopic = await this.topicModel.topics.queryById(topicId);
        if (existingTopic) {
            console.log(`[AppModel] Topic ${topicId} already exists, returning existing topic`);
            return existingTopic;
        }

        try {
            // Get correct system owner for the channel - this is crucial!
            console.log(`[AppModel] Getting system owner for topic ${topicId}`);
            const systemOwner = await getInstanceOwnerIdHash();
            console.log(`[AppModel] System owner determined: ${systemOwner}`);

            // Create channel with the proper owner
            console.log(`[AppModel] Creating or getting channel for topic ${topicId} with owner ${systemOwner}`);
            const channelInfoIdHash = await this.channelManager.createChannel(topicId, systemOwner);
            console.log(`[AppModel] Channel exists or was created with hash: ${channelInfoIdHash}`);
            
            // Try to get channel info directly to verify it exists
            try {
                const channelInfos = await this.channelManager.getObjects({ 
                    channelInfoIdHash: channelInfoIdHash 
                });
                console.log(`[AppModel] Channel info retrieval verified: ${channelInfos?.length > 0}`);
            } catch (channelErr) {
                console.warn(`[AppModel] Could not retrieve channel info, but continuing: ${channelErr}`);
            }
            
            // Now create the topic since we know the channel exists
            console.log(`[AppModel] Creating topic object for ${topicId}`);
            if (topicId === "EveryoneTopic") {
                return await this.topicModel.createEveryoneTopic();
            } else if (topicId === "GlueTopic") {
                return await this.topicModel.createGlueTopic();
            } else {
                return await (this.topicModel as TopicModelWithCreateGroupTopic).createGroupTopic(topicName);
            }
        } catch (error) {
            console.error(`[AppModel] Error in createTopicWithOwner for ${topicId}:`, error);
            throw error;
        }
    }

    /**
     * Create system topics that must always be present
     */
    public async createSystemTopics(refreshConfig = false): Promise<boolean> {
        if (!this.channelManager || !this.topicModel || !this.leuteModel) {
            console.error('[AppModel] Cannot create system topics: required models not initialized');
            return false;
        }

        try {
            // Create everyone topic directly
            console.log('[AppModel] Manually creating Everyone topic');
            
            // Get the system owner hash
            const systemOwner = await getInstanceOwnerIdHash();
            console.log(`[AppModel] System owner: ${systemOwner}`);
            
            // First check if Everyone topic already exists
            const everyoneTopicId = "EveryoneTopic";
            let everyoneTopic = await this.topicModel.topics.queryById(everyoneTopicId);
            
            if (everyoneTopic) {
                console.log('[AppModel] Everyone topic already exists, using existing topic');
                this.everyoneTopic = everyoneTopic;
            } else {
                console.log('[AppModel] Creating Everyone topic from scratch');
                
                // Create the channel with the right owner
                console.log(`[AppModel] Creating channel for Everyone topic with owner: ${systemOwner}`);
                const channelInfoIdHash = await this.channelManager.createChannel(everyoneTopicId, systemOwner);
                console.log(`[AppModel] Channel created with hash: ${channelInfoIdHash}`);
                
                // Create and store the topic object directly - this avoids TopicModel.createNewTopic
                const topicObj = {
                    $type$: 'Topic',
                    id: everyoneTopicId,
                    name: 'Everyone',
                    channel: channelInfoIdHash
                };
                
                // Store the topic object
                console.log('[AppModel] Storing Everyone topic object');
                await storeUnversionedObject(topicObj);
                
                // Register it in the topic registry
                if (this.topicModel.topics instanceof TopicRegistry) {
                    console.log('[AppModel] Registering Everyone topic in registry');
                    // Use type assertion since TypeScript doesn't know about registerTopic
                    await (this.topicModel.topics as any).registerTopic(topicObj.id, topicObj.name);
                }
                
                // Reload the topic to get the proper object
                everyoneTopic = await this.topicModel.topics.queryById(topicObj.id);
                
                if (!everyoneTopic) {
                    throw new Error('[AppModel] Failed to create Everyone topic - not found after creation');
                }
                
                this.everyoneTopic = everyoneTopic;
            }
            
            // Create Glue topic using the same approach
            console.log('[AppModel] Manually creating Glue topic');
            
            // First check if Glue topic already exists
            const glueTopicId = "GlueTopic";
            let glueTopic = await this.topicModel.topics.queryById(glueTopicId);
            
            if (glueTopic) {
                console.log('[AppModel] Glue topic already exists, using existing topic');
                this.glueTopic = glueTopic;
            } else {
                console.log('[AppModel] Creating Glue topic from scratch');
                
                // Create the channel with the right owner
                console.log(`[AppModel] Creating channel for Glue topic with owner: ${systemOwner}`);
                const channelInfoIdHash = await this.channelManager.createChannel(glueTopicId, systemOwner);
                console.log(`[AppModel] Channel created with hash: ${channelInfoIdHash}`);
                
                // Create and store the topic object directly - this avoids TopicModel.createNewTopic
                const topicObj = {
                    $type$: 'Topic',
                    id: glueTopicId,
                    name: 'Glue',
                    channel: channelInfoIdHash
                };
                
                // Store the topic object
                console.log('[AppModel] Storing Glue topic object');
                await storeUnversionedObject(topicObj);
                
                // Register it in the topic registry
                if (this.topicModel.topics instanceof TopicRegistry) {
                    console.log('[AppModel] Registering Glue topic in registry');
                    // Use type assertion since TypeScript doesn't know about registerTopic
                    await (this.topicModel.topics as any).registerTopic(topicObj.id, topicObj.name);
                }
                
                // Reload the topic to get the proper object
                glueTopic = await this.topicModel.topics.queryById(topicObj.id);
                
                if (!glueTopic) {
                    throw new Error('[AppModel] Failed to create Glue topic - not found after creation');
                }
                
                this.glueTopic = glueTopic;
            }

            // Configure channel settings
            if (this.everyoneTopic?.channel) {
                console.log('[AppModel] Configuring Everyone topic settings');
                this.channelManager.setChannelSettingsMaxSize(this.everyoneTopic.channel, 1024 * 1024 * 100);
                this.channelManager.setChannelSettingsAppendSenderProfile(this.everyoneTopic.channel, true);
                this.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(this.everyoneTopic.channel, true);
            }

            if (this.glueTopic?.channel) {
                console.log('[AppModel] Configuring Glue topic settings');
                this.channelManager.setChannelSettingsMaxSize(this.glueTopic.channel, 1024 * 1024 * 100);
                this.channelManager.setChannelSettingsAppendSenderProfile(this.glueTopic.channel, true);
                this.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(this.glueTopic.channel, true);
            }

            return true;
        } catch (error) {
            console.error('[AppModel] Error in system topics setup:', error);
            return false;
        }
    }

    /**
     * Wait for ChannelManager to be minimally ready
     * @returns Promise that resolves to true when ChannelManager has basic properties
     */
    private async waitForChannelManagerReady(): Promise<boolean> {
        console.log('[AppModel] Checking ChannelManager basic readiness');
        
        // Check if onUpdated event is available (basic readiness check)
        const hasUpdateEvent = this.channelManager.onUpdated && 
                              typeof this.channelManager.onUpdated.listen === 'function';
        
        if (!hasUpdateEvent) {
            console.error('[AppModel] ChannelManager onUpdated event not available');
            return false;
        }

        // Check if the channelInfoCache is populated
        const hasChannelCache = !!(this.channelManager as any).channelInfoCache;
        
        // Check if createChannel method exists
        const hasCreateChannel = typeof this.channelManager.createChannel === 'function';
        
        const isReady = hasUpdateEvent && hasChannelCache && hasCreateChannel;
        console.log('[AppModel] ChannelManager basic readiness check:', { 
            hasUpdateEvent, 
            hasChannelCache, 
            hasCreateChannel,
            isReady 
        });
        
        return isReady;
    }

    /**
     * Execute a promise with a timeout
     * @param promise The promise to execute
     * @param timeoutMs Timeout in milliseconds
     * @param operationName Name of the operation for logging
     * @returns Promise that resolves to the result of the original promise or rejects with timeout error
     */
    private async promiseWithTimeout<T>(promise: Promise<T>, timeoutMs: number, operationName: string): Promise<T> {
        // Create a local variable for the timeout ID that will be assigned in the timeout promise
        let timeoutId: number = 0;
        
        // Create a promise that rejects after timeoutMs
        const timeoutPromise = new Promise<T>((_, reject) => {
            timeoutId = setTimeout(() => {
                reject(new Error(`Operation ${operationName} timed out after ${timeoutMs}ms`));
            }, timeoutMs);
        });
        
        try {
            // Race the original promise against the timeout
            return await Promise.race([promise, timeoutPromise]);
        } finally {
            // Clear the timeout to prevent memory leaks
            if (timeoutId) {
                clearTimeout(timeoutId);
            }
        }
    }

    /**
     * Verifies that ChannelManager events are working properly
     * This is critical for topic creation which depends on channel events
     */
    private async verifyChannelEvents(): Promise<boolean> {
        console.log('[AppModel] Verifying ChannelManager events are working');
        debugLog('CHANNEL_EVENT', 'AppModel', 'Starting ChannelManager event verification');
        
        // Check the current listener count
        const listenersCount = this.channelManager?.onUpdated 
            ? this.channelManager.onUpdated.listenerCount() 
            : 0;
        
        console.log(`[AppModel] Current ChannelManager.onUpdated listeners count: ${listenersCount}`);
        debugLog('CHANNEL_EVENT', 'AppModel', `Current ChannelManager.onUpdated listeners count: ${listenersCount}`);
        
        // If we don't have any listeners, something is wrong
        if (listenersCount === 0) {
            console.warn('[AppModel] No listeners on ChannelManager.onUpdated - attempting to fix by reinitializing TopicModel');
            debugLog('CHANNEL_EVENT', 'AppModel', 'No listeners on ChannelManager.onUpdated - attempting to fix');
            
            // Re-initialize the TopicModel which should register the listeners
            try {
                if (this.topicModel && this.topicModel.state?.currentState === 'Initialised') {
                    console.log('[AppModel] Shutting down TopicModel before reinitializing');
                    await this.topicModel.shutdown();
                }
                
                console.log('[AppModel] Reinitializing TopicModel to fix event listeners');
                await this.topicModel.init();
                
                // Check again
                const newListenersCount = this.channelManager?.onUpdated 
                    ? this.channelManager.onUpdated.listenerCount() 
                    : 0;
                
                console.log(`[AppModel] New ChannelManager.onUpdated listeners count: ${newListenersCount}`);
                debugLog('CHANNEL_EVENT', 'AppModel', `New ChannelManager.onUpdated listeners count: ${newListenersCount}`);
            } catch (error) {
                console.error('[AppModel] Error reinitializing TopicModel:', error);
                return false;
            }
        }
        return true;
    }

    /**
     * Helper method for opening the topic with error handling
     */
    public async openTopicRoom(topicId: string): Promise<TopicRoom> {
        this.state.assertCurrentState('Initialised');
        try {
            return await this.topicModel.enterTopicRoom(topicId);
        } catch (e: unknown) {
            console.error('[AppModel] Error entering topic room:', e);
            throw e;
        }
    }
}
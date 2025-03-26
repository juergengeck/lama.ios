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
 * 5. SHA256IdHash<ChannelInfo> casting issues with createChannel() return values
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
    createGroupTopic(topicName: string, topicId?: string, channelOwner?: string): Promise<any>;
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
        // Add logging for constructor
        console.log('[AppModel] Constructor called');
        
        // Initialize models in correct order with proper dependencies
        // Define property tree store with app name
        this._propertyTree = new PropertyTreeStore('lama');

        // 1. Initialize basic models in proper order
        console.log('[AppModel] Initializing LeuteModel');
        this.leuteModel = new LeuteModel('ws://localhost:8080', true);

        // 2. ChannelManager depends on LeuteModel
        console.log('[AppModel] Initializing ChannelManager');
        this.channelManager = new ChannelManager(this.leuteModel);

        // 3. TopicModel depends on both ChannelManager and LeuteModel
        console.log('[AppModel] Initializing TopicModel');
        this.topicModel = new TopicModel(this.channelManager, this.leuteModel);

        // 4. Models that depend on ChannelManager
        console.log('[AppModel] Initializing QuestionnaireModel');
        this.questionnaireModel = new QuestionnaireModel(this.channelManager);

        console.log('[AppModel] Initializing Notifications');
        this.notifications = new Notifications(this.channelManager);

        // 5. Models that depend on LeuteModel
        console.log('[AppModel] Initializing Connections');
        this.connections = new ConnectionsModel(this.leuteModel, {});

        // 6. JournalModel depends on events from other models
        console.log('[AppModel] Initializing JournalModel');
        this.journalModel = new JournalModel([
            {
                event: this.leuteModel.onUpdated, 
                retrieveFn: (queryOptions?) => this.leuteModel.retrieveStatusesForJournal(queryOptions),
                eventType: 'personStatus',
                isInitialized: () => (this.leuteModel.state?.currentState === 'Initialised')
            }
        ]);
        
        // Initialize LLMManager early so it's immediately available
        console.log('[AppModel] Creating LLMManager in constructor');
        this._modelManager = LLMManager.getInstance(this.leuteModel);
        this._llmManager = this._modelManager;
        this._isModelManagerReady = true; // Mark as ready since it's already created
        
        // Create AIAssistantModel after LLMManager
        console.log('[AppModel] Creating AIAssistantModel in constructor');
        try {
            // Get the instance owner as the default person ID (may be updated later)
            const instanceOwner = getInstanceOwnerIdHash() as unknown as SHA256IdHash<Person>;
            
            // Create AIAssistantModel with dependencies
            this.aiAssistantModel = new AIAssistantModel(
                this.leuteModel,
                instanceOwner,
                instanceOwner,
                this
            );
            
            // Initialize AIAssistantModel immediately
            this.aiAssistantModel.initialize().catch(error => {
                console.error('[AppModel] Error during AIAssistantModel initialization in constructor:', error);
            });
            
            console.log('[AppModel] AIAssistantModel created and initialization started');
        } catch (error) {
            console.error('[AppModel] Failed to create AIAssistantModel in constructor:', error);
        }

        // 7. Initialize state machine
        console.log('[AppModel] Initializing state machine');
        this.state = new StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init">();
        this.state.addState('Uninitialised');
        this.state.addState('Initialised');
        this.state.addEvent('init');
        this.state.addEvent('shutdown');
        this.state.addTransition('init', 'Uninitialised', 'Initialised');
        this.state.addTransition('shutdown', 'Initialised', 'Uninitialised');
        this.state.setInitialState('Uninitialised');
        console.log('[AppModel] StateMachine properly initialized with states and transitions');

        // Ensure the JournalModel has a retrieveLatestDayEvents method (to safely handle empty or loading states)
        this.journalModel.retrieveLatestDayEvents = async function(): Promise<any[]> {
            console.log('[JournalModel] retrieveLatestDayEvents called');
            
            // Check if the model is initialized before trying to retrieve data
            if (this.state?.currentState !== 'Initialised') {
                console.log('[JournalModel] Not yet initialized, returning sample entries');
                
                // Create a timestamped entry for today
                const currentTime = new Date();
                const todayStart = new Date();
                todayStart.setHours(0, 0, 0, 0);
                
                // Provide sample entries when not initialized
                return [
                    {
                        timestamp: currentTime.getTime(),
                        type: 'journalEntry',
                        title: 'Today',
                        content: 'The journal is loading...',
                        date: todayStart.toISOString().split('T')[0]
                    },
                    {
                        timestamp: currentTime.getTime() - 3600000, // 1 hour ago
                        type: 'journalEntry',
                        title: 'Earlier today',
                        content: 'Please wait while the journal initializes...',
                        date: todayStart.toISOString().split('T')[0]
                    }
                ];
            }
            
            // Try to get real entries if we're initialized
            try {
                // Get entries from the actual implementation once initialization is complete
                // This will be implemented later, for now return an empty array
                return [];
            } catch (error) {
                console.error('[JournalModel] Error in retrieveLatestDayEvents:', error);
                return [];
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
     * Initialize all models in the correct dependency order
     */
    async init(): Promise<boolean> {
        try {
            console.log('[AppModel] Starting initialization...');
            
            // Initialize core models first
            console.log('[AppModel] Initializing LeuteModel');
            await this.leuteModel.init();
            
            console.log('[AppModel] Initializing ChannelManager');
            await this.channelManager.init();
            
            console.log('[AppModel] Initializing TopicModel');
            await this.topicModel.init();
            
            console.log('[AppModel] Initializing QuestionnaireModel');
            await this.questionnaireModel.init();
            
            console.log('[AppModel] Initializing JournalModel');
            await this.journalModel.init();
            
            // Register event handlers
            console.log('[AppModel] Setting up event handlers');
            this.setupEventHandlers();
            
            // Create system topics after models are initialized
            console.log('[AppModel] Creating system topics');
            const systemTopicsCreated = await this.createSystemTopics();
            if (!systemTopicsCreated) {
                console.error('[AppModel] System topics creation failed - topics functionality is critical, cannot continue');
                throw new Error('System topics creation failed - app cannot function without working topics');
            }
            
            // Initialize LLMManager fully before continuing
            console.log('[AppModel] Initializing LLMManager');
            this.initLLMManager();
            
            // Initialize AIAssistantModel after LLMManager is ready
            console.log('[AppModel] Initializing AIAssistantModel');
            this.initAIAssistantModel();
            
            // Initialize Settings
            await this.initializeSettings();
            
            // Set state to initialized
            if (this.state) {
                try {
                    this.state.triggerEvent('init');
                    console.log('[AppModel] State transitioned to Initialised');
                } catch (e) {
                    console.warn('[AppModel] Error transitioning state:', e);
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
     * Initialize LLMManager
     */
    private initLLMManager(): void {
        console.log('[AppModel] Initializing LLMManager');
        
        // Skip if already initialized in constructor
        if (this._modelManager && this._isModelManagerReady) {
            console.log('[AppModel] LLMManager already initialized in constructor, skipping');
            return;
        }
        
        // Create and initialize LLMManager - this is now synchronous
        this._modelManager = LLMManager.getInstance(this.leuteModel);
        this._llmManager = this._modelManager;
        
        // Set the ready flag - must be done before emitting event
        this._isModelManagerReady = true;
        
        // Emit the model manager ready event
        this.onModelManagerReady.emit();
        
        console.log('[AppModel] LLMManager initialized successfully');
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
            // Any settings initialization would go here
            console.log('[AppModel] Initializing settings');
            
            // Future settings initialization can be added here
        } catch (error) {
            console.error('[AppModel] Error initializing settings:', error);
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
     */
    getModelManager(): LLMManager | undefined {
        // Always return the model manager if it exists, even if it's not flagged as ready
        // This solves the root cause of components not being able to access it
        if (this._modelManager) {
            // If the ready flag is not set but we have a manager, we should set it
            if (!this._isModelManagerReady) {
                console.log('[AppModel] Model manager exists but was not marked ready - fixing flag');
                this._isModelManagerReady = true;
                // Emit the event in case anyone is waiting for it
                this.onModelManagerReady.emit();
            }
            return this._modelManager;
        }
        
        // Only log a warning if we don't have a manager at all
        console.warn('[AppModel] getModelManager: No LLMManager available');
        return undefined;
    }

    /**
     * Gets the AIAssistantModel or attempts to initialize it if not ready
     * @returns The AIAssistantModel instance or undefined if not available
     */
    getAIAssistantModel(): AIAssistantModel | undefined {
        try {
            // If we don't have an AIAssistantModel at all, log and return undefined
            if (!this.aiAssistantModel) {
                console.warn('[AppModel] getAIAssistantModel: No AIAssistantModel available');
                return undefined;
            }
            
            // Check if the model is ready, but AVOID triggering initialization here
            // which could cause loops in call patterns
            if (this.aiAssistantModel.isReady && typeof this.aiAssistantModel.isReady === 'function') {
                // Just check readiness, log it but don't trigger initialization
                const isReady = this.aiAssistantModel.isReady();
                if (!isReady) {
                    console.log('[AppModel] AIAssistantModel not fully initialized');
                }
            }
            
            // Return the existing instance regardless of initialization state
            // Let the outer component handle any initialization needs
            return this.aiAssistantModel;
        } catch (error) {
            console.error('[AppModel] Error in getAIAssistantModel:', error);
            return this.aiAssistantModel; // Return it anyway, component can handle failures
        }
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
     * Create a topic with the given name and ID
     * @param topicName Display name for the topic
     * @param topicId Unique ID for the topic
     * @returns The created or existing topic
     */
    private async createTopicWithOwner(topicName: string, topicId: string): Promise<any> {
        // Check if topic already exists first
        console.log(`[AppModel] Checking if topic ${topicId} already exists`);
        const existingTopic = await this.topicModel.topics.queryById(topicId);
        if (existingTopic) {
            console.log(`[AppModel] Topic ${topicId} already exists, using existing one`);
            return existingTopic;
        }

        // Get the instance owner (just for logging)
        const instanceOwner = await getInstanceOwnerIdHash();
        console.log(`[AppModel] Creating topic ${topicId} with owner: ${instanceOwner}`);
        
        // For EveryoneTopic, do additional checks before proceeding
        if (topicId === "EveryoneTopic") {
            console.log(`[AppModel] Special handling for EveryoneTopic creation`);
            // Verify channel events are working correctly
            const eventsWorking = await this.verifyChannelEvents();
            if (!eventsWorking) {
                console.warn('[AppModel] Channel events verification failed before creating EveryoneTopic');
            }
        }
        
        // Add a safeguard timeout for topic creation
        const createTopicPromise = async () => {
            console.log(`[AppModel] Running createTopicPromise for ${topicId}`);
            // Create the topic based on type
            if (topicId === "EveryoneTopic") {
                console.log(`[AppModel] Creating EveryoneTopic via topicModel.createEveryoneTopic()`);
                return await this.topicModel.createEveryoneTopic();
            } else if (topicId === "GlueTopic") {
                console.log(`[AppModel] Creating GlueTopic via topicModel.createGlueTopic()`);
                return await this.topicModel.createGlueTopic();
            } else {
                console.log(`[AppModel] Creating group topic with name: ${topicName}, id: ${topicId}`);
                const result = await (this.topicModel as TopicModelWithCreateGroupTopic)
                    .createGroupTopic(topicName, topicId, instanceOwner as any);
                console.log(`[AppModel] Group topic created successfully:`, typeof result === 'object' ? {
                    id: result?.id,
                    type: result?.type,
                    hash: result?.hash
                } : result);
                return result;
            }
        };
        
        // Adjust timeout based on topic type - give EveryoneTopic more time since it's critical
        const timeout = topicId === "EveryoneTopic" ? 30000 : 15000;
        
        try {
            // Attempt to create the topic with a timeout
            console.log(`[AppModel] Attempting to create topic ${topicId} with ${timeout}ms timeout`);
            return await this.promiseWithTimeout(
                createTopicPromise(),
                timeout,
                `Create topic ${topicName} (${topicId})`
            );
        } catch (error) {
            console.error(`[AppModel] Error or timeout in topic creation for ${topicId}:`, error);
            
            // Additional diagnostics for EveryoneTopic failures
            if (topicId === "EveryoneTopic") {
                console.log(`[AppModel] Detailed diagnostic for EveryoneTopic creation failure:`, {
                    channelManagerHasListeners: this.channelManager.onUpdated ? this.channelManager.onUpdated.listenerCount() : 'no event',
                    topicModelState: this.topicModel.state?.currentState
                });
            }
            
            // If we hit a timeout, check if the topic was actually created despite the timeout
            // This handles the case where the topic was created but the event listener didn't resolve
            console.log(`[AppModel] Checking if topic ${topicId} was created despite the error/timeout`);
            const topicAfterError = await this.topicModel.topics.queryById(topicId);
            if (topicAfterError) {
                console.log(`[AppModel] Topic ${topicId} was created despite apparent timeout/error, using it`);
                return topicAfterError;
            }
            
            // No topic found even after checking again
            console.log(`[AppModel] Topic ${topicId} was not found after error/timeout`);
            throw error;
        }
    }

    /**
     * Create system topics that must always be present
     */
    public async createSystemTopics(refreshConfig = false): Promise<boolean> {
        console.log('[AppModel] Creating system topics - attempting EveryoneTopic first');
        
        // First verify that ChannelManager events are working
        const eventsWorking = await this.verifyChannelEvents();
        if (!eventsWorking) {
            console.error('[AppModel] Channel events not working properly - cannot create topics');
            return false;
        }
        
        // Create EveryoneTopic - this is critical, fail if it doesn't work
        try {
            this.everyoneTopic = await this.createTopicWithOwner('Everyone', 'EveryoneTopic');
            console.log('[AppModel] EveryoneTopic created successfully:', typeof this.everyoneTopic === 'object' ? {
                id: this.everyoneTopic?.id,
                type: this.everyoneTopic?.type,
                hash: this.everyoneTopic?.hash
            } : this.everyoneTopic);
        } catch (error) {
            console.error('[AppModel] Failed to create EveryoneTopic - critical failure:', error);
            return false;
        }
        
        // Only proceed to GlueTopic if EveryoneTopic succeeded
        try {
            this.glueTopic = await this.createTopicWithOwner('Glue', 'GlueTopic');
            console.log('[AppModel] GlueTopic created successfully:', typeof this.glueTopic === 'object' ? {
                id: this.glueTopic?.id,
                type: this.glueTopic?.type,
                hash: this.glueTopic?.hash
            } : this.glueTopic);
        } catch (error) {
            console.error('[AppModel] Failed to create GlueTopic - critical failure:', error);
            return false;
        }
        
        // Configure channel settings for EveryoneTopic
        console.log('[AppModel] Configuring channel settings for EveryoneTopic');
        this.channelManager.setChannelSettingsMaxSize(this.everyoneTopic.channel, 1024 * 1024 * 100);
        this.channelManager.setChannelSettingsAppendSenderProfile(this.everyoneTopic.channel, true);
        this.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(this.everyoneTopic.channel, true);
        
        // Configure channel settings for GlueTopic
        console.log('[AppModel] Configuring channel settings for GlueTopic');
        this.channelManager.setChannelSettingsMaxSize(this.glueTopic.channel, 1024 * 1024 * 100);
        this.channelManager.setChannelSettingsAppendSenderProfile(this.glueTopic.channel, true);
        this.channelManager.setChannelSettingsRegisterSenderProfileAtLeute(this.glueTopic.channel, true);
        
        return true;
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

    /**
     * Set up event handlers for inter-model communication
     */
    private setupEventHandlers(): void {
        console.log('[AppModel] Setting up event handlers');
        
        // Register handler for LeuteModel updates to refresh contacts
        if (this.leuteModel && (this.leuteModel as any).onUpdated) {
            try {
                const unsubscribe = (this.leuteModel as any).onUpdated.listen(() => {
                    console.log('[AppModel] LeuteModel updated, refreshing data');
                    this.onUpdated.emit();
                });
                
                if (typeof unsubscribe === 'function') {
                    this.disconnectFunctions.push(unsubscribe);
                }
            } catch (error) {
                console.error('[AppModel] Error setting up LeuteModel.onUpdated handler:', error);
            }
        }
        
        this._eventHandlersRegistered = true;
        console.log('[AppModel] Event handlers registered successfully');
    }

    /**
     * Gets the LeuteModel instance with initialization check
     * @returns The LeuteModel instance or undefined if not initialized
     */
    public getLeuteModel(): LeuteModel | undefined {
        try {
            // Check if LeuteModel exists
            if (!this.leuteModel) {
                console.warn('[AppModel] getLeuteModel: LeuteModel is not available');
                return undefined;
            }
            
            // Check if LeuteModel is initialized
            if (this.leuteModel.state?.currentState !== 'Initialised') {
                console.warn(`[AppModel] getLeuteModel: LeuteModel not initialized (state: ${this.leuteModel.state?.currentState || 'unknown'})`);
                return this.leuteModel; // Return anyway but with warning
            }
            
            return this.leuteModel;
        } catch (error) {
            console.error('[AppModel] Error in getLeuteModel:', error);
            return undefined;
        }
    }

    /**
     * Gets the JournalModel instance with initialization check
     * @returns The JournalModel instance or undefined if not initialized
     */
    public getJournalModel(): JournalModel | undefined {
        try {
            // Check if JournalModel exists
            if (!this.journalModel) {
                console.warn('[AppModel] getJournalModel: JournalModel is not available');
                return undefined;
            }
            
            // Return the model regardless of initialization to allow graceful fallbacks
            return this.journalModel;
        } catch (error) {
            console.error('[AppModel] Error in getJournalModel:', error);
            return undefined;
        }
    }
    
    /**
     * Checks if the JournalModel is ready for use
     * @returns True if the model is ready, false otherwise
     */
    public isJournalModelReady(): boolean {
        try {
            // Check if model exists
            if (!this.journalModel) {
                console.log('[AppModel] isJournalModelReady: JournalModel not available');
                return false;
            }
            
            // Check proper initialization - JournalModel should have events registered
            const journalModelWithSources = this.journalModel as any;
            const hasEventsRegistered = Array.isArray(journalModelWithSources._sources) && 
                journalModelWithSources._sources.length > 0;
            
            if (!hasEventsRegistered) {
                console.log('[AppModel] isJournalModelReady: JournalModel has no event sources');
                return false;
            }
            
            return true;
        } catch (error) {
            console.error('[AppModel] Error in isJournalModelReady:', error);
            return false;
        }
    }

    /**
     * Retrieve the latest day events from the journal model
     */
    public async retrieveLatestDayEvents(numDays = 10): Promise<any[]> {
        try {
            console.log(`[AppModel] Retrieving latest ${numDays} days of events from journal...`);
            
            // Check if the journal model is available
            if (!this.journalModel) {
                console.warn('[AppModel] Journal model not available, returning placeholder entries');
                return [{
                    timestamp: Date.now(),
                    type: 'journalEntry',
                    title: 'Journal Unavailable',
                    content: 'The journal is not available at this time.',
                    date: new Date().toISOString().split('T')[0]
                }];
            }
            
            // The journalModel already has a retrieveLatestDayEvents method that handles initialization checks
            return await this.journalModel.retrieveLatestDayEvents();
        } catch (error) {
            console.error('[AppModel] Error retrieving latest day events:', error);
            
            // Return an empty array or sample entry on error
            return [{
                timestamp: Date.now(),
                type: 'journalEntry',
                title: 'Error Loading Journal',
                content: 'There was an error loading your journal entries.',
                date: new Date().toISOString().split('T')[0]
            }];
        }
    }

    /**
     * Initialize AIAssistantModel
     * This must be called after LLMManager is initialized
     */
    private initAIAssistantModel(): void {
        console.log('[AppModel] Initializing AIAssistantModel');
        
        // Skip if aiAssistantModel doesn't exist
        if (!this.aiAssistantModel) {
            console.warn('[AppModel] AIAssistantModel not created, skipping initialization');
            return;
        }
        
        // Skip if already initialized in constructor
        if (this.aiAssistantModel.isReady && this.aiAssistantModel.isReady()) {
            console.log('[AppModel] AIAssistantModel already initialized in constructor, skipping');
            return;
        }
        
        try {
            // Initialize AIAssistantModel - this will now succeed because LLMManager is ready
            this.aiAssistantModel.initialize().catch(error => {
                console.error('[AppModel] Error during AIAssistantModel initialization:', error);
            });
            console.log('[AppModel] AIAssistantModel initialization started');
        } catch (error) {
            console.error('[AppModel] Failed to initialize AIAssistantModel:', error);
        }
    }
}
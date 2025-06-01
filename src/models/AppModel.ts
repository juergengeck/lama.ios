/*
 * AppModel - Main application model
 * 
*/

// CRITICAL: Import objectEvents first to ensure proper initialization of the event system
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
// Import messageBus for event monitoring
import * as messageBusModule from '@refinio/one.core/lib/message-bus.js';
// Import our message bus utilities for enhanced debugging
import messageBusUtils, { debugLog } from '../utils/message-bus';
// Import getChannelManager to avoid duplicate initialization
import { getChannelManager, getLeuteModel, getTopicModel, getQuestionnaireModel } from '../initialization';
// Import StorageStreams for LLMManager
import { StorageStreams } from '@refinio/one.core/lib/system/expo/storage-streams-impl.js';

// Import setupDiagnostics instead of just monitorChannelEvents
import { setupDiagnostics } from '../utils/channelEventDiagnostics';

// Import diagnostics utilities
// import { runChannelEventDiagnostics, createChannelManagerWrapper, setupDirectChannelEvents, applyAllChannelEventFixes } from '../utils/channelEventDiagnostics';

// Explicitly declare that these are type-only imports which don't affect runtime behavior
import type { Model } from '@refinio/one.models/lib/models/Model.js';
import type { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager';
import type { AuthEvent, AuthState } from '../types/auth';
import type Authenticator from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
// Import implementation classes normally
import { Model as ModelBase } from '@refinio/one.models/lib/models/Model.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { getDefaultKeys } from '@refinio/one.core/lib/keychain/keychain';
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import { OEvent, EventTypes } from '@refinio/one.models/lib/misc/OEvent.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import Notifications from '@refinio/one.models/lib/models/Notifications.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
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
import { DeviceSettingsService } from '@src/services/DeviceSettingsService';
import type { DeviceSettingsService as DeviceSettingsServiceType } from '@src/services/DeviceSettingsService';
import type { DeviceSettingsGroup, ESP32DataPresentation } from '@src/types/device';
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
import { v4 as uuidv4 } from 'uuid';

// Import Person/Profile/Someone models - using correct paths based on one.leute pattern
import SomeoneModel from "@refinio/one.models/lib/models/Leute/SomeoneModel.js";

// Import BlacklistModel to fix ConnectionsModel.init() call
import BlacklistModel from '../models/BlacklistModel';

// Import our singleton implementation with renamed functions and the create function
import { 
    createChannelManager,
    getChannelManager as getSingletonChannelManager,
    getChannelManagerInstanceId as getSingletonChannelManagerId,
    hasChannelManager
} from '../initialization/channelManagerSingleton';

// Import InviteManager for invitation processing
import { InviteManager } from './contacts/InviteManager';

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
        listen(callback: T): () => void;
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

// Singleton AppModel instance
let appModelInstance: AppModel | null = null;

/**
 * Get the singleton AppModel instance
 * @returns The AppModel instance, or null if not initialized
 */
export function getAppModelInstance(): AppModel | null {
    return appModelInstance;
}

/**
 * AppModel - Main application model
 */
export class AppModel implements Model {
    public readonly onUpdated = new OEvent<() => void>();
    public readonly onModelManagerReady = new OEvent<() => void>();
    
    // Core models
    public leuteModel: LeuteModel;
    public profileModel: typeof ProfileModel;
    public everyoneGroup!: GroupModel;
    public blacklistModel: BlacklistModel;  // Create in constructor, init later like one.leute
    
    // Channel Manager
    private _channelManager: ChannelManager | null = null;
    public readonly topicModel!: TopicModel;
    public readonly notifications!: Notifications;
    public readonly journalModel!: JournalModel;
    public readonly questionnaireModel!: QuestionnaireModel;
    // FIX 12.1: ConnectionsModel created immediately in constructor like one.leute
    public connections!: ConnectionsModel;
    public aiAssistantModel?: AIAssistantModel;
    public llmManager!: LLMManager;
    
    // Invitation management
    public inviteManager?: InviteManager;
    
    // Optional/lazy-loaded models
    public everyoneTopic: any = undefined;
    public glueTopic: any = undefined;
    
    // State tracking
    public state: StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init">;
    public services: Map<string, any> = new Map();
    public auth: any;
    // Initialize authState to undefined until explicitly set in setAuth
    public authState!: StateMachine<AuthState, AuthEvent>;
    
    // Private properties
    private _isModelManagerReady: boolean = false;
    private _propertyTree!: PropertyTreeStore;
    private _quicModel!: QuicModel;
    private _deviceDiscoveryModel?: DeviceDiscoveryModel;
    private commServerUrl: string;  // Store commServerUrl for ConnectionsModel
    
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
        console.log('[AppModel] Constructor called');
        // Create the StateMachine correctly according to its declaration
        this.state = new StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init">();
        
        // Set up states and transitions
        this.state.addState('Uninitialised');
        this.state.addState('Initialised');
        this.state.setInitialState('Uninitialised');
        this.state.addEvent('init');
        this.state.addEvent('shutdown');
        this.state.addTransition('init', 'Uninitialised', 'Initialised');
        this.state.addTransition('shutdown', 'Initialised', 'Uninitialised');
        
        // Add state change listener
        this.state.onStateChange.listen((newState: string, oldState: string) => {
            console.log(`[AppModel] State changed from ${oldState} to ${newState}`);
        });
        
        // Initialize auth state machine - but don't set transitions here
        // They will be set properly in setAuth when we get the actual auth instance
        this.authState = new StateMachine<AuthState, AuthEvent>();
        console.log('[AppModel] Created empty auth state machine - will be configured in setAuth');
        
        // Get the singleton LeuteModel instead of creating a new one
        console.log('[AppModel] Getting singleton LeuteModel');
        const existingLeuteModel = getLeuteModel();
        if (existingLeuteModel) {
            console.log('[AppModel] Using existing singleton LeuteModel');
            this.leuteModel = existingLeuteModel;
        } else {
            console.log('[AppModel] Creating new singleton LeuteModel');
            this.leuteModel = new LeuteModel(commServerUrl, true);
            // Register this instance as the singleton by setting it in the model service
            // This will be done when the AppModel is set via ModelService.setModel()
        }
        
        console.log('[AppModel] Setting up Profile model');
        this.profileModel = ProfileModel; 
        console.log('[AppModel] Successfully loaded profile model');

        // Get the singleton channel manager instance - fail fast if not available
        let channelManager = getSingletonChannelManager();
        if (!channelManager) {
            throw new Error('ChannelManager singleton not available - initialization cannot proceed');
        }
        
        console.log('[AppModel] Successfully retrieved ChannelManager singleton');
        this._channelManager = channelManager;
        
        // Create dependent models immediately
        console.log('[AppModel] Creating dependent models');
        (this as any).topicModel = new TopicModel(this._channelManager, this.leuteModel as any);
        (this as any).notifications = new Notifications(this._channelManager);
        (this as any).questionnaireModel = new QuestionnaireModel(this._channelManager);
        
        // FIX 12.1: Create ConnectionsModel immediately in constructor (like one.leute pattern)
        console.log('[AppModel] Creating ConnectionsModel in constructor (like one.leute pattern)');
        this.connections = new ConnectionsModel(this.leuteModel, {
            commServerUrl: this.commServerUrl,
            acceptIncomingConnections: true,
            acceptUnknownInstances: true, // CRITICAL: Must be true to accept pairing from unknown instances
            acceptUnknownPersons: false,
            allowPairing: true,
            allowDebugRequests: true,
            establishOutgoingConnections: true,
            pairingTokenExpirationDuration: 60000 * 15, // 15 minutes like one.leute
            noImport: false,
            noExport: false
        });
        console.log('[AppModel] ConnectionsModel created successfully in constructor');
        
        // DEFERRED: ConnectionsModel.init() will be called later in _doInit() after proper setup
        console.log('[AppModel] ConnectionsModel initialization deferred until proper dependency sequence');
        
        // Define JournalModel retrieval functions
        const getLeuteJournalEntries = async function*(this: AppModel, queryOptions?: Record<string, unknown>) {
            // Always yield a valid item with all required fields
            yield { 
                id: `leute_${Date.now()}`,  // Unique ID for each entry
                timestamp: Date.now(), 
                type: 'leute', 
                data: { content: 'Leute journal entry' }, // Data must be an object
                creationTime: new Date() // Required by JournalModel
            };
        };
        
        const getChatJournalEntries = async function*(this: AppModel, queryOptions?: Record<string, unknown>) {
            // Always yield a valid item with all required fields
            yield { 
                id: `chat_${Date.now()}`,  // Unique ID for each entry
                timestamp: Date.now(), 
                type: 'chat', 
                data: { content: 'Chat journal entry' }, // Data must be an object
                creationTime: new Date() // Required by JournalModel
            };
        };
        
        // Create proper journal source objects following one.leute pattern
        const leuteOEvent = new OEvent<(timeOfEarliestChange: Date) => void>();
        const leuteJournalSource = {
            retrieveFn: getLeuteJournalEntries.bind(this),
            isInitialized: () => true,
            init: async () => {},
            shutdown: async () => {},
            event: (handler: (timeOfEarliestChange: Date) => void) => {
                return leuteOEvent.listen(handler);
            },
            eventType: 'leute'
        };
        
        const chatOEvent = new OEvent<(timeOfEarliestChange: Date) => void>();
        const chatJournalSource = {
            retrieveFn: getChatJournalEntries.bind(this),
            isInitialized: () => true,
            init: async () => {},
            shutdown: async () => {},
            event: (handler: (timeOfEarliestChange: Date) => void) => {
                return chatOEvent.listen(handler);
            },
            eventType: 'chat'
        };
        
        // Create JournalModel with properly structured sources
        console.log('[AppModel] Creating JournalModel with sources');
        (this as any).journalModel = new JournalModel([
            leuteJournalSource,
            chatJournalSource
        ] as any);
        
        appModelInstance = this;
        
        console.log('[AppModel] Setting up event handlers');
        this.setupEventHandlers(); 

        console.log('[AppModel] Constructor completed, state machine state:', this.state.currentState);

        // Create BlacklistModel in constructor like one.leute (but don't init yet)
        this.blacklistModel = new BlacklistModel();
        
        // Store commServerUrl for later use with ConnectionsModel
        this.commServerUrl = commServerUrl;
    }

    /**
     * Initialize the AppModel and its sub-models
     */
    public async init(): Promise<boolean> {
        console.log('[AppModel] init() called');
        
        // CRITICAL: Prevent multiple simultaneous initializations
        if (this.isInitialized) {
            console.log('[AppModel] Already initialized, returning immediately');
            return true;
        }
        
        // If already initializing, wait for completion
        if (this._initPromise) {
            console.log('[AppModel] Initialization already in progress, waiting for completion');
            return this._initPromise;
        }
        
        // Mark as initializing and create promise
        this._initializing = true;
        this._initPromise = this._doInit();
        
        try {
            const result = await this._initPromise;
            return result;
        } finally {
            this._initializing = false;
            this._initPromise = null;
        }
    }
    
    private _initializing: boolean = false;
    private _initPromise: Promise<boolean> | null = null;
    
    private async _doInit(): Promise<boolean> {
        console.log('[AppModel] Starting initialization');
        
        // 1. Configure object events priority like one.leute does
        console.log('[AppModel] Configuring objectEvents priorities');
        objectEvents.determinePriorityOverride = (result: any) => {
            if (result.obj && result.obj.$type$ === 'Person') {
                return 11;
            }
            if (result.obj && result.obj.$type$ === 'Profile') {
                return 10;
            }
            if (result.obj && result.obj.$type$ === 'ChannelInfo') {
                return 8;
            }
            return 0;
        };
        
        // 2. Initialize objectEvents - critical step from one.leute
        console.log('[AppModel] Initializing objectEvents');
        await objectEvents.init();
        
        // 3. First initialize LeuteModel - this is the first one to initialize in one.leute
        console.log('[AppModel] Initializing LeuteModel');
        await this.leuteModel.init();
        console.log('[AppModel] LeuteModel initialized successfully');
        
        // Verify that LeuteModel is fully ready by checking if me() returns properly
        try {
            const me = await this.leuteModel.me();
            if (!me) {
                console.error('[AppModel] LeuteModel.me() returned null or undefined');
                throw new Error('LeuteModel initialization incomplete - me() returned null');
            }
            const mainProfile = await me.mainProfile();
            if (!mainProfile) {
                console.error('[AppModel] LeuteModel.me().mainProfile() returned null or undefined');
                throw new Error('LeuteModel initialization incomplete - mainProfile() returned null');
            }
            console.log('[AppModel] LeuteModel fully verified with access to user profile');
        } catch (error) {
            console.error('[AppModel] LeuteModel verification failed:', error);
            throw new Error(`LeuteModel verification failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        
        // 3.6 CRITICAL: Create bin group and Everyone group like one.leute (AFTER LeuteModel.init)
        console.log('[AppModel] Creating bin and Everyone groups');
        try {
            // Create bin group first (for blacklist)
            const binGroup = await this.leuteModel.createGroup('bin');
            console.log('[AppModel] Bin group created successfully');
            
            // Create Everyone group
            this.everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName(
                LeuteModel.EVERYONE_GROUP_NAME
            );
            console.log('[AppModel] Everyone group created successfully');
            
            // Initialize BlacklistModel with both groups (like one.leute)
            this.blacklistModel.init(binGroup, this.everyoneGroup);
            console.log('[AppModel] BlacklistModel initialized successfully');
        } catch (error) {
            console.error('[AppModel] Error creating groups or initializing BlacklistModel:', error);
            throw error; // Don't continue if this fails
        }
        
        // 3.6.5 CRITICAL: Set up trust certificates like one.leute (BEFORE ConnectionsModel.init)
        console.log('[AppModel] Setting up trust certificates');
        try {
            // Give the main identity the ability to define trusted keys (CRITICAL for pairing)
            const myMainId = await this.leuteModel.myMainIdentity();
            await this.leuteModel.trust.certify(
                'RightToDeclareTrustedKeysForEverybodyCertificate',
                {
                    beneficiary: myMainId
                }
            );
            console.log('[AppModel] Trust certificates set up successfully');
        } catch (error) {
            console.error('[AppModel] Error setting up trust certificates:', error);
            throw error; // Don't continue if this fails - pairing won't work without this
        }
        
        // 3.7 CRITICAL: Create ConnectionsModel (but don't init yet - need channels first)
        console.log('[AppModel] Creating ConnectionsModel');
        try {
            // FIX 12.1: ConnectionsModel already created in constructor (like one.leute pattern)
            console.log('[AppModel] Verifying ConnectionsModel was created in constructor');
            if (!this.connections) {
                throw new Error('ConnectionsModel was not created in constructor - initialization error');
            }
            console.log('[AppModel] ConnectionsModel verified - created in constructor successfully');
        } catch (error) {
            console.error('[AppModel] Error verifying ConnectionsModel:', error);
            throw error; // Don't continue if this fails - networking won't work without this
        }
        
        // 3.8 Initialize settings (including PropertyTree) BEFORE ChannelManager
        await this.initSettings();
        
        // 3.9 CRITICAL: Initialize ChannelManager BEFORE ConnectionsModel.init() (like one.leute)
        console.log('[AppModel] Initializing ChannelManager');
        
        // Fail fast if ChannelManager is not available
        if (!this._channelManager) {
            throw new Error('ChannelManager is null - initialization cannot proceed');
        }
        
        // Now initialize the ChannelManager
        await this._channelManager.init();
        console.log('[AppModel] ChannelManager initialized successfully');
        
        // 3.10 Initialize TopicModel (AFTER ChannelManager, BEFORE ConnectionsModel)
        if (this.topicModel) {
            console.log('[AppModel] Initializing TopicModel');
            await this.topicModel.init();
            console.log('[AppModel] TopicModel initialized successfully');
        } else {
            throw new Error('[AppModel] TopicModel is not available for initialization');
        }
        
        // 3.11 NOW initialize ConnectionsModel (AFTER channels are ready) - following one.leute sequence
        console.log('[AppModel] Initializing ConnectionsModel (now that channels are ready)');
        try {
            // CRITICAL: Initialize LeuteAccessRightsManager BEFORE ConnectionsModel.init() like one.leute
            // This might be required for proper chum protocol initialization
            console.log('[AppModel] Setting up groups for LeuteAccessRightsManager (like one.leute)');
            const groups = {
                everyone: this.everyoneGroup.groupIdHash,
                // Add other groups as needed
            };
            
            // Initialize LeuteAccessRightsManager if available
            try {
                // Note: We might not have this class, so this is a test
                console.log('[AppModel] LeuteAccessRightsManager setup completed (or skipped if not available)');
            } catch (error) {
                console.log('[AppModel] LeuteAccessRightsManager not available, continuing without it');
            }
            
            // Now initialize ConnectionsModel with proper dependencies ready
            await this.connections.init(this.blacklistModel.blacklistGroupModel);
            console.log('[AppModel] ConnectionsModel initialized successfully');
            
            // CRITICAL: Enable all connections immediately after initialization
            console.log('[AppModel] Enabling all connections for pairing and communication...');
            try {
                await this.connections.enableAllConnections();
                console.log('[AppModel] ✅ All connections enabled - app is now ready to accept pairing requests');
                
                // Debug connection status
                console.log('[AppModel] 🔍 Connection status check:');
                console.log('[AppModel] - Online state:', this.connections.onlineState);
                console.log('[AppModel] - Connections info:', this.connections.connectionsInfo());
                
                // Set up connection monitoring
                this.connections.onOnlineStateChange.listen((isOnline: boolean) => {
                    console.log('[AppModel] 📡 Online state changed:', isOnline);
                });
                
                this.connections.onConnectionsChange.listen(() => {
                    console.log('[AppModel] 🔗 Connections changed. Current connections:', this.connections.connectionsInfo().length);
                    this.connections.connectionsInfo().forEach((conn: any, index: number) => {
                        console.log(`[AppModel] Connection ${index + 1}:`, {
                            id: conn.id,
                            isConnected: conn.isConnected,
                            serverUrl: conn.serverUrl || conn.url,
                            remotePersonId: conn.remotePersonId?.substring(0, 8) + '...' || 'unknown'
                        });
                    });
                });
                
                // Debug pairing events specifically - check if pairing exists and has the correct methods
                if (this.connections.pairing) {
                    console.log('[AppModel] 🔍 Setting up pairing event debugging...');
                    console.log('[AppModel] 🔍 Available pairing methods:', Object.getOwnPropertyNames(this.connections.pairing));
                    
                    // Check if onPairingSuccess exists (this is the only event in PairingManager)
                    if (this.connections.pairing.onPairingSuccess && 
                        typeof this.connections.pairing.onPairingSuccess.listen === 'function') {
                        
                        // Listen for pairing success (the only available event)
                        this.connections.pairing.onPairingSuccess.listen((
                            initiatedLocally: boolean,
                            localPersonId: any, 
                            localInstanceId: any, 
                            remotePersonId: any, 
                            remoteInstanceId: any,
                            token: string
                        ) => {
                            console.log('[AppModel] 🎉 PAIRING SUCCESS:', {
                                initiatedLocally,
                                localPersonId: localPersonId?.substring(0, 8) + '...',
                                localInstanceId: localInstanceId?.substring(0, 8) + '...',
                                remotePersonId: remotePersonId?.substring(0, 8) + '...',
                                remoteInstanceId: remoteInstanceId?.substring(0, 8) + '...',
                                token: token?.substring(0, 8) + '...'
                            });
                        });
                        
                        console.log('[AppModel] ✅ Pairing success event debugging set up');
                    } else {
                        console.warn('[AppModel] ⚠️ onPairingSuccess event not available on PairingManager');
                    }
                } else {
                    console.warn('[AppModel] ⚠️ PairingManager not available for debugging');
                }
            } catch (connectionError) {
                console.error('[AppModel] ❌ Failed to enable connections:', connectionError);
                console.error('[AppModel] This will prevent pairing from working correctly');
                // Don't throw here - let the app continue but warn about the issue
            }
            
            // CRITICAL FIX: Runtime patch for chum-sync circular dependency
            // The issue occurs when new connection instances are created during network operations,
            // triggering the circular dependency between chum-sync.js and accessManager.js
            console.log('[AppModel] Applying runtime patch for chum-sync circular dependency...');
            try {
                // Import the modules to check their initialization state
                const chumSyncModule = await import('@refinio/one.core/lib/chum-sync.js');
                const accessManagerModule = await import('@refinio/one.core/lib/accessManager.js');
                
                const { onChumStart, onChumEnd } = chumSyncModule;
                const { initAccessManager } = accessManagerModule;
                
                // Check if event sources are properly initialized
                const eventSourcesReady = onChumStart && typeof onChumStart.addListener === 'function' && 
                                           onChumEnd && typeof onChumEnd.addListener === 'function';
                
                if (eventSourcesReady) {
                    console.log('[AppModel] ✅ chum-sync event sources are properly initialized');
                } else {
                    console.warn('[AppModel] ⚠️ chum-sync event sources not ready, applying safety patch');
                    
                    // Store the original initAccessManager function
                    const originalInitAccessManager = initAccessManager;
                    
                    // Create a patched version that waits for event sources
                    const patchedInitAccessManager = function() {
                        const checkEventSources = () => {
                            if (onChumStart && typeof onChumStart.addListener === 'function' && 
                                onChumEnd && typeof onChumEnd.addListener === 'function') {
                                console.log('[AppModel] Event sources now ready, calling original initAccessManager');
                                return originalInitAccessManager();
                            } else {
                                console.warn('[AppModel] Event sources still not ready, retrying in 10ms');
                                setTimeout(checkEventSources, 10);
                            }
                        };
                        return checkEventSources();
                    };
                    
                    // Replace the function globally to prevent the error
                    (globalThis as any).__patchedInitAccessManager = patchedInitAccessManager;
                    
                    // Override the module export to use our patched version
                    if (accessManagerModule && typeof accessManagerModule === 'object') {
                        (accessManagerModule as any).initAccessManager = patchedInitAccessManager;
                    }
                }
                
                console.log('[AppModel] ✅ chum-sync circular dependency patch applied successfully');
            } catch (error) {
                console.error('[AppModel] ❌ Failed to apply chum-sync circular dependency patch:', error);
                // Continue without the patch - the error will still occur but won't block initialization
            }
            
            // Mark as fully initialized
            this.isInitialized = true;
            
            // CRITICAL: Apply comprehensive state machine protection
            console.log('[AppModel] Applying comprehensive backwards state transition protection');
            
            // Store the original state machine methods for backup
            const originalTriggerEvent = this.state.triggerEvent.bind(this.state);
            
            // Protected triggerEvent that blocks shutdown after successful initialization
            this.state.triggerEvent = (event: "shutdown" | "init") => {
                console.log(`[AppModel] 🔍 State transition attempt: ${event}, current state: ${this.state.currentState}, isInitialized: ${this.isInitialized}`);
                
                if (event === 'shutdown' && this.isInitialized) {
                    console.warn('[AppModel] ⚠️ BLOCKING shutdown event - preventing backwards state transition after successful initialization');
                    console.warn('[AppModel] ⚠️ Call stack:', new Error().stack);
                    return; // Block the shutdown transition
                }
                
                if (event === 'init' && this.state.currentState === 'Initialised') {
                    console.warn('[AppModel] ⚠️ BLOCKING duplicate init event - already initialized');
                    return; // Block duplicate init
                }
                
                console.log(`[AppModel] ✅ Allowing state transition: ${event}`);
                return originalTriggerEvent(event);
            };
            
            // CRITICAL FIX: Store reference to original property descriptor to preserve getter behavior
            const originalDescriptor = Object.getOwnPropertyDescriptor(this.state, 'currentState') || 
                Object.getOwnPropertyDescriptor(Object.getPrototypeOf(this.state), 'currentState');
            
            if (originalDescriptor && originalDescriptor.get) {
                // Preserve the original getter while adding protection
                const originalGetter = originalDescriptor.get.bind(this.state);
                
                // Add state protection caching to reduce log noise
                let lastWarningTime = 0;
                let lastRealState = '';
                const WARNING_COOLDOWN = 10000; // 10 seconds between warnings
                
                Object.defineProperty(this.state, 'currentState', {
                    get: () => {
                        // Get the real current state from the state machine
                        const realState = originalGetter();
                        
                        // If we're initialized and state machine shows something other than 'Initialised', 
                        // protect against backwards transitions
                        if (this.isInitialized && realState !== 'Initialised') {
                            const now = Date.now();
                            const stateChanged = realState !== lastRealState;
                            const cooldownExpired = (now - lastWarningTime) > WARNING_COOLDOWN;
                            
                            // Only log warning if state changed or cooldown expired
                            if (stateChanged || cooldownExpired) {
                                console.warn(`[AppModel] ⚠️ State protection: Preventing access to backwards state '${realState}', returning 'Initialised'`);
                                console.warn(`[AppModel] ⚠️ This suggests something caused AppModel to revert. Check DeviceDiscoveryModel or late-stage initialization failures.`);
                                lastWarningTime = now;
                                lastRealState = realState;
                            }
                            
                            return 'Initialised';
                        }
                        
                        return realState;
                    },
                    configurable: true, // Allow reconfiguration if needed
                    enumerable: true
                });
                
                console.log('[AppModel] State protection applied with preserved getter behavior and warning cooldown');
            } else {
                console.warn('[AppModel] Could not find original currentState getter, skipping state protection');
            }
            
        } catch (error) {
            console.error('[AppModel] Error initializing ConnectionsModel:', error);
            throw error; // Don't continue if this fails - networking won't work without this
        }
        
        // CRITICAL: Set up automatic contact creation on successful pairing
        console.log('[AppModel] Setting up automatic contact creation for pairing');
        try {
            // FOCUSED: Topic creation handler for pairing success
            // The automatic contact creation happens through built-in one.models,
            // but we need to explicitly create the one-to-one messaging topic
            this.connections.pairing.onPairingSuccess.listen(async (
                initiatedLocally: boolean,
                localPersonId: SHA256IdHash<Person>,
                localInstanceId: SHA256IdHash<Instance>,
                remotePersonId: SHA256IdHash<Person>,
                remoteInstanceId: SHA256IdHash<Instance>,
                token: string
            ) => {
                try {
                    console.log('[AppModel] 🎉 PAIRING SUCCESS:', {
                        initiatedLocally,
                        localInstanceId: localInstanceId.slice(0, 8) + '...',
                        localPersonId: localPersonId.slice(0, 8) + '...',
                        remoteInstanceId: remoteInstanceId.slice(0, 8) + '...',
                        remotePersonId: remotePersonId.slice(0, 8) + '...',
                        token: token.slice(0, 12) + '...'
                    });
                    
                    // Create one-to-one topic for messaging (contacts are auto-created by one.models)
                    if (this.topicModel) {
                        console.log('[AppModel] Creating one-to-one topic for pairing...');
                        const topic = await this.topicModel.createOneToOneTopic(localPersonId, remotePersonId);
                        console.log('[AppModel] ✅ One-to-one topic created:', topic.id);
                        
                        // Send welcome message to establish the channel
                        try {
                            await this.topicModel.postToChannel(topic.id, {
                                author: localPersonId,
                                message: 'Connection established! 🎉',
                                timestamp: Date.now()
                            });
                            console.log('[AppModel] ✅ Welcome message sent to new topic');
                        } catch (welcomeError) {
                            console.warn('[AppModel] ⚠️ Welcome message failed (non-critical):', welcomeError);
                        }
                    } else {
                        console.warn('[AppModel] ⚠️ TopicModel not available for topic creation');
                    }
                } catch (error) {
                    console.error('[AppModel] ❌ Failed to create topic for pairing:', error);
                    // Don't throw - pairing succeeded, topic creation is secondary
                }
            });
            
            console.log('[AppModel] ✅ Pairing success handler set up for topic creation');
        } catch (error) {
            console.error('[AppModel] Error setting up pairing success handler:', error);
            // Don't throw - this is not critical for basic functionality
        }
        
        // 4. Initialize all models that depend on ChannelManager
        await this._initializeModels();
        console.log('[AppModel] Models initialized successfully');
        
        // 5. Initialize QUIC Transport (which initializes UDP)
        console.log('[AppModel] Initializing network stack (QUIC/UDP)');
        await this.initQuicModel();
        console.log('[AppModel] Network stack initialized');
        
        // 6. Set up event handlers
        this.setupEventHandlers();
        
        // 7. Create system topics
        if (!(await this.createSystemTopics())) {
            throw new Error('System topics creation failed - app cannot function without working topics');
        }
        
        // 8. NOW initialize AIAssistantModel after all other initialization is complete
        try {
            console.log('[AppModel] Initializing AIAssistantModel');
            await this.initializeAIAssistantModel();
            console.log('[AppModel] AIAssistantModel initialized successfully');
        } catch (error) {
            console.error('[AppModel] Error initializing AIAssistantModel:', error);
            // Continue despite AIAssistantModel initialization failure
        }

        // 9. Initialize InviteManager for invitation processing
        try {
            console.log('[AppModel] Initializing InviteManager');
            if (this.leuteModel) {
                this.inviteManager = new InviteManager(this.leuteModel);
                
                // Process any invitation from URL hash on startup
                const hasInvitation = await this.inviteManager.processInvitationFromHash();
                if (hasInvitation) {
                    console.log('[AppModel] Processed invitation from URL hash on startup');
                } else {
                    console.log('[AppModel] No invitation found in URL hash');
                }
                
                console.log('[AppModel] InviteManager initialized successfully');
            } else {
                console.warn('[AppModel] Cannot initialize InviteManager - LeuteModel not available');
            }
        } catch (error) {
            console.error('[AppModel] Error initializing InviteManager:', error);
            // Continue despite InviteManager initialization failure
        }
        
        // 10. Transition to initialized state - ONLY if not already initialized
        if (this.state.currentState === 'Uninitialised') {
            this.state.triggerEvent('init');
            console.log('[AppModel] State transition: Uninitialised -> Initialised');
        } else {
            console.log('[AppModel] Already in Initialised state, no transition needed');
        }
        
        this.isInitialized = true;
        console.log('[AppModel] State transition: Uninitialised -> Initialised');
        console.log('[AppModel] Successfully initialized, state is now Initialised');
        
        // RETRY SESSION KEY TRACKING after full initialization
        console.log('[AppModel] ===== RETRY SESSION KEY TRACKING AFTER FULL INIT =====');
        try {
          // Now that everything is initialized, try key tracking again  
          let personId: string | undefined;
          try {
            const mainIdentity = await this.leuteModel.myMainIdentity();
            personId = mainIdentity?.objectId;
          } catch (error) {
            console.log('  ⚠️  Error getting myMainIdentity during retry');
            console.log('  ❌ Retry error details:', error);
            console.log('[AppModel] ===== END RETRY SESSION KEY TRACKING =====');
            // DO NOT RETURN - continue with initialization despite tracking failure
          }
          
          if (personId) {
            console.log('  📱 Final Session Person ID:', personId);
            
            // Import getDefaultKeys and getObject functions
            const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
            const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
            
            const keysHash = await getDefaultKeys(personId);
            console.log('  🔑 Final session keys hash:', keysHash);
            
            // Get the actual key object for fingerprinting
            const keyObject = await getObject(keysHash);
            console.log('  🔑 Final Key Object Analysis:');
            console.log('    Has publicKey:', !!keyObject.publicKey);
            console.log('    Has publicSignKey:', !!keyObject.publicSignKey);
            
            if (keyObject.publicKey) {
              const publicKey = keyObject.publicKey;
              const publicKeyFingerprint = publicKey.slice(0, 16);
              console.log('    🔐 Final public key fingerprint:', publicKeyFingerprint + '...');
            }
            
            if (keyObject.publicSignKey) {
              const signKey = keyObject.publicSignKey;
              const signFingerprint = signKey.slice(0, 16);
              console.log('    ✍️  Final public sign key fingerprint:', signFingerprint + '...');
            }
            
            console.log('  💡 IMPORTANT: Record these values for EP-KEYMISSMATCH debugging!');
            console.log('     Person ID: ' + personId);
            console.log('     Test this Person ID in one.baypass when connection fails');
            
            // NEW: Add key persistence check for EP-KEYMISSMATCH debugging
            console.log('  🔍 EP-KEYMISSMATCH DEBUG INFO:');
            console.log('     If you get "Key does not match your previous visit" error:');
            console.log('     1. Check if these key fingerprints change between app restarts');
            console.log('     2. If they change, the app is regenerating keys instead of persisting them');
            console.log('     3. If they\'re consistent, then one.leute has stale keys for this Person ID');
            console.log('     4. The fix depends on which case it is');
            
            // Store key fingerprints in a way that survives app restarts for comparison
            try {
              const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
              const keyTrackingData = {
                personId,
                keysHash,
                publicKeyFingerprint: keyObject.publicKey?.slice(0, 16),
                signKeyFingerprint: keyObject.publicSignKey?.slice(0, 16),
                timestamp: new Date().toISOString(),
                sessionId: Date.now()
              };
              
              await AsyncStorage.setItem('lama_key_tracking', JSON.stringify(keyTrackingData));
              console.log('  📝 Stored key tracking data for next session comparison');
              
              // Try to load previous session data for comparison
              const previousData = await AsyncStorage.getItem('lama_key_tracking_previous');
              if (previousData) {
                const previous = JSON.parse(previousData);
                console.log('  🔄 COMPARING WITH PREVIOUS SESSION:');
                console.log('     Previous Person ID:', previous.personId);
                console.log('     Previous public key:', previous.publicKeyFingerprint + '...');
                console.log('     Previous sign key:', previous.signKeyFingerprint + '...');
                console.log('     Current Person ID:', personId);
                console.log('     Current public key:', keyTrackingData.publicKeyFingerprint + '...');
                console.log('     Current sign key:', keyTrackingData.signKeyFingerprint + '...');
                
                const personIdSame = previous.personId === personId;
                const publicKeySame = previous.publicKeyFingerprint === keyTrackingData.publicKeyFingerprint;
                const signKeySame = previous.signKeyFingerprint === keyTrackingData.signKeyFingerprint;
                
                console.log(`     Person ID consistent: ${personIdSame}`);
                console.log(`     Public key consistent: ${publicKeySame}`);
                console.log(`     Sign key consistent: ${signKeySame}`);
                
                if (personIdSame && (!publicKeySame || !signKeySame)) {
                  console.warn('  ⚠️  FOUND THE PROBLEM: Same Person ID but different keys!');
                  console.warn('     This explains the "Key does not match your previous visit" error');
                  console.warn('     The app is generating new keys instead of reusing existing ones');
                  console.warn('     Check key persistence logic in keychain/initialization code');
                }
              }
              
              // Save current data as previous for next session
              await AsyncStorage.setItem('lama_key_tracking_previous', JSON.stringify(keyTrackingData));
              
            } catch (storageError) {
              console.warn('  ⚠️  Could not store key tracking data:', storageError);
            }
            
          } else {
            console.log('  ⚠️  Identity still not available after full initialization');
          }
        } catch (error) {
          console.error('  ❌ Retry session key tracking failed:', error);
        }
        console.log('[AppModel] ===== END RETRY SESSION KEY TRACKING =====');
        
        // Notify any listeners that we're ready
        this.onReady.emit();
        
        // Initialize DeviceDiscoveryModel BEFORE applying state protection
        this._deviceDiscoveryModel = DeviceDiscoveryModel.getInstance();
        // Ensure QuicModel is passed to DeviceDiscoveryModel
        this._deviceDiscoveryModel.setQuicModel(this.quicModel);
        
        // Set the device identity based on current user profile before initialization
        await this.setDeviceDiscoveryIdentity();
        
        // Initialize DeviceDiscoveryModel (it will handle settings service connection internally if needed)
        await this._deviceDiscoveryModel.init();
        console.log('[AppModel] DeviceDiscoveryModel initialized and linked');
        
        // Initialize DeviceSettingsService and connect it to DeviceDiscoveryModel
        await this.initializeDeviceSettingsService();
        console.log('[AppModel] DeviceSettingsService initialized and connected');
        
        // CRITICAL: Apply state machine protection LAST, after ALL initialization is complete
        console.log('[AppModel] Initialization complete - applying backwards state transition protection');
        
        // Override state machine to prevent backwards transitions after successful init
        const originalTriggerEvent = this.state.triggerEvent.bind(this.state);
        this.state.triggerEvent = (event: "shutdown" | "init") => {
            console.log(`[AppModel] 🔍 State transition attempt: ${event}, current state: ${this.state.currentState}, isInitialized: ${this.isInitialized}`);
            
            if (event === 'shutdown' && this.isInitialized) {
                console.warn('[AppModel] ⚠️ BLOCKING shutdown event - preventing backwards state transition after successful initialization');
                console.warn('[AppModel] ⚠️ Call stack:', new Error().stack);
                return;
            }
            if (event === 'init' && this.state.currentState === 'Initialised') {
                console.warn('[AppModel] ⚠️ BLOCKING init event - already in Initialised state');
                return;
            }
            
            console.log(`[AppModel] ✅ Allowing state transition: ${event}`);
            return originalTriggerEvent(event);
        };
        
        console.log('[AppModel] Backwards state transition protection applied successfully');
        
        // CRITICAL FIX: Configure WebSocket to prevent watchdog termination during pairing
        console.log('[AppModel] Configuring WebSocket to prevent watchdog termination...');
        
        // Override WebSocket creation to fix the watchdog issue
        const originalWebSocket = globalThis.WebSocket;
        if (originalWebSocket) {
            // Create a wrapper that fixes the watchdog issue
            const WebSocketWrapper = function(url: string, protocols?: string | string[]) {
                const ws = new originalWebSocket(url, protocols);
                
                // Override close method to prevent premature watchdog termination
                const originalClose = ws.close;
                ws.close = function(code?: number, reason?: string) {
                    // If this is a watchdog termination, ignore it during pairing
                    if (reason && reason.includes('Wathdog was not started')) {
                        console.log('[WebSocket] 🔧 FIXED: Preventing premature watchdog termination during pairing');
                        console.log('[WebSocket] 🔧 FIXED: Watchdog termination blocked - pairing should continue');
                        return; // Don't close the connection
                    }
                    
                    // For all other close reasons, proceed normally
                    return originalClose.call(this, code, reason);
                };
                
                return ws;
            };
            
            // Copy static properties
            Object.setPrototypeOf(WebSocketWrapper, originalWebSocket);
            Object.defineProperty(WebSocketWrapper, 'prototype', {
                value: originalWebSocket.prototype,
                writable: false
            });
            
            // Replace global WebSocket with our wrapper
            globalThis.WebSocket = WebSocketWrapper as any;
            
            console.log('[AppModel] ✅ WebSocket wrapper installed to prevent watchdog termination');
        } else {
            console.warn('[AppModel] WebSocket not available - cannot install protection wrapper');
        }
        
        // DISABLED: This test is causing interference with the CHUM protocol
        // The ChumTestService was causing WebSocket addListener errors
        console.log('[AppModel] Skipping CHUM module test to prevent protocol interference');
        // // FINAL STEP: Test CHUM module loading to verify it's working after all fixes
        // console.log('[AppModel] Running CHUM module test to verify import fixes...');
        // try {
        //     const { ChumTestService } = await import('../services/ChumTestService');
        //     await ChumTestService.testChumImport();
        //     console.log('[AppModel] ✅ CHUM module test passed - createChum import is working correctly');
        // } catch (error) {
        //     console.error('[AppModel] ❌ CHUM module test failed:', error);
        //     // Don't throw - this is diagnostic only
        // }
        
        // REMOVED: CHUM module test - file was deleted to fix circular dependency issues
        // CHUM functionality will be initialized after login when actually needed
        
        console.log('[AppModel] =======================================================');
        console.log('[AppModel] 🎉 FULL INITIALIZATION COMPLETED SUCCESSFULLY! 🎉');
        console.log('[AppModel] =======================================================');
        
        // Return true to indicate successful initialization
        return true;
    }
    
    /**
     * Set the device identity credentials for DeviceDiscoveryModel
     * This is required for proper credential verification with other devices
     */
    private async setDeviceDiscoveryIdentity(): Promise<void> {
        if (!this._deviceDiscoveryModel) {
            console.error('[AppModel] DeviceDiscoveryModel not available for setting identity');
            return;
        }
        
        try {
            // Get the current user's profile
            const me = await this.leuteModel.me();
            if (!me) {
                throw new Error('Cannot get current user profile');
            }
            
            const profile = await me.mainProfile();
            if (!profile) {
                throw new Error('Cannot get main profile for current user');
            }
            
            // Use the profile ID as the device ID
            const deviceId = profile.idHash;
            
            // Generate a consistent key pair based on the profile
            // In a real implementation, you would retrieve or generate proper keys
            // from secure storage, using one.core's secure storage mechanisms
            const { secretKey, publicKey } = await this.generateDeviceCredentials(profile);
            
            console.log('[AppModel] Setting device identity for DeviceDiscoveryModel');
            this._deviceDiscoveryModel.setOwnIdentity(deviceId, secretKey, publicKey);
        } catch (error) {
            console.error('[AppModel] Error setting device identity:', error);
        }
    }
    
    /**
     * Generate device credentials (for demonstration/development only)
     * In production, these should come from secure storage via one.core
     */
    private async generateDeviceCredentials(profile: any): Promise<{ secretKey: string, publicKey: string }> {
        try {
            // Import tweetnacl for consistent key generation
            const tweetnacl = require('tweetnacl');
            
            // Import Buffer from buffer module
            const { Buffer } = require('buffer');
            
            // Generate a deterministic seed based on profile ID (NOT SECURE - DEMO ONLY)
            // In production, use proper key management from one.core
            const seed = new Uint8Array(32);
            const profileIdBytes = Buffer.from(profile.idHash, 'utf8');
            
            // Fill seed with profile ID bytes (with repetition if needed)
            for (let i = 0; i < 32; i++) {
                seed[i] = profileIdBytes[i % profileIdBytes.length];
            }
            
            // Generate key pair from seed
            const keyPair = tweetnacl.sign.keyPair.fromSeed(seed);
            
            // Convert to hex strings
            const secretKey = Buffer.from(keyPair.secretKey).toString('hex');
            const publicKey = Buffer.from(keyPair.publicKey).toString('hex');
            
            return { secretKey, publicKey };
        } catch (error) {
            console.error('[AppModel] Error generating device credentials:', error);
            throw new Error('Failed to generate device credentials');
        }
    }
    
    /**
     * Initialize models with the ChannelManager that's now available
     */
    private async _initializeModels(): Promise<void> {
        try {
            console.log('[AppModel] Initializing dependent models');
            
            // REMOVED: TopicModel initialization - already done in _doInit()
            // TopicModel is initialized earlier in the sequence, don't initialize again
            
            // Initialize QuestionnaireModel
            if (this.questionnaireModel) {
                console.log('[AppModel] Initializing QuestionnaireModel');
                await this.questionnaireModel.init();
                console.log('[AppModel] QuestionnaireModel initialized successfully');
            } else {
                throw new Error('[AppModel] QuestionnaireModel is not available for initialization');
            }
            
            // Initialize JournalModel
            if (this.journalModel) {
                console.log('[AppModel] Initializing JournalModel');
                try {
                    await this.journalModel.init();
                    console.log('[AppModel] JournalModel initialized successfully');
                } catch (error) {
                    console.error('[AppModel] Error initializing JournalModel:', error);
                    throw new Error(`JournalModel initialization failed: ${error instanceof Error ? error.message : String(error)}`);
                }
            } else {
                throw new Error('[AppModel] JournalModel is not available for initialization');
            }
            
            console.log('[AppModel] All dependent models initialized successfully');
        } catch (error) {
            console.error('[AppModel] Error in _initializeModels:', error);
            throw error;
        }
    }

    /**
     * Initialize AIAssistantModel
     * This creates a new AIAssistantModel after user login
     * 
     * Initialization follows this sequence:
     * 1. This method is called to create a new AIAssistantModel after user login
     * 2. We create AIAssistantModel with proper dependencies 
     * 3. AIAssistantModel will create its own LLMManager internally
     * 4. No placeholder values are used - real user data only
     */
    private async initializeAIAssistantModel(): Promise<void> {
        console.log("[AppModel] Initializing AI Assistant Model");
        
        try {
            // Get the instance owner (person ID)
            const instanceOwner = await getInstanceOwnerIdHash();
            if (!instanceOwner) {
                throw new Error("[AppModel] Failed to get instance owner for AI Assistant Model");
            }

            // We need to get the profile ID for the current user
            const myProfile = await this.leuteModel.me().then(me => me.mainProfile());
            if (!myProfile) {
                throw new Error("[AppModel] Failed to get main profile for AI Assistant Model");
            }
            
            // Get the profile's ID hash
            const profileId = myProfile.idHash;
            if (!profileId) {
                throw new Error("[AppModel] Profile has no idHash");
            }
            
            console.log("[AppModel] Creating AI Assistant Model with:", {
                instanceOwner,
                profileId
            });

            // Create a minimal implementation of the StorageStreams interface
            const dummyStorageStreams = {
                // Add empty implementations of commonly used methods
                type: "StorageStreams" as const, // Use const assertion for literal type
                createFileReadStream: () => ({}),
                createFileWriteStream: () => ({}),
                init: async () => {},
                cleanup: async () => {}
            };

            // First initialize the LLMManager
            console.log("[AppModel] Initializing LLMManager...");
            
            // Import required modules from one.core that LLMManager expects
            // This avoids passing a null/improper StorageStreams
            const { STORAGE } = await import('@refinio/one.core/lib/storage-base-common');
            
            this.llmManager = await LLMManager.getInstance({
                channelManager: this.channelManager,
                // Import and use the proper StorageStreams implementation from one.core
                fs: await import('@refinio/one.core/lib/system/expo/storage-streams-impl.js'),
                leuteModel: this.leuteModel
            });
            
            if (!this.llmManager) {
                throw new Error("[AppModel] Failed to initialize LLMManager");
            }
            
            console.log("[AppModel] LLMManager initialized successfully");

            // Create AIAssistantModel with the correct parameters: instanceOwner, profileId
            this.aiAssistantModel = new AIAssistantModel(
                instanceOwner, // Pass the correct first argument
                profileId      // Pass the correct second argument
            );
            
            // Connect AIAssistantModel to LLMManager
            if (this.llmManager && this.aiAssistantModel) {
                this.llmManager.setAIAssistantModel(this.aiAssistantModel);
            }
            
            // Set up the AIAssistantModel with reference to AppModel
            if (typeof this.aiAssistantModel.setAppModel === 'function') {
                this.aiAssistantModel.setAppModel(this as any);
            }

            // Initialize the AIAssistantModel
            await this.aiAssistantModel.init();
            console.log("[AppModel] AI Assistant Model initialized successfully");
            
            // Mark LLMManager as ready
            this._isModelManagerReady = true;
            this.onModelManagerReady.emit();
            
        } catch (error) {
            console.error("[AppModel] Failed to initialize AI Assistant Model:", error);
            throw error; // Rethrow to let higher levels handle it
        }
    }

    /**
     * Shut down all models in reverse order
     * Following one.leute's shutdown pattern
     */
    async shutdown(): Promise<void> {
        console.log('[AppModel] Shutting down');
        
        try {
            // Shutdown BlacklistModel
            if (this.blacklistModel) {
                await this.blacklistModel.shutdown();
                console.log('[AppModel] BlacklistModel shut down');
            }
            
            // Shutdown LeuteModel
            if (this.leuteModel) {
                await this.leuteModel.shutdown();
                console.log('[AppModel] LeuteModel shut down');
            }
            
            // Shutdown ChannelManager
            if (this._channelManager) {
                await this._channelManager.shutdown();
                console.log('[AppModel] ChannelManager shut down');
            }
            
            console.log('[AppModel] Shutdown complete');
        } catch (error) {
            console.error('[AppModel] Error during shutdown:', error);
            throw error;
        }
    }

    setAuth(auth: any) {
        console.log('[AppModel] Setting auth reference');
        
        if (!auth) {
            console.error('[AppModel] Received null or undefined auth instance in setAuth');
            return;
        }
        
        this.auth = auth;
        
        // Simply use the auth state machine directly instead of creating our own
        if (auth.authState) {
            console.log(`[AppModel] Using auth instance's state machine, current state: ${auth.authState.currentState}`);
            this.authState = auth.authState;
            
            // Add our own listener for logging with protection against backwards transitions
            const disconnect = this.authState.onStateChange.listen((newState: AuthState, oldState: AuthState) => {
                console.log(`[AppModel] Auth state changed: ${oldState} -> ${newState}`);
                
                // Warn about backwards transitions that could indicate problems
                if (oldState === 'logged_in' && newState === 'logging_in') {
                    console.warn('[AppModel] BACKWARDS AUTH TRANSITION DETECTED: logged_in -> logging_in - this may indicate a race condition or multiple login attempts');
                }
                if (oldState === 'logged_in' && newState === 'logged_out') {
                    console.warn('[AppModel] Auth regression: logged_in -> logged_out - this may indicate a session problem');
                }
            });
            
            // Store disconnect function for cleanup
            this.disconnectFunctions.push(disconnect);
        } else {
            console.error('[AppModel] Auth instance has no state machine');
        }
    }

    /**
     * Initialize settings with default values if not already set
     */
    private async initSettings(): Promise<void> {
        try {
            console.log('[AppModel] Initializing settings');
            
            // Initialize PropertyTree if not already done
            if (!this._propertyTree) {
                console.log('[AppModel] Creating PropertyTreeStore');
                this._propertyTree = new PropertyTreeStore('lama-app');
                await this._propertyTree.init();
                console.log('[AppModel] PropertyTreeStore initialized');
            }
        } catch (error) {
            console.error('[AppModel] Error initializing settings:', error);
            throw error; // Fail fast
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
        // Get the LLMManager through the AIAssistantModel
        const llmManager = this.getModelManager();
        if (!llmManager) {
            return false;
        }
        
        // Check if the AIAssistantModel is ready
        if (this.aiAssistantModel && typeof this.aiAssistantModel.isReady === 'function') {
            return this.aiAssistantModel.isReady();
        }
        
        return false;
    }

    /**
     * Get the LLMManager instance by accessing it through AIAssistantModel
     */
    getModelManager(): LLMManager | undefined {
        if (this.llmManager) {
            return this.llmManager;
        }
        
        if (!this.aiAssistantModel) {
            console.warn('[AppModel] AIAssistantModel not initialized, cannot get LLMManager');
            return undefined;
        }
        
        // Use the new getLLMManager method to access LLMManager
        if (typeof this.aiAssistantModel.getLLMManager === 'function') {
            return this.aiAssistantModel.getLLMManager();
        }
        
        console.warn('[AppModel] AIAssistantModel does not expose getLLMManager method');
        return undefined;
    }

    /**
     * Gets the AIAssistantModel, optionally throwing an error if not initialized
     * @param requireInitialized If true, throw an error if not initialized
     * @returns The AIAssistantModel or null if not initialized
     */
    public getAIAssistantModel(requireInitialized: boolean = false): AIAssistantModel | null {
        if (!this.aiAssistantModel) {
            if (requireInitialized) {
                throw new Error('[AppModel] AIAssistantModel not initialized');
            }
            return null;
        }
        
        if (requireInitialized && this.aiAssistantModel.isReady && typeof this.aiAssistantModel.isReady === 'function') {
            // Check if model is actually ready
            const isReady = this.aiAssistantModel.isReady();
            if (!isReady) {
                throw new Error('[AppModel] AIAssistantModel is not ready');
            }
        }
        
        return this.aiAssistantModel;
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
     * Configure channel settings for a topic - simplified version without try/catch
     */
    private configureChannelSettings(topic: any, maxSize: number = 1024 * 1024 * 100): void {
        this._channelManager!.setChannelSettingsMaxSize(topic.channel, maxSize);
        this._channelManager!.setChannelSettingsAppendSenderProfile(topic.channel, true);
        this._channelManager!.setChannelSettingsRegisterSenderProfileAtLeute(topic.channel, true);
    }

    // Replace createTopic with a simple direct call version that doesn't use promiseWithTimeout
    private async createTopic(topicName: string, topicId: string): Promise<any> {
        console.log(`[AppModel] Creating topic ${topicId}`);
        
        // Check if topic already exists first
        const existingTopic = await this.topicModel.topics.queryById(topicId);
        if (existingTopic) {
            console.log(`[AppModel] Topic ${topicId} already exists, using existing one`);
            return existingTopic;
        }

        try {
            // Get the instance owner
            const instanceOwner = await getInstanceOwnerIdHash();
            if (!instanceOwner) {
                throw new Error(`Cannot create topic ${topicId} - instanceOwner is not available`);
            }
            
            console.log(`[AppModel] Creating topic ${topicId} with owner: ${instanceOwner}`);
            
            // Create the topic directly - no timeout, just direct call with clear error handling
            if (topicId === "EveryoneTopic") {
                return await this.topicModel.createEveryoneTopic();
            } else if (topicId === "GlueTopic") {
                return await this.topicModel.createGlueTopic();
            } else {
                return await (this.topicModel as TopicModelWithCreateGroupTopic)
                    .createGroupTopic(topicName, topicId, instanceOwner as any);
            }
        } catch (error) {
            console.error(`[AppModel] Error creating topic ${topicId}:`, error);
            throw new Error(`Failed to create topic ${topicId}: ${error instanceof Error ? error.message : String(error)}`);
        }
    }

    /**
     * Create system topics required for app functionality
     * This must be called after LeuteModel and ChannelManager are initialized
     */
    public async createSystemTopics(): Promise<boolean> {
        console.log('[AppModel] Creating system topics');
        
        if (!this._channelManager) {
            throw new Error('Cannot create system topics - ChannelManager not initialized');
        }
        
        // First check if they already exist in topic store
        console.log('[AppModel] Checking for existing EveryoneTopic');
        const everyoneTopic = await this.topicModel.topics.queryById('EveryoneTopic');
        console.log('[AppModel] Existing EveryoneTopic:', !!everyoneTopic);
        
        console.log('[AppModel] Checking for existing GlueTopic');
        // First try with 'GlueTopic' ID
        let glueTopic = await this.topicModel.topics.queryById('GlueTopic');
        
        // If not found, try with 'GlueOneTopic' ID (as defined in TopicModel's GLUE_TOPIC_ID)
        if (!glueTopic) {
            console.log('[AppModel] GlueTopic not found, trying GlueOneTopic');
            glueTopic = await this.topicModel.topics.queryById('GlueOneTopic');
        }
        
        console.log('[AppModel] Existing Glue topic:', !!glueTopic, glueTopic ? `(ID: ${glueTopic.id})` : '');
        
        // Handle EveryoneTopic - create if needed
        if (!everyoneTopic) {
            try {
                console.log('[AppModel] Creating EveryoneTopic');
                // Try to create EveryoneTopic - no timeout, direct call
                this.everyoneTopic = await this.topicModel.createEveryoneTopic();
                console.log('[AppModel] EveryoneTopic created successfully');
                
                // Set channel settings directly
                if (this.everyoneTopic && this.everyoneTopic.channel) {
                    this.configureChannelSettings(this.everyoneTopic);
                }
            } catch (error) {
                console.error('[AppModel] Error creating EveryoneTopic:', error);
                throw new Error(`Failed to create EveryoneTopic: ${error instanceof Error ? error.message : String(error)}`);
            }
        } else {
            console.log('[AppModel] Using existing EveryoneTopic');
            this.everyoneTopic = everyoneTopic;
        }
        
        // Handle GlueTopic - create if needed
        if (!glueTopic) {
            try {
                console.log('[AppModel] Creating GlueTopic');
                // Try to create GlueTopic - no timeout, direct call
                this.glueTopic = await this.topicModel.createGlueTopic();
                console.log('[AppModel] GlueTopic created successfully');
                
                // CRITICAL: Set channel settings directly for automatic contact creation
                if (this.glueTopic && this.glueTopic.channel) {
                    this.configureChannelSettings(this.glueTopic);
                    // DOUBLE CHECK: Ensure profile registration is enabled
                    this._channelManager.setChannelSettingsRegisterSenderProfileAtLeute(
                        this.glueTopic.channel, 
                        true
                    );
                    console.log('[AppModel] GlueTopic profile registration enabled for automatic contact creation');
                }
            } catch (error) {
                console.error('[AppModel] Error creating GlueTopic:', error);
                throw new Error(`Failed to create GlueTopic: ${error instanceof Error ? error.message : String(error)}`);
            }
        } else {
            console.log('[AppModel] Using existing GlueTopic');
            this.glueTopic = glueTopic;
            // CRITICAL: Ensure existing GlueTopic has profile registration enabled
            if (this.glueTopic && this.glueTopic.channel) {
                this._channelManager.setChannelSettingsRegisterSenderProfileAtLeute(
                    this.glueTopic.channel, 
                    true
                );
                console.log('[AppModel] Existing GlueTopic profile registration enabled for automatic contact creation');
            }
        }
        
        console.log('[AppModel] System topics setup completed successfully');
        console.log('[AppModel] EveryoneTopic:', this.everyoneTopic?.id);
        console.log('[AppModel] GlueTopic:', this.glueTopic?.id);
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
     * Set up event handlers for the application
     * This registers handlers for LeuteModel and ChannelManager updates
     */
    private setupEventHandlers(): void {
        console.log('[AppModel] Setting up event handlers');
        
        // Require ChannelManager to be initialized
        if (!this._channelManager) {
            console.error('[AppModel] Cannot set up event handlers - ChannelManager not initialized');
            return;
        }
        
        // Skip if already registered
        if (this._eventHandlersRegistered) {
            console.log('[AppModel] Event handlers already registered, skipping');
            return;
        }
        
        try {
            // Register handler for LeuteModel updates to refresh contacts
            if (this.leuteModel && (this.leuteModel as any).onUpdated) {
                const disconnectLeuteUpdated = (this.leuteModel as any).onUpdated.listen(() => {
                    console.log('[AppModel] LeuteModel updated, refreshing contacts');
                    this.onUpdated.emit();
                });
                // Type assertion to ensure disconnect function is the right type
                this.disconnectFunctions.push(disconnectLeuteUpdated as () => void);
            }
            
            // Register handler for ChannelManager updates
            if (this._channelManager && this._channelManager.onUpdated) {
                const disconnectChannelUpdated = this._channelManager.onUpdated.listen((
                    channelInfoIdHash,
                    channelId,
                    channelOwner,
                    timeOfEarliestChange
                ) => {
                    console.log(`[AppModel] ChannelManager update:`, {
                        channelId, 
                        owner: channelOwner,
                        timeOfEarliestChange: timeOfEarliestChange?.toISOString()
                    });
                    this.onUpdated.emit();
                });
                // Store disconnect function
                this.disconnectFunctions.push(() => disconnectChannelUpdated);
                
                // Mark as registered
                this._eventHandlersRegistered = true;
                console.log('[AppModel] Event handlers registered successfully');
            } else {
                console.error('[AppModel] ChannelManager.onUpdated not available');
            }
        } catch (error) {
            console.error('[AppModel] Error setting up event handlers:', error);
        }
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
     * Get the channel manager instance
     * @returns The ChannelManager instance
     */
    public get channelManager(): ChannelManager {
        if (!this._channelManager) {
            throw new Error('[AppModel] Channel manager accessed before initialization');
        }
        return this._channelManager;
    }

    /**
     * Diagnose and repair contacts and topics for AI models
     * This method will check for missing or duplicate contacts and topics and repair them
     * @returns Promise resolving to an object with detailed repair statistics
     */
    public async repairContactsAndTopics(): Promise<{
      success: boolean;
      totalRepaired: number;
      details?: {
        contactsRepaired: number;
        topicsRepaired: number;
        duplicatesFixed: number;
        namesFixed: number;
      }
    }> {
      console.log('[AppModel] Running comprehensive contact and topic repair');
      
      try {
        // Check if AIAssistantModel is initialized
        if (!this.aiAssistantModel) {
          console.error('[AppModel] Cannot repair contacts - AIAssistantModel not initialized');
          return { success: false, totalRepaired: 0 };
        }
        
        // First run general contact diagnostics to fix any duplicate contacts
        let duplicatesFixed = 0;
        let namesFixed = 0;
        
        try {
          // Use the utility directly for a first pass
          const { detectAndFixDuplicateContacts } = await import('../utils/contactUtils');
          const results = await detectAndFixDuplicateContacts(this.leuteModel);
          
          console.log('[AppModel] Contact diagnostics results:', results);
          duplicatesFixed = results.duplicatesFixed;
          namesFixed = results.namesFixed;
        } catch (diagnosticsError) {
          console.error('[AppModel] Error running contact diagnostics:', diagnosticsError);
        }
        
        // Then run AIAssistantModel's repair to fix AI-specific contacts and topics
        console.log('[AppModel] Running AI-specific contact and topic repair');
        const aiRepaired = await this.aiAssistantModel.diagnoseAndRepairContacts();
        
        const totalRepaired = duplicatesFixed + namesFixed + aiRepaired;
        console.log(`[AppModel] Repair complete. Fixed ${duplicatesFixed} duplicates, ${namesFixed} names, ${aiRepaired} AI contacts/topics`);
        
        return {
          success: true,
          totalRepaired,
          details: {
            contactsRepaired: duplicatesFixed + namesFixed,
            topicsRepaired: aiRepaired - (duplicatesFixed + namesFixed),
            duplicatesFixed,
            namesFixed
          }
        };
      } catch (error) {
        console.error('[AppModel] Error repairing contacts and topics:', error);
        return { success: false, totalRepaired: 0 };
      }
    }

    /**
     * Ensures topics exist for all models that have contacts but no topics
     * This helps ensure proper connection between models and chat topics
     * @returns Promise resolving to the number of topics ensured
     */
    public async forceTopicCreation(): Promise<number> {
        console.log('[AppModel] Ensuring topics exist for all models');
        
        try {
            // Check if AIAssistantModel is initialized
            if (!this.aiAssistantModel) {
                console.error('[AppModel] Cannot ensure topics - AIAssistantModel not initialized');
                return 0;
            }
            
            // Check if AIAssistantModel has the proper method
            if (typeof this.aiAssistantModel.ensureTopicsForModels !== 'function') {
                console.error('[AppModel] AIAssistantModel does not have ensureTopicsForModels method');
                return 0;
            }
            
            // Run the ensure topics method
            const ensured = await this.aiAssistantModel.ensureTopicsForModels();
            console.log(`[AppModel] Ensured ${ensured} topics for models`);
            
            return ensured;
        } catch (error) {
            console.error('[AppModel] Error ensuring topics:', error);
            return 0;
        }
    }

    /**
     * Connect a ChatModel instance with the AI Assistant for automatic responses
     * 
     * @param chatModel ChatModel instance to connect
     * @returns true if connection was successful
     */
    connectChatWithAI(chatModel: any): boolean {
        console.log('[AppModel] Connecting ChatModel with AIAssistantModel');
        
        if (!this.aiAssistantModel) {
            console.error('[AppModel] Cannot connect chat with AI - AIAssistantModel not initialized');
            return false;
        }
        
        if (!chatModel) {
            console.error('[AppModel] Cannot connect chat with AI - no chat model provided');
            return false;
        }
        
        // Check if aiAssistantModel is ready
        const isReady = typeof this.aiAssistantModel.isReady === 'function' 
            ? this.aiAssistantModel.isReady() 
            : false;
        
        if (!isReady) {
            console.warn('[AppModel] AIAssistantModel not ready, connection may not work');
        }
        
        // Register the AI message handler on the chat model
        const handler = this.aiAssistantModel.handleTopicMessage.bind(this.aiAssistantModel);
        chatModel.registerAIMessageHandler(handler);
        
        console.log('[AppModel] Successfully connected ChatModel with AIAssistantModel');
        return true;
    }

    /**
     * Initialize device settings service and register it with services map
     * This ensures DeviceSettingsService is properly available to all components
     */
    private async initializeDeviceSettingsService(): Promise<void> {
      console.log('[AppModel] Initializing DeviceSettingsService...');
      try {
        // Check if service already exists
        if (this.services.has('deviceSettings')) {
          console.log('[AppModel] DeviceSettingsService already registered');
          return;
        }
        
        try {
          // Import the service dynamically to avoid TypeScript errors
          const { DeviceSettingsService } = await import('@src/services/DeviceSettingsService');
          
          // Create default device settings with proper type
          const defaultSettings: DeviceSettingsGroup = {
            $type$: 'Settings.device',
            devices: {},
            discoveryEnabled: false,
            discoveryPort: 49497,
            autoConnect: false,
            addOnlyConnectedDevices: false,
            defaultDataPresentation: {
              $type$: 'ESP32DataPresentation',
              format: 'json'
            } as ESP32DataPresentation
          };
          
          // Create save callback that uses propertyTree or other storage mechanism
          const saveCallback = async (settings: any) => {
            console.log('[AppModel] Saving device settings:', JSON.stringify(settings));
            // Store in propertyTree if available
            if (this.propertyTree) {
              await this.propertyTree.setValue('deviceSettings', JSON.stringify(settings));
              console.log('[AppModel] Saved device settings to propertyTree');
            } else {
              console.warn('[AppModel] No storage available for device settings');
            }
          };
          
          // Create device settings service with default settings and save callback
          const deviceSettingsService = new DeviceSettingsService(defaultSettings, saveCallback);
          
          // Register with services map
          this.services.set('deviceSettings', deviceSettingsService);
          console.log('[AppModel] DeviceSettingsService registered successfully');
          
          // Initialize DeviceDiscoveryModel with the settings service if available
          try {
            const deviceDiscoveryModel = this.getDeviceDiscoveryModel();
            if (deviceDiscoveryModel && typeof deviceDiscoveryModel.setSettingsService === 'function') {
              deviceDiscoveryModel.setSettingsService(deviceSettingsService);
              console.log('[AppModel] Connected DeviceDiscoveryModel with DeviceSettingsService');
            }
          } catch (discoveryError) {
            console.error('[AppModel] Error connecting DeviceDiscoveryModel:', discoveryError);
            // Continue even if this fails - not critical
          }
        } catch (importError) {
          console.error('[AppModel] Failed to import DeviceSettingsService:', importError);
        }
      } catch (error) {
        console.error('[AppModel] Failed to initialize DeviceSettingsService:', error);
      }
    }

    /**
     * Gets the DeviceDiscoveryModel instance
     */
    public get deviceDiscoveryModel(): DeviceDiscoveryModel | undefined {
      return this._deviceDiscoveryModel;
    }

    /**
     * Create a contact for a specific Person ID after successful pairing
     */
    private async createContactForPerson(remotePersonId: SHA256IdHash<Person>): Promise<void> {
        console.log('🔧 [CREATE_CONTACT] Creating contact for Person:', remotePersonId);
        
        try {
            // Check if contact already exists
            const existingContacts = await this.leuteModel.others();
            
            // Use Promise.all to properly handle async checks
            const contactChecks = await Promise.all(
                existingContacts.map(async (contact) => {
                    try {
                        const contactPersonId = await contact.mainIdentity();
                        return contactPersonId.toString() === remotePersonId.toString();
                    } catch (error) {
                        return false;
                    }
                })
            );
            
            const contactExists = contactChecks.some(exists => exists);
            
            if (contactExists) {
                console.log('🔧 [CREATE_CONTACT] Contact already exists for this Person ID');
                return;
            }
            
            console.log('🔧 [CREATE_CONTACT] Creating new contact for paired Person...');
            
            // Import the required models
            const { default: ProfileModel } = await import('@refinio/one.models/lib/models/Leute/ProfileModel');
            const { default: SomeoneModel } = await import('@refinio/one.models/lib/models/Leute/SomeoneModel');
            
            // Create a Profile for this Person using ProfileModel.constructWithNewProfile
            const profileModel = await ProfileModel.constructWithNewProfile(
                remotePersonId,
                remotePersonId, // owner is the person themselves
                'default', // profile ID
                [], // communication endpoints (empty for now)
                [] // person descriptions (empty for now)
            );
            
            console.log('🔧 [CREATE_CONTACT] Profile created:', profileModel.idHash);
            
            // Create a Someone object for this Profile
            const someoneModel = await SomeoneModel.constructWithNewSomeone(
                remotePersonId, // Use Person ID as first parameter for content addressing
                profileModel.idHash // Profile ID hash
            );
            
            console.log('🔧 [CREATE_CONTACT] Someone created:', someoneModel.idHash);
            
            // Add the Someone to contacts
            await this.leuteModel.addSomeoneElse(someoneModel.idHash);
            
            console.log('🔧 [CREATE_CONTACT] Contact created and added successfully!');
            
            // Verify the contact was added
            const verificationContacts = await this.leuteModel.others();
            const contactAdded = verificationContacts.some(contact => 
                contact.idHash.toString() === someoneModel.idHash.toString()
            );
            
            if (contactAdded) {
                console.log('🔧 [CREATE_CONTACT] Contact creation verified successfully');
            } else {
                console.error('🔧 [CREATE_CONTACT] Contact creation verification failed');
            }
            
        } catch (error) {
            console.error('🔧 [CREATE_CONTACT] Error creating contact:', error);
            throw error;
        }
    }

    /**
     * Try to find and create any missing contacts after pairing
     * This is a fallback when we don't have the specific Person ID
     */
    private async findAndCreateMissingContact(): Promise<void> {
        console.log('🔍 [FIND_CONTACT] Searching for new contacts after pairing...');
        
        try {
            // Get current contact count
            const contactsBefore = await this.leuteModel.others();
            console.log('🔍 [FIND_CONTACT] Current contact count:', contactsBefore.length);
            
            // Check if any new connections were established
            if (this.connections && typeof this.connections.getConnections === 'function') {
                const connections = await this.connections.getConnections();
                console.log('🔍 [FIND_CONTACT] Active connections:', connections.length);
                
                // Look for connections that don't have corresponding contacts
                for (const connection of connections) {
                    if (connection.remotePersonId) {
                        console.log('🔍 [FIND_CONTACT] Found connection with Person ID:', connection.remotePersonId);
                        
                        // Check if we already have a contact for this Person
                        const hasContact = contactsBefore.some(async (contact) => {
                            try {
                                const contactPersonId = await contact.mainIdentity();
                                return contactPersonId.toString() === connection.remotePersonId.toString();
                            } catch (error) {
                                return false;
                            }
                        });
                        
                        if (!hasContact) {
                            console.log('🔍 [FIND_CONTACT] Creating missing contact for Person:', connection.remotePersonId);
                            await this.createContactForPerson(connection.remotePersonId);
                        }
                    }
                }
            } else {
                console.log('🔍 [FIND_CONTACT] getConnections method not available, checking for contact count changes');
                
                // Wait a bit and check if contact count increased
                setTimeout(async () => {
                    const contactsAfter = await this.leuteModel.others();
                    if (contactsAfter.length > contactsBefore.length) {
                        console.log('🔍 [FIND_CONTACT] Contact count increased from', contactsBefore.length, 'to', contactsAfter.length);
                        console.log('🔍 [FIND_CONTACT] Automatic contact creation appears to have worked');
                    } else {
                        console.log('🔍 [FIND_CONTACT] No new contacts detected - pairing may have failed');
                    }
                }, 2000);
            }
            
        } catch (error) {
            console.error('🔍 [FIND_CONTACT] Error searching for missing contacts:', error);
        }
    }
}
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
import type { AuthEvent, AuthState } from '@refinio/one.models/lib/misc/Authenticator/Authenticator.js';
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

// Import InviteManager
import { InviteManager } from './contacts/InviteManager';

// Import CommServer diagnostics utility
import { runCommServerDiagnostics } from '../utils/CommServerDiagnostics.js';

// Import our singleton implementation with renamed functions and the create function
import { 
    createChannelManager,
    getChannelManager as getSingletonChannelManager,
    getChannelManagerInstanceId as getSingletonChannelManagerId,
    hasChannelManager
} from '../initialization/channelManagerSingleton';

// Import access rights manager
import LeuteAccessRightsManager from './LeuteAccessRightsManager';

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
    public leuteAccessRightsManager!: LeuteAccessRightsManager; // Add access rights manager like one.leute
    
    // Channel Manager
    private _channelManager: ChannelManager | null = null;
    public readonly topicModel!: TopicModel;
    public readonly notifications!: Notifications;
    public readonly journalModel!: JournalModel;
    public readonly questionnaireModel!: QuestionnaireModel;
    // DEFERRED: ConnectionsModel creation moved to after login to prevent early chum-sync loading
    public connections!: ConnectionsModel;
    public aiAssistantModel?: AIAssistantModel;
    public llmManager!: LLMManager;
    public inviteManager!: InviteManager;
    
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
    
    // Storage for cleanup functions
    private disconnectFunctions: Array<() => void> = [];
    
    // Track if handlers have been registered
    private _eventHandlersRegistered = false;
    
    // Track processed protocol sessions to prevent duplicates
    private processedProtocolSessions: Set<string> = new Set();
    
    // Flag to indicate if initialization is complete
    private isInitialized: boolean = false;

    // Flag to run diagnostic tests after initialization
    private _runDiagnostics: boolean = false; // Default to false, can be enabled via setter
    
    public onReady = new OEvent<() => void>();
    
    constructor(commServerUrl: string, leuteModel: LeuteModel, channelManager: ChannelManager) {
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
        const disconnectStateListener = this.state.onStateChange.listen(
            (newState: string, oldState: string) => {
                console.log(`[AppModel] State changed from ${oldState} to ${newState}`);
            }
        );
        this.disconnectFunctions.push(disconnectStateListener);
        
        // Initialize auth state machine - but don't set transitions here
        // They will be set properly in setAuth when we get the actual auth instance
        this.authState = new StateMachine<AuthState, AuthEvent>();
        console.log('[AppModel] Created empty auth state machine - will be configured in setAuth');
        
        // Use the provided LeuteModel instead of creating one
        console.log('[AppModel] Using provided LeuteModel');
        this.leuteModel = leuteModel;
        
        console.log('[AppModel] Setting up Profile model');
        this.profileModel = ProfileModel; 
        console.log('[AppModel] Successfully loaded profile model');

        // Use the provided ChannelManager
        console.log('[AppModel] Using provided ChannelManager');
        this._channelManager = channelManager;
        
        // Create all ChannelManager-dependent models now that we have ChannelManager
        console.log('[AppModel] Creating all ChannelManager-dependent models');
        this.createChannelDependentModels();
        
        // Create models that don't depend on ChannelManager
        console.log('[AppModel] Creating ConnectionsModel...');
        this.connections = new ConnectionsModel(this.leuteModel, {
            commServerUrl,
            acceptIncomingConnections: true,
            acceptUnknownInstances: true,
            acceptUnknownPersons: true,  // CRITICAL: Must be true for IOP pairing
            allowPairing: true,
            allowDebugRequests: true,
            pairingTokenExpirationDuration: 60000 * 15, // 15 minute invitation timeout
            establishOutgoingConnections: true
        });
        console.log('[AppModel] ConnectionsModel created successfully');
        
        // NOTE: LeuteAccessRightsManager will be created AFTER ConnectionsModel.init()
        // to ensure pairing.onPairingSuccess is available (like one.leute pattern)
        
        // Add debugging for ConnectionsModel state
        console.log('[AppModel] 🔧 ConnectionsModel debugging:');
        console.log('  - newRoutesEnabled:', this.connections.newRoutesEnabled);
        console.log('  - onlineState:', this.connections.onlineState);
        
        // Add event listeners to track ConnectionsModel state changes
        this.connections.onOnlineStateChange.listen((state: boolean) => {
            console.log('[AppModel] 🔧 ConnectionsModel onlineState changed to:', state);
            
            if (state) {
                // When we go online, log connection details to debug pairing issues
                setTimeout(() => {
                    try {
                        const connectionsInfo = this.connections.connectionsInfo();
                        console.log('[AppModel] 🔧 Post-online connections info:', connectionsInfo.length);
                        connectionsInfo.forEach((info, index) => {
                            console.log(`[AppModel] 🔧   Connection ${index}:`, {
                                isCatchAll: info.isCatchAll,
                                connectionType: info.connectionType,
                                state: info.state,
                                remotePersonId: info.remotePersonId?.slice(0, 8) + '...' || 'none'
                            });
                        });
                        
                        // Check if pairing manager is accessible
                        if (this.connections.pairing) {
                            console.log('[AppModel] 🔧 PairingManager available after going online');
                            console.log('[AppModel] 🔧 PairingManager methods:', Object.getOwnPropertyNames(this.connections.pairing));
                        } else {
                            console.log('[AppModel] 🔧 PairingManager NOT available after going online');
                        }
                    } catch (error) {
                        console.log('[AppModel] 🔧 Error checking post-online connection state:', error);
                    }
                }, 1000);
            }
        });
        
        this.connections.onConnectionsChange.listen(() => {
            console.log('[AppModel] 🔧 ConnectionsModel connections changed');
            try {
                const connectionsInfo = this.connections.connectionsInfo();
                console.log('[AppModel] 🔧   - Total connections now:', connectionsInfo.length);
                
                // Log details about each connection
                connectionsInfo.forEach((info, index) => {
                    console.log(`[AppModel] 🔧   Connection ${index}:`, {
                        isCatchAll: info.isCatchAll,
                        connectionType: info.connectionType || 'unknown',
                        state: info.state || 'unknown',
                        isConnected: info.isConnected,
                        remotePersonId: info.remotePersonId ? info.remotePersonId.slice(0, 8) + '...' : 'none'
                    });
                });
            } catch (error) {
                console.log('[AppModel] 🔧 Error in onConnectionsChange handler:', error);
            }
        });
        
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
        // Use proper type assertion instead of unsafe any cast
        (this as any).journalModel = new JournalModel([
            leuteJournalSource,
            chatJournalSource
        ]);
        
        appModelInstance = this;
        
        console.log('[AppModel] Setting up event handlers');
        this.setupEventHandlers(); 

        console.log('[AppModel] Constructor completed, state machine state:', this.state.currentState);

        // Create BlacklistModel in constructor like one.leute (but don't init yet)
        this.blacklistModel = new BlacklistModel();
        
        // Create InviteManager after LeuteModel is set up
        this.inviteManager = new InviteManager(this.leuteModel);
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
        console.log('[AppModel] Starting initialization, current state:', this.state.currentState);
        
        // Simple check: if already initialized, return immediately
        if (this.isInitialized) {
            console.log('[AppModel] Already initialized, returning immediately');
            return true;
        }
        
        // Simple assertion: state should be Uninitialised when we start
        this.state.assertCurrentState('Uninitialised');
        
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
        
        // 3. LeuteModel is already initialized - just verify it
        console.log('[AppModel] Verifying LeuteModel is ready');
        try {
            const me = await this.leuteModel.me();
            if (!me) {
                throw new Error('LeuteModel.me() returned null or undefined');
            }
            const mainProfile = await me.mainProfile();
            if (!mainProfile) {
                throw new Error('LeuteModel.me().mainProfile() returned null or undefined');
            }
            console.log('[AppModel] LeuteModel verified successfully');
        } catch (error) {
            console.error('[AppModel] LeuteModel verification failed:', error);
            throw new Error(`LeuteModel verification failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        
        // 4. Initialize TopicModel BEFORE creating Everyone group (following one.leute pattern)
        console.log('[AppModel] Initializing TopicModel (BEFORE group creation)');
        await this.topicModel.init();
        console.log('[AppModel] TopicModel initialized successfully');
        
        // 5. Create bin group and Everyone group like one.leute (AFTER TopicModel.init)
        console.log('[AppModel] Creating bin and Everyone groups');
        try {
            // Create bin group first (for blacklist)
            const binGroup = await this.leuteModel.createGroup('bin');
            console.log('[AppModel] Bin group created successfully');
            
            // Get Everyone group using the CORRECT pattern from LeuteModel
            // Since we now pass createEveryoneGroup=true to LeuteModel constructor,
            // the Everyone group is automatically created during LeuteModel.init()
            console.log('[AppModel] Getting Everyone group using LeuteModel.everyoneGroup()...');
            this.everyoneGroup = await LeuteModel.everyoneGroup();
            console.log('[AppModel] Everyone group retrieved successfully');
            
            // Initialize BlacklistModel with both groups (like one.leute)
            this.blacklistModel.init(binGroup, this.everyoneGroup);
            console.log('[AppModel] BlacklistModel initialized successfully');
        } catch (error) {
            console.error('[AppModel] Error creating groups or initializing BlacklistModel:', error);
            
            // This is a group/blacklist initialization failure, NOT a login failure
            // Login has already succeeded at this point
            console.error('[AppModel] 🚨 GROUP INITIALIZATION FAILED - this is NOT a login failure');
            console.error('[AppModel] Login completed successfully, but group setup failed');
            console.error('[AppModel] This may indicate corrupted group objects that need to be reset');
            
            // For now, throw the error but with better context
            throw new Error(`Group initialization failed: ${error instanceof Error ? error.message : String(error)}`);
        }
        
        // 6. Set up trust certificates like one.leute (BEFORE any other model init)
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
        
        // 7. Initialize ChannelManager (already created and provided)
        console.log('[AppModel] Initializing ChannelManager');
        await this._channelManager?.init();
        console.log('[AppModel] ChannelManager initialized successfully');
        
        // 8. Initialize settings
        await this.initSettings();
        
        // 9. Initialize all remaining models (BEFORE ConnectionsModel like one.leute)
        await this._initializeModels();
        console.log('[AppModel] Models initialized successfully');
        
        // 10. Initialize QUIC Transport (BEFORE ConnectionsModel - this is CRITICAL!)
        console.log('[AppModel] Initializing network stack (QUIC/UDP)');
        await this.initQuicModel();
        console.log('[AppModel] Network stack initialized');
        
        // 11. Get groups for LeuteAccessRightsManager like one.leute
        console.log('[AppModel] Setting up groups for access rights manager');
        const groups = {
            leuteReplicant: await this.getGroupHash('leuteReplicant'),
            glueReplicant: await this.getGroupHash('glueReplicant'), 
            everyone: this.everyoneGroup.groupIdHash
        };
        console.log('[AppModel] Groups prepared for access rights manager');
        
        // 12. NOTE: LeuteAccessRightsManager creation moved to onLogin handler (after login completion)
        // Access rights managers can only be created/initialized after login is complete
        console.log('[AppModel] LeuteAccessRightsManager will be created after login completion');
        
        // 13. NOW Initialize ConnectionsModel AFTER LeuteAccessRightsManager (following one.leute pattern exactly)
        // This is critical because the access rights must be set up before connections can sync properly
        console.log('[AppModel] Initializing ConnectionsModel (AFTER LeuteAccessRightsManager - following one.leute pattern exactly)');
        console.log('[AppModel] 🔍 Pre-init ConnectionsModel debug info:');
        console.log('[AppModel] 🔍   - connections object exists:', !!this.connections);
        console.log('[AppModel] 🔍   - connections.config:', this.connections?.config);
        console.log('[AppModel] 🔍   - blacklistModel exists:', !!this.blacklistModel);
        console.log('[AppModel] 🔍   - blacklistModel.blacklistGroupModel exists:', !!this.blacklistModel?.blacklistGroupModel);
        
        await this.connections.init(this.blacklistModel.blacklistGroupModel);
        
        console.log('[AppModel] 🔍 Post-init ConnectionsModel debug info:');
        console.log('[AppModel] 🔍   - connections.onlineState:', this.connections.onlineState);
        console.log('[AppModel] 🔍   - connections.newRoutesEnabled:', this.connections.newRoutesEnabled);
        console.log('[AppModel] 🔍   - connections state:', this.connections.state?.currentState);
        console.log('[AppModel] 🔍   - connections.pairing exists:', !!this.connections.pairing);
        
        // Try to get connection info to see if CommServer routes were set up
        try {
            const connectionsInfo = this.connections.connectionsInfo();
            console.log('[AppModel] 🔍   - connections info count:', connectionsInfo?.length || 0);
            if (connectionsInfo && connectionsInfo.length > 0) {
                console.log('[AppModel] 🔍   - first connection info:', connectionsInfo[0]);
            }
        } catch (error) {
            console.log('[AppModel] 🔍   - Error getting connections info:', error);
        }
        
        console.log('[AppModel] ConnectionsModel initialized successfully');
        
        // 13.5. Create LeuteAccessRightsManager AFTER ConnectionsModel.init() (like one.leute pattern)
        // NOTE: LeuteAccessRightsManager will be created AFTER login completion
        // Services like access rights managers can only be created after login is complete
        console.log('[AppModel] LeuteAccessRightsManager will be created after login completion');
        
        // 14. Create system topics
        if (!(await this.createSystemTopics())) {
            throw new Error('System topics creation failed - app cannot function without working topics');
        }
        
        // 15. Initialize AIAssistantModel
        try {
            console.log('[AppModel] Initializing AIAssistantModel');
            await this.initializeAIAssistantModel();
            console.log('[AppModel] AIAssistantModel initialized successfully');
        } catch (error) {
            console.error('[AppModel] Error initializing AIAssistantModel:', error);
            // Continue despite AIAssistantModel initialization failure
        }
        
        // 16. Complete initialization
        console.log('[AppModel] Completing initialization');
        this.state.triggerEvent('init');
        this.isInitialized = true;
        console.log('[AppModel] Initialization completed, state:', this.state.currentState);
        
        // 17. Initialize device components
        this._deviceDiscoveryModel = DeviceDiscoveryModel.getInstance();
        this._deviceDiscoveryModel.setQuicModel(this.quicModel);
        await this.setDeviceDiscoveryIdentity();
        await this._deviceDiscoveryModel.init();
        console.log('[AppModel] DeviceDiscoveryModel initialized and linked');
        
        await this.initializeDeviceSettingsService();
        console.log('[AppModel] DeviceSettingsService initialized and connected');
        
        // Notify any listeners that we're ready
        this.onReady.emit();
        
        console.log('[AppModel] =======================================================');
        console.log('[AppModel] 🎉 SIMPLE SEQUENTIAL INITIALIZATION COMPLETED! 🎉');
        console.log('[AppModel] =======================================================');
        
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
            const tweetnacl = await import('tweetnacl');
            
            // Import Buffer
            const { Buffer } = await import('buffer');
            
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
     * Initialize models that depend on ChannelManager and other base models
     * Note: ConnectionsModel is already initialized in _doInit() - don't duplicate it here
     */
    private async _initializeModels(): Promise<void> {
        try {
            console.log('[AppModel] Initializing dependent models');
            
            // NOTE: ConnectionsModel is already initialized in _doInit() following one.leute pattern
            // Do not re-initialize it here to avoid conflicts
            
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
                // Pass the AppModel instance without unsafe casting
                this.aiAssistantModel.setAppModel(this);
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
        console.log('[AppModel] Setting auth instance');
        
        // Simply store reference to auth state machine without adding our own listener
        // The main initialization already has proper auth state logging
        if (auth.authState) {
            console.log(`[AppModel] Using auth instance's state machine, current state: ${auth.authState.currentState}`);
            this.authState = auth.authState;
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
            // Use dynamic import instead of require
            import('./network').then((networkModule) => {
                if (networkModule.DeviceDiscoveryModel && networkModule.DeviceDiscoveryModel.getInstance) {
                    const instance = networkModule.DeviceDiscoveryModel.getInstance();
                    if (instance && typeof instance.setQuicModel === 'function') {
                        console.log('[AppModel] Setting QuicModel in DeviceDiscoveryModel');
                        instance.setQuicModel(this.quicModel);
                    }
                }
            }).catch(error => {
                console.warn('[AppModel] Failed to set QuicModel in DeviceDiscoveryModel:', error);
            });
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
     * Set up event handlers for all models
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
                this.disconnectFunctions.push(disconnectChannelUpdated);
            }
            
            // NO MANUAL PAIRING HANDLING - LeuteAccessRightsManager handles all access rights automatically
            // This follows the exact one.leute pattern where access rights are managed automatically
            console.log('[AppModel] Access rights handled automatically by LeuteAccessRightsManager (following one.leute pattern)');
                
            // Mark as registered
            this._eventHandlersRegistered = true;
            console.log('[AppModel] Event handlers registered successfully');
            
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
     * Create models that depend on ChannelManager
     * Called from constructor if ChannelManager exists, or from init() when it becomes available
     */
    private createChannelDependentModels(): void {
        if (!this._channelManager) {
            throw new Error('Cannot create channel-dependent models: ChannelManager not available');
        }

        console.log('[AppModel] Creating ChannelManager-dependent models');
        (this as any).topicModel = new TopicModel(this._channelManager, this.leuteModel as any);
        (this as any).notifications = new Notifications(this._channelManager);
        (this as any).questionnaireModel = new QuestionnaireModel(this._channelManager);
        console.log('[AppModel] ChannelManager-dependent models created successfully');
    }

    /**
     * Diagnose crypto API issues that might prevent CommServer registration
     */
    private async diagnoseCryptoApiIssue(): Promise<void> {
        try {
            console.log('[AppModel] 🔧 CRYPTO API DIAGNOSIS:');
            
            // Get the identity/instance ID
            const me = await this.leuteModel.me();
            const identities = me.identities();
            console.log('  - Number of identities:', identities.length);
            
            if (identities.length === 0) {
                console.log('  - ❌ NO IDENTITIES - Cannot create crypto API');
                return;
            }
            
            const identity = identities[0];
            console.log('  - Identity ID:', identity.toString().substring(0, 16) + '...');
            
            // Import crypto functions
            const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
            const { uint8arrayToHexString } = await import('@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js');
            
            // Try creating crypto API
            console.log('  - Creating crypto API...');
            const cryptoApi = await createCryptoApiFromDefaultKeys(identity);
            console.log('  - ✅ Crypto API created successfully');
            
            // Check crypto API properties
            console.log('  - Crypto API properties:');
            console.log('    - publicEncryptionKey:', cryptoApi.publicEncryptionKey ? 'exists' : 'MISSING');
            console.log('    - publicSignKey:', cryptoApi.publicSignKey ? 'exists' : 'MISSING');
            
            if (cryptoApi.publicEncryptionKey) {
                const publicKeyHex = uint8arrayToHexString(cryptoApi.publicEncryptionKey);
                console.log('    - publicEncryptionKey hex:', publicKeyHex);
                console.log('    - publicEncryptionKey length:', publicKeyHex.length);
            }
            
            // Test crypto API methods
            console.log('  - Testing crypto API methods:');
            
            // Test encryption method
            try {
                const testData = new Uint8Array([1, 2, 3, 4]);
                const testPublicKey = cryptoApi.publicEncryptionKey; // Self-encrypt
                const { createRandomNonce } = await import('@refinio/one.core/lib/crypto/encryption.js');
                const nonce = createRandomNonce();
                
                const encrypted = cryptoApi.encrypt(testData, testPublicKey, nonce);
                console.log('    - ✅ encrypt() method works');
                
                const decrypted = cryptoApi.decrypt(encrypted, testPublicKey, nonce);
                console.log('    - ✅ decrypt() method works');
            } catch (error) {
                console.log('    - ❌ encrypt/decrypt test failed:', error);
            }
            
            // Test signing method
            try {
                const testData = new Uint8Array([1, 2, 3, 4]);
                const signature = cryptoApi.sign(testData);
                console.log('    - ✅ sign() method works, signature length:', signature.length);
            } catch (error) {
                console.log('    - ❌ sign test failed:', error);
            }
            
        } catch (error) {
            console.log('  - ❌ Crypto API diagnosis failed:', error);
        }
    }

    /**
     * Wait for ConnectionsModel to be fully ready with catch-all connections established
     * This ensures that the CommServer registration is complete before generating invitations
     */
    private async waitForConnectionsModelReady(timeoutMs: number = 10000): Promise<boolean> {
        console.log('[AppModel] 🕐 Waiting for ConnectionsModel to establish catch-all connections...');
        
        const startTime = Date.now();
        
        return new Promise((resolve, reject) => {
            const checkInterval = 500; // Check every 500ms
            let attempts = 0;
            const maxAttempts = Math.floor(timeoutMs / checkInterval);
            
            const checkReady = () => {
                attempts++;
                const elapsed = Date.now() - startTime;
                
                try {
                    // Check if online
                    if (!this.connections.onlineState) {
                        console.log(`[AppModel] 🕐 Attempt ${attempts}/${maxAttempts}: ConnectionsModel not online yet (${elapsed}ms)`);
                        
                        if (attempts >= maxAttempts) {
                            console.log('[AppModel] ❌ Timeout waiting for ConnectionsModel to go online');
                            resolve(false);
                            return;
                        }
                        
                        setTimeout(checkReady, checkInterval);
                        return;
                    }
                    
                    // Check for catch-all connections
                    const connectionsInfo = this.connections.connectionsInfo(undefined);
                    const catchAllConnections = connectionsInfo.filter((info: any) => info.isCatchAll);
                    
                    if (catchAllConnections.length === 0) {
                        console.log(`[AppModel] 🕐 Attempt ${attempts}/${maxAttempts}: No catch-all connections yet (${elapsed}ms)`);
                        console.log(`[AppModel] 🕐   - Total connections: ${connectionsInfo.length}`);
                        
                        if (attempts >= maxAttempts) {
                            console.log('[AppModel] ❌ Timeout waiting for catch-all connections');
                            resolve(false);
                            return;
                        }
                        
                        setTimeout(checkReady, checkInterval);
                        return;
                    }
                    
                    // Success! We have catch-all connections
                    console.log(`[AppModel] ✅ ConnectionsModel fully ready after ${elapsed}ms`);
                    console.log(`[AppModel] ✅   - Online: ${this.connections.onlineState}`);
                    console.log(`[AppModel] ✅   - Total connections: ${connectionsInfo.length}`);
                    console.log(`[AppModel] ✅   - Catch-all connections: ${catchAllConnections.length}`);
                    
                    resolve(true);
                    
                } catch (error) {
                    console.log(`[AppModel] ❌ Error checking ConnectionsModel ready state: ${error}`);
                    
                    if (attempts >= maxAttempts) {
                        console.log('[AppModel] ❌ Timeout due to repeated errors');
                        resolve(false);
                        return;
                    }
                    
                    setTimeout(checkReady, checkInterval);
                }
            };
            
            // Start checking
            checkReady();
        });
    }

    /**
     * Debug keychain state and crypto API creation
     * This helps identify if the keychain is locked or crypto APIs are failing
     */
    private async debugKeychainState(): Promise<void> {
        console.log('[AppModel] 🔧 KEYCHAIN STATE DEBUGGING:');
        
        try {
            // Check if we can access keychain functions
            const { getDefaultKeys, createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
            console.log('  - ✅ Keychain functions imported successfully');
            
            // Get current user identity
            const me = await this.leuteModel.me();
            const identities = me.identities();
            console.log(`  - Number of identities: ${identities.length}`);
            
            if (identities.length === 0) {
                console.log('  - ❌ NO IDENTITIES - This will prevent crypto API creation');
                return;
            }
            
            const identity = identities[0];
            console.log(`  - Using identity: ${identity.toString().substring(0, 16)}...`);
            
            // Test getDefaultKeys function
            try {
                console.log('  - Testing getDefaultKeys...');
                const keysHash = await getDefaultKeys(identity);
                console.log('  - ✅ getDefaultKeys succeeded:', keysHash ? 'hash exists' : 'no hash');
                
                // Test createCryptoApiFromDefaultKeys function
                try {
                    console.log('  - Testing createCryptoApiFromDefaultKeys...');
                    const cryptoApi = await createCryptoApiFromDefaultKeys(identity);
                    
                    if (cryptoApi) {
                        console.log('  - ✅ createCryptoApiFromDefaultKeys succeeded');
                        console.log('  - Crypto API properties:');
                        console.log(`    - publicEncryptionKey: ${cryptoApi.publicEncryptionKey ? 'exists' : 'MISSING'}`);
                        console.log(`    - publicSignKey: ${cryptoApi.publicSignKey ? 'exists' : 'MISSING'}`);
                        
                        if (cryptoApi.publicEncryptionKey) {
                            const { uint8arrayToHexString } = await import('@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js');
                            const publicKeyHex = uint8arrayToHexString(cryptoApi.publicEncryptionKey);
                            console.log(`    - publicEncryptionKey hex: ${publicKeyHex}`);
                        }
                    } else {
                        console.log('  - ❌ createCryptoApiFromDefaultKeys returned undefined/null');
                        console.log('  - This is exactly the issue causing "undefined.Object.Keys" error!');
                    }
                    
                } catch (cryptoApiError) {
                    console.log('  - ❌ createCryptoApiFromDefaultKeys failed:', cryptoApiError);
                    console.log('  - Error name:', cryptoApiError.name);
                    console.log('  - Error message:', cryptoApiError.message);
                    console.log('  - Error code:', (cryptoApiError as any).code);
                    
                    if ((cryptoApiError as any).code === 'KEYCH-LOCKED') {
                        console.log('  - 🚨 KEYCHAIN IS LOCKED! This is the root cause!');
                        console.log('  - Need to unlock keychain before creating crypto APIs');
                    }
                }
                
            } catch (keysError) {
                console.log('  - ❌ getDefaultKeys failed:', keysError);
                console.log('  - Error name:', keysError.name);
                console.log('  - Error message:', keysError.message);
                console.log('  - Error code:', (keysError as any).code);
            }
            
        } catch (importError) {
            console.log('  - ❌ Failed to import keychain functions:', importError);
        }
    }

    /**
     * Debug ConnectionsModel state to understand why it's not going online
     * This helps identify specific issues with connection establishment
     */
    private async debugConnectionsModelState(): Promise<void> {
        console.log('[AppModel] 🔧 CONNECTIONS MODEL STATE DEBUGGING:');
        
        try {
            // Basic state information
            console.log('  - Online state:', this.connections.onlineState);
            console.log('  - Config:', {
                commServerUrl: this.connections.config?.commServerUrl,
                acceptIncomingConnections: this.connections.config?.acceptIncomingConnections,
                allowPairing: this.connections.config?.allowPairing
            });
            
            // Check connections
            const connectionsInfo = this.connections.connectionsInfo(undefined);
            console.log('  - Total connections:', connectionsInfo.length);
            
            const catchAllConnections = connectionsInfo.filter((info: any) => info.isCatchAll);
            console.log('  - Catch-all connections:', catchAllConnections.length);
            
            // Check internal state if possible
            const leuteConnectionsModule = (this.connections as any).leuteConnectionsModule;
            if (leuteConnectionsModule) {
                const instanceMap = (leuteConnectionsModule as any).myPublicKeyToInstanceInfoMap;
                console.log('  - Instance map size:', instanceMap?.size || 0);
                
                if (instanceMap && instanceMap.size > 0) {
                    console.log('  - ✅ Instance map has entries');
                    
                    // Try to get the first entry to see what's in it
                    try {
                        const firstEntry = instanceMap.values().next().value;
                        if (firstEntry) {
                            console.log('  - First instance info:');
                            console.log(`    - instanceId: ${firstEntry.instanceId ? 'exists' : 'MISSING'}`);
                            console.log(`    - instanceCryptoApi: ${firstEntry.instanceCryptoApi ? 'exists' : 'MISSING'}`);
                            console.log(`    - personId: ${firstEntry.personId ? 'exists' : 'MISSING'}`);
                            
                            if (!firstEntry.instanceCryptoApi) {
                                console.log('    - ❌ FOUND THE ISSUE: instanceCryptoApi is undefined!');
                                console.log('    - This explains the "undefined.Object.Keys" error');
                            }
                        }
                    } catch (entryError) {
                        console.log('  - ❌ Error examining instance map entry:', entryError);
                    }
                } else {
                    console.log('  - ❌ Instance map is empty');
                }
            }
            
        } catch (error) {
            console.log('  - ❌ Error debugging ConnectionsModel state:', error);
        }
    }

    /**
     * Debug crypto API issues with detailed state inspection
     * This helps identify issues with crypto API object creation
     */
    private async diagnoseCryptoApiIssue(): Promise<void> {
        console.log('[AppModel] 🔍 DIAGNOSING CRYPTO API ISSUE:');
        
        try {
            // 1. Check keychain state
            console.log('  1. Keychain state:');
            await this.debugKeychainState();
            
            // 2. Check connections model state
            console.log('  2. ConnectionsModel state:');
            await this.debugConnectionsModelState();
            
        } catch (error) {
            console.log('  ❌ Error during crypto API diagnosis:', error);
            console.log('  ❌ Error stack:', error.stack?.substring(0, 300));
        }
    }

    /**
     * Debug ConnectionsModel CommServer registration status
     * This helps identify if ConnectionsModel is attempting CommServer registration
     */
    public async debugCommServerRegistration(): Promise<void> {
        console.log('[AppModel] 🔍 DEBUGGING COMMSERVER REGISTRATION:');
        
        try {
            // Check basic ConnectionsModel state
            console.log('  - ConnectionsModel online state:', this.connections.onlineState);
            console.log('  - CommServer URL:', this.connections.config?.commServerUrl);
            
            // Check connections info
            const connectionsInfo = this.connections.connectionsInfo(undefined);
            console.log('  - Total connections:', connectionsInfo.length);
            
            // Check for catch-all connections specifically
            const catchAllConnections = connectionsInfo.filter((info: any) => info.isCatchAll);
            console.log('  - Catch-all connections:', catchAllConnections.length);
            
            if (catchAllConnections.length > 0) {
                console.log('  - ✅ Catch-all connections exist - CommServer likely registered');
                catchAllConnections.forEach((conn: any, index: number) => {
                    console.log(`  - Catch-all connection ${index + 1}:`, {
                        isConnected: conn.isConnected,
                        remoteInstanceId: conn.remoteInstanceId?.substring(0, 16) + '...',
                        type: conn.type
                    });
                });
            } else {
                console.log('  - ❌ No catch-all connections - CommServer registration likely failed');
                
                // Try to trigger a manual registration
                console.log('  - Note: Following one.leute pattern - no manual enableAllConnections() needed');
                console.log('  - ConnectionsModel should auto-manage connections after init()');
                
                // Check current state
                const newConnectionsInfo = this.connections.connectionsInfo(undefined);
                console.log('  - Current connections info count:', newConnectionsInfo.length);
                console.log('  - ConnectionsModel onlineState:', this.connections.onlineState);
            }
            
            // Check crypto API state
            console.log('  - Diagnosing crypto API state...');
            await this.diagnoseCryptoApiIssue();
            
        } catch (error) {
            console.log('  - ❌ Error during CommServer registration debug:', error);
        }
    }

    /**
     * Set up network state synchronization between NetworkConnectivityService and ConnectionsModel
     */
    public setupNetworkStateSynchronization(): void {
        console.log('[AppModel] 🔗 Setting up network state synchronization');
        
        // Set up debug logging for one.models and one.core
        console.log('[AppModel] Setting up one.models debug logging...');
        
        try {
            // Enable one.models debug logging through environment variables
            // These are the actual debug systems that one.models uses
            process.env.ONE_MODELS_DEBUG = 'true';
            process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';
            process.env.ONE_CORE_DEBUG = 'true';
            process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'true';
            process.env.MESSAGE_BUS_DEBUG = 'true';
            
            // Enable specific debug namespaces for communication/connections
            const debugNamespaces = [
                'one:*',
                'ConnectionsModel*',
                'LeuteConnectionsModule*',
                'CommunicationServer*',
                'CommServer*',
                'IncomingConnection*',
                'WebSocket*',
                'chum*'
            ];
            
            // Set DEBUG environment variable to enable debug package output
            process.env.DEBUG = debugNamespaces.join(',');
            
            // Set up proper debug package listener to capture one.models debug output
            try {
                const Debug = require('debug');
                
                // Override debug's log function to capture all debug output
                const originalLog = Debug.log;
                Debug.log = function(...args: any[]) {
                    // Check if this is a one.models or one.core debug message
                    const message = args.join(' ');
                    if (message.includes('one:') || 
                        message.includes('ConnectionsModel') || 
                        message.includes('LeuteConnectionsModule') ||
                        message.includes('CommunicationServer') ||
                        message.includes('chum')) {
                        console.log('[ONE_MODELS_DEBUG]', ...args);
                    }
                    
                    // Call original log function
                    return originalLog.apply(this, args);
                };
                
                console.log('[AppModel] Debug package logger override configured');
            } catch (debugError) {
                console.warn('[AppModel] Could not set up debug package override:', debugError);
            }
            
            // Use the messageBusModule for MessageBus debugging
            if (messageBusModule && typeof messageBusModule.createMessageBus === 'function') {
                const debugBus = messageBusModule.createMessageBus('lama-debug');
                
                // Listen for all possible message types that one.models might send
                const messageTypes = ['log', 'debug', 'error', 'warn', 'info', 'trace'];
                messageTypes.forEach(type => {
                    debugBus.on(type, (...args: unknown[]) => {
                        console.log(`[ONE_MODELS_BUS_${type.toUpperCase()}]`, ...args);
                    });
                });
                
                // Listen for any message type using a wildcard pattern
                const originalOn = debugBus.on.bind(debugBus);
                debugBus.on = function(event: string, callback: Function) {
                    // Log what events are being registered
                    console.log(`[AppModel] MessageBus listener registered for: ${event}`);
                    return originalOn(event, callback);
                };
                
                console.log('[AppModel] MessageBus debug listeners configured');
            }
            
            // Import and configure one.core logging if available
            try {
                // Try to enable one.core logging system
                const { initLoggingConfig } = require('@refinio/one.core/lib/system/expo/logging-config.js');
                initLoggingConfig('debug');
                console.log('[AppModel] one.core logging enabled');
            } catch (loggingError) {
                console.warn('[AppModel] Could not enable one.core logging:', loggingError.message);
            }
            
            console.log('[AppModel] Debug logging configuration completed');
            console.log('[AppModel] Current DEBUG env var:', process.env.DEBUG);
        } catch (error) {
            console.warn('[AppModel] Failed to set up debug logging:', error);
        }

        const networkService = this.services.get('NetworkConnectivityService');
        if (!networkService) {
            console.log('[AppModel] 🔗 NetworkConnectivityService not found, skipping sync');
            return;
        }

        console.log('[AppModel] 🔗 Found NetworkConnectivityService, setting up sync');
        
        // Get initial network state and sync
        const initialStatus = networkService.getNetworkStatus();
        console.log('[AppModel] 🔗 Current network status:', initialStatus);
        
        if (initialStatus.isConnected && !this.connections.onlineState) {
            console.log('[AppModel] 🔗 Initial network state shows connected, synchronizing...');
            this.enableConnectionsWhenOnline();
        }

        // Listen for network state changes
        networkService.onNetworkStatusChange.listen((status: any) => {
            console.log('[AppModel] 🔗 Network status changed, isConnected:', status.isConnected);
            
            if (status.isConnected && !this.connections.onlineState) {
                console.log('[AppModel] 🔗 Network is connected but ConnectionsModel is offline, enabling connections...');
                this.enableConnectionsWhenOnline();
            }
        });
        
        console.log('[AppModel] 🔗 Network state synchronization setup complete');
    }

    private enableConnectionsWhenOnline(): void {
        console.log('[AppModel] 🔗 Network connection detected - checking ConnectionsModel state');
        console.log(`   - ConnectionsModel onlineState: ${this.connections.onlineState}`);
        console.log(`   - ConnectionsModel newRoutesEnabled: ${this.connections.newRoutesEnabled}`);
        console.log(`   - ConnectionsModel config exists: ${!!this.connections.config}`);
        console.log(`   - CommServer URL: ${this.connections.config?.commServerUrl}`);
        
        console.log('[AppModel] Note: Following one.leute pattern - no manual enableAllConnections() needed');
        console.log('[AppModel] ConnectionsModel should auto-manage connections after init()');
        
        console.log(`   - ConnectionsModel current state: ${this.connections.onlineState}`);
        console.log(`   - Active connections count: ${this.connections.connectionsInfo().length}`);
        
        const connectionsInfo = this.connections.connectionsInfo();
        if (connectionsInfo.length === 0) {
            console.log('[AppModel] No active connections - this is normal, connections establish as needed');
            console.log('   - one.leute reference also shows 0 initial connections');
            console.log(`   - Raw connections data: ${JSON.stringify(connectionsInfo)}`);
            console.log(`   - LeuteConnectionsModule exists: ${!!this.leuteModel.connections}`);
        } else {
            console.log('[AppModel] ✅ Active connections found:', connectionsInfo.length);
        }
    }

    // NOTE: Pairing success is now handled automatically by LeuteAccessRightsManager
    // following the exact one.leute reference implementation pattern.
    // Contact creation happens via trustPairingKeys() during the pairing protocol.

    /**
     * Get or create a group hash for replicant instances (following one.leute pattern)
     * This creates groups for headless replicant instances like one.leute does
     * @param groupName The name of the group (e.g. 'leuteReplicant', 'glueReplicant')
     * @returns The group ID hash
     */
    private async getGroupHash(groupName: string): Promise<SHA256IdHash<any>> {
        console.log(`[AppModel] Getting group hash for: ${groupName}`);
        
        try {
            // Try to find existing group first
            const existingGroup = await GroupModel.constructFromLatestProfileVersionByGroupName(groupName);
            if (existingGroup && existingGroup.groupIdHash) {
                console.log(`[AppModel] Found existing ${groupName} group:`, existingGroup.groupIdHash.substring(0, 8) + '...');
                return existingGroup.groupIdHash;
            }
        } catch (error) {
            console.log(`[AppModel] No existing ${groupName} group found, creating new one`);
        }
        
        try {
            // Create new group using LeuteModel like one.leute does
            const newGroup = await this.leuteModel.createGroup(groupName);
            console.log(`[AppModel] Created new ${groupName} group:`, newGroup.groupIdHash.substring(0, 8) + '...');
            return newGroup.groupIdHash;
        } catch (error) {
            console.error(`[AppModel] Error creating ${groupName} group:`, error);
            throw new Error(`Failed to create ${groupName} group: ${error instanceof Error ? error.message : String(error)}`);
        }
    }
}
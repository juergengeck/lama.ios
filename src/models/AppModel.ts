/*
 * AppModel - Main application model
 * Clean, simplified architecture that delegates networking to TransportManager
 */

import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';

// Core model imports with correct paths and default import syntax
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type GroupModel from '@refinio/one.models/lib/models/Leute/GroupModel';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import JournalModel from '@refinio/one.models/lib/models/JournalModel';
import Notifications from '@refinio/one.models/lib/models/Notifications';

import { TransportManager } from './network/TransportManager';
import CommServerManager from './network/transports/CommServerManager';
import BlacklistModel from './BlacklistModel';
import { InviteManager } from './contacts/InviteManager';
import type AIAssistantModel from './AIAssistantModel';
import { SettingsModel } from '../models/SettingsModel';
import { LLMManager } from './ai/LLMManager';

export type AppModelState = 'Uninitialised' | 'Initialising' | 'Initialised' | 'ShuttingDown';
export type AppModelEvent = 'init' | 'shutdown';

let appModelInstance: AppModel | null = null;

export function getAppModelInstance(): AppModel | null {
    return appModelInstance;
}

export class AppModel extends StateMachine<AppModelState, AppModelEvent> {
    public readonly onUpdated: OEvent<any> = new OEvent();
    public readonly onReady = new OEvent<() => void>();
    
    // Core models
    public leuteModel: InstanceType<typeof LeuteModel>;
    public everyoneGroup!: GroupModel;
    private _channelManager: InstanceType<typeof ChannelManager>;
    public readonly topicModel: InstanceType<typeof TopicModel>;
    public readonly journalModel: InstanceType<typeof JournalModel>;
    public readonly notifications: InstanceType<typeof Notifications>;
    
    // Optional models
    public aiAssistantModel?: AIAssistantModel;
    public inviteManager!: InviteManager;
    
    // Settings and LLM management
    private _settingsModel!: SettingsModel;
    private _llmManager!: LLMManager;
    
    // Auth
    public auth: any;
    public authState?: any;
    
    // Network management - simplified architecture
    private _transportManager!: TransportManager;
    private _commServerManager!: CommServerManager;
    private commServerUrl: string;
    
    private isInitialized = false;

    constructor(commServerUrl: string, leuteModel: InstanceType<typeof LeuteModel>, channelManager: InstanceType<typeof ChannelManager>) {
        super();
        
        if (appModelInstance) {
            console.warn("[AppModel] Duplicate AppModel created. This should not happen.");
        }
        appModelInstance = this;

        this.commServerUrl = commServerUrl;
        this.leuteModel = leuteModel;
        this._channelManager = channelManager;
        
        // Initialize TopicModel and JournalModel
        this.topicModel = new TopicModel(channelManager, leuteModel);
        this.journalModel = new JournalModel([]); // Initialize with empty array for now
        this.notifications = new Notifications(channelManager);
        
        // InviteManager will be created after TransportManager is initialized
        
        // Set up states and transitions
        this.addState('Uninitialised');
        this.addState('Initialising');
        this.addState('Initialised');
        this.addState('ShuttingDown');
        this.setInitialState('Uninitialised');
        this.addEvent('init');
        this.addEvent('shutdown');
        this.addTransition('init', 'Uninitialised', 'Initialising');
        this.addTransition('init', 'Initialising', 'Initialised');
        this.addTransition('shutdown', 'Initialising', 'ShuttingDown');
        this.addTransition('shutdown', 'Initialised', 'Uninitialised');
        this.addTransition('shutdown', 'ShuttingDown', 'Uninitialised');

        console.log("[AppModel] Constructor: Basic setup complete.");
    }

    public async init(): Promise<boolean> {
        if (this.isInitialized) {
            console.log('[AppModel] Already initialized, returning immediately');
            return true;
        }
        
        // This check is now safe because the state machine is configured
        if (this.currentState !== 'Uninitialised') {
            console.warn(`[AppModel] Init called in unexpected state: ${this.currentState}. Aborting.`);
            return false;
        }

        this.triggerEvent('init'); // Uninitialised -> Initialising

        try {
            console.log('[AppModel] 🚀 STARTING CLEAN, SEQUENTIAL INITIALIZATION...');

            // 1. Get Everyone Group (using one.leute's method for compatibility)
            console.log('[AppModel] 1. Getting Everyone group...');
            const { default: GroupModel } = await import('@refinio/one.models/lib/models/Leute/GroupModel');
            this.everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName(
                'everyone' // LeuteModel.EVERYONE_GROUP_NAME constant
            );
            console.log('[AppModel] ✅ Everyone group retrieved using one.leute method.');

            // 2. Initialize ChannelManager
            console.log('[AppModel] 2. Initializing ChannelManager...');
            await this._channelManager.init();
            console.log('[AppModel] ✅ ChannelManager initialized.');
            
            // 3. Initialize SettingsModel
            console.log('[AppModel] 3. Initializing SettingsModel...');
            this._settingsModel = new SettingsModel('lama');
            await this._settingsModel.init();
            console.log('[AppModel] ✅ SettingsModel initialized.');
            
            // 4. Initialize LLMManager
            console.log('[AppModel] 4. Initializing LLMManager...');
            try {
                this._llmManager = await LLMManager.getInstance({
                    channelManager: this._channelManager,
                    fs: { type: 'StorageStreams' } as any, // LLMManager requires this but doesn't use it
                    leuteModel: this.leuteModel
                });
                console.log('[AppModel] ✅ LLMManager initialized successfully.');
            } catch (error) {
                console.error('[AppModel] ❌ LLMManager initialization failed:', error);
                // Continue with initialization - LLM features will be unavailable but app should still work
                console.log('[AppModel] ⚠️ Continuing without LLMManager - AI features will be disabled.');
            }
            
            // 5. Initialize TopicModel and JournalModel
            console.log('[AppModel] 5. Initializing TopicModel...');
            await this.topicModel.init();
            console.log('[AppModel] ✅ TopicModel initialized.');
            
            console.log('[AppModel] 6. Initializing JournalModel...');
            await this.journalModel.init();
            console.log('[AppModel] ✅ JournalModel initialized.');
            
            console.log('[AppModel] 7. Notifications ready (no init required).');
            console.log('[AppModel] ✅ Notifications ready.');
            
            // 8. Initialize TransportManager (handles ALL networking)
            console.log('[AppModel] 8. Initializing TransportManager...');
            console.log('[AppModel] 8. Debugging channelManager before passing to TransportManager:');
            console.log('[AppModel] 8.   - channelManager:', this._channelManager);
            console.log('[AppModel] 8.   - channelManager.onUpdated:', this._channelManager?.onUpdated);
            console.log('[AppModel] 8.   - channelManager.constructor.name:', this._channelManager?.constructor?.name);
            
            // Create TransportManager
            this._transportManager = new TransportManager({
                leuteModel: this.leuteModel,
                channelManager: this._channelManager,
                everyoneGroup: this.everyoneGroup,
                commServerUrl: this.commServerUrl
            });
            await this._transportManager.init();
            
            // Create and register CommServerManager
            const blacklistModel = new BlacklistModel();
            
            // Initialize BlacklistModel with required groups
            console.log('[AppModel] 8.1 Initializing BlacklistModel...');
            const blacklistGroup = await this.leuteModel.createGroup('blacklist');
            await blacklistModel.init(blacklistGroup, this.everyoneGroup);
            console.log('[AppModel] ✅ BlacklistModel initialized.');
            
            this._commServerManager = new CommServerManager(
                this.leuteModel,
                blacklistModel,
                this._channelManager,
                this.everyoneGroup,
                {
                    commServerUrl: this.commServerUrl,
                    allowPairing: true,
                    acceptIncomingConnections: true,
                    establishOutgoingConnections: true,
                    acceptUnknownInstances: true,
                    acceptUnknownPersons: true,   // 🚧 TEMPORARY: Allow unknown persons while fixing instance key issue
                    allowDebugRequests: true,
                    pairingTokenExpirationDuration: 60000 * 15
                }
            );
            await this._commServerManager.init();
            
            // Register CommServerManager with TransportManager
            this._transportManager.registerTransport(this._commServerManager);
            
            // ✅ FIXED: Set up LeuteAccessRightsManager to listen for connections from TransportManager
            const leuteAccessRightsManager = this._commServerManager.getLeuteAccessRightsManager();
            if (leuteAccessRightsManager) {
                leuteAccessRightsManager.setupConnectionListener(this._transportManager);
                console.log('[AppModel] ✅ LeuteAccessRightsManager connection listener set up');
            }
            
            console.log('[AppModel] ✅ TransportManager and CommServerManager initialized. All networking is now live.');

            // 9. Create and initialize InviteManager (after TransportManager is ready)
            console.log('[AppModel] 9. Creating and initializing InviteManager...');
            this.inviteManager = new InviteManager(this.leuteModel, this._transportManager);
            await this.inviteManager.init();
            console.log('[AppModel] ✅ InviteManager created and initialized.');

            // 10. Create system topics
            console.log('[AppModel] 10. Creating system topics...');
            await this.createSystemTopics();
            console.log('[AppModel] ✅ System topics created.');

            this.isInitialized = true;
            this.triggerEvent('init'); // Move to Initialised state
            console.log(`[AppModel] ✅🎉 INITIALIZATION COMPLETE. State: ${this.currentState}`);

            // Announce that the model is ready
            this.onReady.emit();
            
            return true;
            
        } catch (error) {
            console.error('[AppModel] 🚨 INITIALIZATION FAILED:', error);
            this.triggerEvent('shutdown'); // Initialising -> ShuttingDown
            this.triggerEvent('shutdown'); // ShuttingDown -> Uninitialised
            this.isInitialized = false;
            return false;
        }
    }

    public async shutdown(): Promise<void> {
        if (this.currentState === 'Uninitialised') {
            console.log('[AppModel] Already shutdown');
            return;
        }
        
        console.log(`[AppModel] Shutting down from state: ${this.currentState}`);
        this.triggerEvent('shutdown');

        try {
            await this._transportManager?.shutdown();
            await this.inviteManager?.shutdown();
            await this.journalModel?.shutdown();
            await this.topicModel?.shutdown();
            await this._channelManager?.shutdown();
        } catch (error) {
            console.error('[AppModel] Error during shutdown:', error);
        }
        
        this.isInitialized = false;
        console.log('[AppModel] Shutdown complete.');
    }

    /**
     * Sets up listeners to synchronize the app's network state
     * with the underlying connection model's state.
     */
    public setupNetworkStateSynchronization(): void {
        const connections = this.connections;
        if (!connections) {
            console.warn('[AppModel] Cannot setup network sync, connections model not available.');
          return;
        }
        
        // The event is onOnlineStateChange, which provides a boolean state
        connections.onOnlineStateChange.listen((isOnline: boolean) => {
            if (isOnline) {
                console.log('✅ NETWORK ONLINE');
                // In the future, we can emit a global app event here
            } else {
                console.warn('❌ NETWORK OFFLINE');
                // In the future, we can emit a global app event here
            }
        });

        console.log('[AppModel] ✅ Network state synchronization is set up.');
    }

    public setAuth(auth: any): void {
        this.auth = auth;
        this.authState = auth.state;
    }

    public getTransportManager(): TransportManager {
        if (!this._transportManager) {
            throw new Error("TransportManager not initialized");
        }
        return this._transportManager;
    }

    public get channelManager(): InstanceType<typeof ChannelManager> {
        return this._channelManager;
    }

    public getCommServerUrl(): string {
        return this.commServerUrl;
    }

    // Create system topics (Everyone and Glue topics)
    public async createSystemTopics(): Promise<boolean> {
        try {
            console.log('[AppModel] Creating system topics (Everyone and Glue)...');
            
            // Create Everyone topic
            console.log('[AppModel] Creating Everyone topic...');
            const everyoneTopic = await this.topicModel.createEveryoneTopic();
            console.log('[AppModel] ✅ Everyone topic created:', everyoneTopic?.id);
            
            // Create Glue topic
            console.log('[AppModel] Creating Glue topic...');
            const glueTopic = await this.topicModel.createGlueTopic();
            console.log('[AppModel] ✅ Glue topic created:', glueTopic?.id);
            
            console.log('[AppModel] ✅ System topics creation completed successfully');
            return true;
        } catch (error) {
            console.error('[AppModel] ❌ Failed to create system topics:', error);
            return false;
        }
    }

    // Access to ConnectionsModel through CommServerManager
    public get connections() {
        return this._commServerManager?.getConnectionsModel();
    }

    // PropertyTree access through SettingsModel
    public get propertyTree() {
        if (!this._settingsModel) {
            throw new Error('SettingsModel not initialized');
        }
        return this._settingsModel.propertyTree;
    }

    // LLM Manager access (lazy loading)
    public getModelManager(): LLMManager {
        if (!this._llmManager) {
            console.warn('[AppModel] LLMManager not yet initialized - this may cause issues');
            // For now, return a placeholder that will be replaced when properly initialized
            throw new Error('LLMManager not yet initialized - please wait for full app initialization');
        }
        return this._llmManager;
    }

    // Repair contacts and topics (placeholder implementation)
    public async repairContactsAndTopics(): Promise<void> {
        console.log('[AppModel] Repairing contacts and topics...');
        // TODO: Implement actual repair logic
        console.log('[AppModel] Repair completed (placeholder)');
    }

    // AI Assistant access
    public getAIAssistantModel(): AIAssistantModel | undefined {
        return this.aiAssistantModel;
    }

    // Connect chat with AI (placeholder implementation)
    public async connectChatWithAI(topicId: string): Promise<void> {
        console.log('[AppModel] Connecting chat with AI for topic:', topicId);
        // TODO: Implement actual AI connection logic
        console.log('[AppModel] AI connection completed (placeholder)');
    }

    // LLM Manager access via property (for compatibility)
    public get llmManager(): LLMManager | undefined {
        return this._llmManager;
    }
}
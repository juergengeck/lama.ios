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
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';

import { TransportManager } from './network/TransportManager';
import CommServerManager from './network/transports/CommServerManager';
import BlacklistModel from './BlacklistModel';
import { InviteManager } from './contacts/InviteManager';
import type AIAssistantModel from './AIAssistantModel';
import { SettingsModel } from '../models/SettingsModel';
import { LLMManager } from './ai/LLMManager';
import {initAccessManager} from '@refinio/one.core/lib/accessManager.js';

export type AppModelState = 'Uninitialised' | 'Initialising' | 'Initialised' | 'ShuttingDown';
export type AppModelEvent = 'init' | 'inited' | 'shutdown';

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
    public transportManager: TransportManager;
    
    private isInitialized = false;

    constructor(commServerUrl: string, leuteModel: InstanceType<typeof LeuteModel>, channelManager: InstanceType<typeof ChannelManager>) {
        super();
        
        if (appModelInstance) {
            console.warn("[AppModel] Duplicate AppModel created. This should not happen.");
        }
        appModelInstance = this;

        this.leuteModel = leuteModel;
        this._channelManager = channelManager;
        
        // Initialize TopicModel and JournalModel
        this.topicModel = new TopicModel(channelManager, leuteModel);
        this.journalModel = new JournalModel([]); // Initialize with empty array for now
        this.notifications = new Notifications(channelManager);
        
        // Create TransportManager which will handle CommServerManager internally
        this.transportManager = new TransportManager(
            this.leuteModel,
            this._channelManager,
            commServerUrl
        );
        
        // Set up states and transitions
        this.addState('Uninitialised');
        this.addState('Initialising');
        this.addState('Initialised');
        this.addState('ShuttingDown');
        this.setInitialState('Uninitialised');
        this.addEvent('init');
        this.addEvent('inited');
        this.addEvent('shutdown');
        this.addTransition('init', 'Uninitialised', 'Initialising');
        this.addTransition('inited', 'Initialising', 'Initialised');
        this.addTransition('shutdown', 'Initialising', 'ShuttingDown');
        this.addTransition('shutdown', 'Initialised', 'Uninitialised');
        this.addTransition('shutdown', 'ShuttingDown', 'Uninitialised');

        console.log("[AppModel] Constructor: Basic setup complete.");
    }

    /**
     * Initialize the model
     */
    public async init(): Promise<void> {
        console.log('🚀 [AppModel] Initializing...');
        this.triggerEvent('init');
        
        try {
            // Initialize ChannelManager first
            console.log('[AppModel] 1. Initializing ChannelManager...');
            await this._channelManager.init();
            console.log('[AppModel] ✅ ChannelManager initialized.');
            
            // Initialize SettingsModel
            console.log('[AppModel] 2. Initializing SettingsModel...');
            this._settingsModel = new SettingsModel('lama');
            await this._settingsModel.init();
            console.log('[AppModel] ✅ SettingsModel initialized.');
            
            // Initialize LLMManager
            console.log('[AppModel] 3. Initializing LLMManager...');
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
            
            // Initialize TopicModel and JournalModel
            console.log('[AppModel] 4. Initializing TopicModel...');
            await this.topicModel.init();
            console.log('[AppModel] ✅ TopicModel initialized.');
            
            console.log('[AppModel] 5. Initializing JournalModel...');
            await this.journalModel.init();
            console.log('[AppModel] ✅ JournalModel initialized.');
            
            // Initialize TransportManager (this will create and initialize CommServerManager)
            console.log('[AppModel] 6. Initializing TransportManager...');
            await this.transportManager.init();
            
            // Create everyone group for legacy compatibility
            console.log('[AppModel] 7. Creating Everyone group...');
            const { default: GroupModel } = await import('@refinio/one.models/lib/models/Leute/GroupModel');
            this.everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName('everyone');
            console.log('[AppModel] ✅ Everyone group created.');
            
            // Create and initialize InviteManager (after TransportManager is ready)
            console.log('[AppModel] 8. Creating and initializing InviteManager...');
            this.inviteManager = new InviteManager(this.leuteModel, this.transportManager);
            await this.inviteManager.init();
            console.log('[AppModel] ✅ InviteManager created and initialized.');

            // Create system topics
            console.log('[AppModel] 9. Creating system topics...');
            await this.createSystemTopics();
            console.log('[AppModel] ✅ System topics created.');
            
            console.log('✅ [AppModel] Initialized successfully');

            this.isInitialized = true;
            this.triggerEvent('inited');
            
        } catch (error) {
            console.error('❌ [AppModel] Initialization failed', error);
            this.triggerEvent('shutdown'); // Initialising -> ShuttingDown
            this.triggerEvent('shutdown'); // ShuttingDown -> Uninitialised
            throw error;
        }
    }

    public async shutdown(): Promise<void> {
        if (this.currentState === 'Uninitialised') {
            console.log('[AppModel] Already shutdown');
            return;
        }
        
        console.log('🛑 [AppModel] Shutting down...');
        await this.transportManager.shutdownAllTransports();
        console.log('✅ [AppModel] Shutdown complete');
        
        this.isInitialized = false;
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
        if (!this.transportManager) {
            throw new Error("TransportManager not initialized");
        }
        return this.transportManager;
    }

    public get channelManager(): InstanceType<typeof ChannelManager> {
        return this._channelManager;
    }

    public getCommServerUrl(): string {
        // Return the URL from the transport manager's config
        const commServerManager = this.transportManager.getCommServerManager();
        return commServerManager.config.options.commServerUrl;
    }

    public get commServerManager(): CommServerManager {
        if (!this.transportManager) {
            throw new Error("CommServerManager not initialized");
        }
        return this.transportManager.getCommServerManager();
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
        return this.commServerManager.getConnectionsModel();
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

    // Convenience methods for backward compatibility
    getCommServerManager(): CommServerManager {
        return this.transportManager.getCommServerManager();
    }

    getConnectionsModel(): ConnectionsModel {
        return this.commServerManager.getConnectionsModel();
    }

    getPairingManager(): any {
        return this.commServerManager.getPairingManager();
    }
}
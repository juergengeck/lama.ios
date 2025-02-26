import { Model } from '@refinio/one.models/lib/models/Model.js';
import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import Notifications from '@refinio/one.models/lib/models/Notifications.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { JournalModel } from './journal/JournalModel';
import { LLMManager } from './ai/LLMManager';
import { AIAssistantModel } from './AIAssistantModel';
import type { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import type { AuthState, AuthEvent } from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type Authenticator from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import { getInstanceIdHash } from '@refinio/one.core/lib/instance.js';
import PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { JournalSource } from './journal/JournalModel';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import { QuicModel } from './quic';
import type { UDPSocketOptions, UDPSocket } from './quic/types';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import { createDeviceDiscoveryService } from '@src/services/createDeviceDiscoveryService';
import type { DeviceDiscoveryService } from '@src/services/DeviceDiscoveryService';
import type { DeviceSettingsService } from '@src/services/DeviceSettingsService';
import { DeviceDiscoveryManager } from './device/DeviceDiscoveryManager';

/**
 * The main application model that manages questionnaires and user data.
 */
export class AppModel extends Model {
    public readonly questionnaireModel: QuestionnaireModel;
    public readonly onUpdated = new OEvent<() => void>();
    public readonly leuteModel: LeuteModel;
    public readonly channelManager: ChannelManager;
    public readonly topicModel: TopicModel;
    public readonly notifications: Notifications;
    public readonly journalModel: JournalModel;
    public aiAssistantModel: AIAssistantModel;
    private _modelManager?: LLMManager;
    public profile!: ProfileModel;
    private _propertyTree?: PropertyTreeStore;
    public authState!: StateMachine<AuthState, AuthEvent>;
    private auth?: Authenticator;
    public readonly onModelManagerReady = new OEvent<() => void>();
    private _isModelManagerReady = false;
    public readonly quicModel: QuicModel;
    private deviceDiscoveryService?: DeviceDiscoveryService;
    private services = new Map<string, any>();

    constructor(commServerUrl: string) {
        super();
        this.leuteModel = new LeuteModel(commServerUrl, true);
        this.channelManager = new ChannelManager(this.leuteModel);
        this.questionnaireModel = new QuestionnaireModel(this.channelManager);
        this.topicModel = new TopicModel(this.channelManager, this.leuteModel);
        this.notifications = new Notifications(this.channelManager);
        
        // Initialize QuicModel
        this.quicModel = new QuicModel();
        
        // Initialize journal model with channel source
        const journalSource: JournalSource = {
            event: this.channelManager.onUpdated,
            retrieveFn: async function* (this: AppModel) {
                const iterator = this.channelManager.objectIterator({ channelId: 'journal' });
                for await (const entry of iterator) {
                    yield entry.data;
                }
            }.bind(this),
            eventType: 'journal'
        };
        this.journalModel = new JournalModel([journalSource], this.channelManager);

        // Initialize with dummy IDs that will be replaced during init()
        this.aiAssistantModel = new AIAssistantModel(
            this.topicModel,
            this.leuteModel,
            this.channelManager,
            '' as SHA256IdHash<Person>,
            '' as SHA256IdHash<Profile>
        );

        // Initialize PropertyTreeStore early
        const instanceId = getInstanceIdHash();
        if (!instanceId) {
            throw new Error('Instance ID not available');
        }
        this._propertyTree = new PropertyTreeStore(instanceId);
    }

    /**
     * Register a service
     * @param name Service name
     * @param service Service instance
     */
    registerService<T>(name: string, service: T): void {
        this.services.set(name, service);
    }

    /**
     * Get a service by name
     * @param name Service name
     * @returns Service instance or undefined if not found
     */
    getService<T>(name: string): T | undefined {
        return this.services.get(name) as T | undefined;
    }

    async init(): Promise<void> {
        console.log('[AppModel] Starting initialization');
        
        try {
            // Initialize PropertyTreeStore first
            if (!this._propertyTree) {
                throw new Error('PropertyTree not initialized');
            }
            await this._propertyTree.init();
            console.log('[AppModel] PropertyTree initialized');

            // Initialize settings with defaults
            await this.initializeSettings();
            console.log('[AppModel] Settings initialized');

            // Continue with rest of initialization
            if (!this.auth) {
                throw new Error('Cannot initialize app model - auth not set');
            }

            console.log('[AppModel] Checking instance context');
            const instanceId = getInstanceIdHash();
            if (!instanceId) {
                throw new Error('Instance ID not available');
            }

            // Initialize base models first
            await this.leuteModel.init();
            
            // Wait for LeuteModel to be fully initialized
            await new Promise<void>((resolve) => {
                const checkReady = () => {
                    if (this.leuteModel.state.currentState === 'Initialised') {
                        resolve();
                    } else {
                        setTimeout(checkReady, 100);
                    }
                };
                checkReady();
            });
            
            // Initialize QuicModel after Leute model is fully initialized
            try {
                await this.quicModel.init();
                console.log('[AppModel] QuicModel initialized');
                
                // Set up device discovery service if we have a device settings service
                const deviceSettingsService = this.getService<DeviceSettingsService>('deviceSettings');
                const deviceDiscoveryManager = this.getDeviceDiscoveryManager();
                
                if (deviceSettingsService && deviceDiscoveryManager) {
                    this.deviceDiscoveryService = createDeviceDiscoveryService(
                        deviceDiscoveryManager,
                        deviceSettingsService
                    );
                    console.log('[AppModel] DeviceDiscoveryService initialized');
                }
            } catch (error) {
                console.warn('[AppModel] QuicModel initialization failed:', error);
                // Continue with initialization even if QuicModel fails
            }
            
            // Initialize dependent models in sequence
            await this.channelManager.init();
            await this.questionnaireModel.init();
            await this.topicModel.init();
            await this.journalModel.init();
            
            // Get profile after ensuring leute model is fully ready
            const me = await this.leuteModel.me();
            this.profile = await me.mainProfile();

            // Initialize LLMManager after profile is available
            console.log('[AppModel] Initializing LLMManager');
            const modelManager = await LLMManager.getInstance(
                this.profile.personId,
                this.channelManager,
                this.leuteModel
            );
            this.setModelManager(modelManager);

            // Initialize AI assistant model with proper IDs
            console.log('[AppModel] Initializing AI assistant model');
            this.aiAssistantModel = new AIAssistantModel(
                this.topicModel,
                this.leuteModel,
                this.channelManager,
                this.profile.personId,
                this.profile.idHash
            );

            // Initialize AI topics
            console.log('[AppModel] Initializing AI topics');
            await this.aiAssistantModel.initializeAITopics();

            // Finally trigger state change
            this.state.triggerEvent('init');
            this.onUpdated.emit();

        } catch (error) {
            console.error('[AppModel] Initialization failed:', error);
            if (error instanceof Error) {
                console.error('[AppModel] Error stack:', error.stack);
            }
            throw error;
        }

        // Set up cross-model dependencies
        this.setupModelDependencies();
    }

    setAuth(auth: Authenticator) {
        this.auth = auth;
        this.authState = auth.authState;
    }

    /**
     * Initialize settings with default values if not already set
     */
    private async initializeSettings(): Promise<void> {
        try {
            if (!this._propertyTree) {
                throw new Error('PropertyTree not initialized');
            }
            
            // Initialize dark mode if not set
            const darkMode = await this.getDarkMode();
            if (darkMode === null) {
                await this.setDarkMode(false);
            }

            // Initialize language if not set
            const language = await this._propertyTree.getValue('language');
            if (!language) {
                await this._propertyTree.setValue('language', 'en');
            }

            // Initialize AI settings if not set
            const aiProviders = await this._propertyTree.getValue('aiProviders');
            if (!aiProviders) {
                await this._propertyTree.setValue('aiProviders', JSON.stringify({}));
            }

            const aiSummary = await this._propertyTree.getValue('aiSummary');
            if (!aiSummary) {
                await this._propertyTree.setValue('aiSummary', JSON.stringify({
                    enabled: true,
                    maxTokens: 4096,
                    temperature: 0.7
                }));
            }

        } catch (error) {
            console.error('[AppModel] Failed to initialize settings:', error);
            throw error;
        }
    }

    /**
     * Get the current dark mode setting
     */
    public async getDarkMode(): Promise<boolean | null> {
        if (!this._propertyTree) {
            throw new Error('PropertyTree not initialized');
        }
        const value = await this._propertyTree.getValue('darkMode');
        return value === '' ? null : value === 'true';
    }

    /**
     * Set the dark mode setting
     */
    public async setDarkMode(value: boolean): Promise<void> {
        if (!this._propertyTree) {
            throw new Error('PropertyTree not initialized');
        }
        await this._propertyTree.setValue('darkMode', String(value));
    }

    /**
     * Get the property tree instance
     */
    public get propertyTree(): PropertyTreeStore {
        if (!this._propertyTree) {
            throw new Error('PropertyTree not initialized');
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
    getModelManager(): LLMManager {
        if (!this._modelManager) {
            throw new Error('LLMManager not initialized');
        }
        return this._modelManager;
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
     * Access to QUIC transport through the QuicModel
     * This provides a convenient shorthand while maintaining proper architecture
     */
    get quicTransport(): QuicTransport {
        return this.quicModel.quicTransport;
    }
    
    /**
     * Create a UDP socket through the QuicModel
     * This provides a convenient shorthand while maintaining proper architecture
     */
    createUdpSocket(options: UDPSocketOptions = {}): UDPSocket {
        return this.quicModel.createUdpSocket(options);
    }

    /**
     * Shutdown the app model
     */
    public async shutdown(): Promise<void> {
        console.log('[AppModel] Starting shutdown');
        try {
            // Shutdown in reverse order
            await this.journalModel.shutdown();
            await this.topicModel.shutdown();
            await this.questionnaireModel.shutdown();
            await this.channelManager.shutdown();
            await this.leuteModel.shutdown();

            // Clear model manager and property tree
            this._modelManager = undefined;
            this._isModelManagerReady = false;
            this._propertyTree = undefined;
            
            // Finally trigger state change
            this.state.triggerEvent('shutdown');
            console.log('[AppModel] Shutdown complete');

            // Shutdown QuicModel last
            try {
                await this.quicModel.shutdown();
                console.log('[AppModel] QuicModel shutdown complete');
            } catch (error) {
                console.warn('[AppModel] QuicModel shutdown failed:', error);
            }

        } catch (error) {
            console.error('[AppModel] Shutdown failed:', error);
            if (error instanceof Error) {
                console.error('[AppModel] Error stack:', error.stack);
            }
            throw error;
        }
    }

    /**
     * Set up cross-model dependencies
     * 
     * This method sets up dependencies between models that require
     * references to each other after initialization.
     */
    private setupModelDependencies(): void {
        // Set QuicModel in DeviceDiscoveryManager if available
        try {
            const deviceDiscoveryManager = require('./device/DeviceDiscoveryManager').DeviceDiscoveryManager;
            if (deviceDiscoveryManager && deviceDiscoveryManager.getInstance) {
                const instance = deviceDiscoveryManager.getInstance();
                if (instance && typeof instance.setQuicModel === 'function') {
                    console.log('[AppModel] Setting QuicModel in DeviceDiscoveryManager');
                    instance.setQuicModel(this.quicModel);
                }
            }
        } catch (error) {
            console.warn('[AppModel] Failed to set QuicModel in DeviceDiscoveryManager:', error);
        }
    }

    /**
     * Get the DeviceDiscoveryManager instance
     * This is a helper method to access the DeviceDiscoveryManager
     */
    private getDeviceDiscoveryManager(): DeviceDiscoveryManager | undefined {
        try {
            // Try to get the instance from the setupModelDependencies method
            const deviceDiscoveryManager = require('./device/DeviceDiscoveryManager').DeviceDiscoveryManager;
            if (deviceDiscoveryManager && deviceDiscoveryManager.getInstance) {
                return deviceDiscoveryManager.getInstance();
            }
            return undefined;
        } catch (error) {
            console.warn('[AppModel] Failed to get DeviceDiscoveryManager:', error);
            return undefined;
        }
    }

    /**
     * Clean up resources
     */
    async cleanup(): Promise<void> {
        // Clean up device discovery service
        if (this.deviceDiscoveryService) {
            this.deviceDiscoveryService.dispose();
            this.deviceDiscoveryService = undefined;
        }
        
        // ... existing cleanup code ...
    }
} 
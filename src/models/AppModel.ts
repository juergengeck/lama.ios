import { Model } from '@refinio/one.models/lib/models/Model.js';
import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import ChannelManager, { QueryOptions } from '@refinio/one.models/lib/models/ChannelManager.js';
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
import { QuicModel } from './network';
import type { UdpSocket, UdpSocketOptions } from './network';
import type { QuicTransport } from '@refinio/one.core/lib/system/quic-transport.js';
import { createDeviceDiscoveryService } from '@src/services/createDeviceDiscoveryService';
import type { DeviceDiscoveryService } from '@src/services/DeviceDiscoveryService';
import type { DeviceSettingsService } from '@src/services/DeviceSettingsService';
import { DeviceDiscoveryModel, ensureDeviceDiscoveryInitialized } from './network';
import NetInfo from '@react-native-community/netinfo';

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
    private _quicModel?: QuicModel;
    private deviceDiscoveryService?: DeviceDiscoveryService;
    private services = new Map<string, any>();

    constructor(commServerUrl: string) {
        super();
        this.leuteModel = new LeuteModel(commServerUrl, true);
        this.channelManager = new ChannelManager(this.leuteModel);
        this.questionnaireModel = new QuestionnaireModel(this.channelManager);
        this.topicModel = new TopicModel(this.channelManager, this.leuteModel);
        this.notifications = new Notifications(this.channelManager);
        
        // Initialize journal model with channel source
        const journalSource: JournalSource = {
            event: this.channelManager.onUpdated,
            retrieveFn: async function* (this: AppModel, queryOptions?: QueryOptions) {
                console.log('[AppModel:JournalSource] retrieveFn called with queryOptions:', queryOptions);
                try {
                    console.log('[AppModel:JournalSource] Getting channel manager objectIterator for journal channel');
                    
                    // Create the objectIterator for the journal channel
                    const iterator = this.channelManager.objectIterator({ 
                        channelId: 'journal', 
                        ...queryOptions 
                    });
                    
                    console.log('[AppModel:JournalSource] Starting to iterate through journal channel objects');
                    let count = 0;
                    
                    try {
                        for await (const entry of iterator) {
                            count++;
                            console.log(`[AppModel:JournalSource] Processing journal object ${count}:`, entry.id);
                            yield entry.data;
                        }
                    } catch (iteratorError) {
                        console.error('[AppModel:JournalSource] Error during iteration:', iteratorError);
                        // Don't rethrow - allow partial processing of what we've got so far
                    }
                    
                    console.log(`[AppModel:JournalSource] Finished iteration, yielded ${count} entries`);
                } catch (error) {
                    console.error('[AppModel:JournalSource] Error in retrieveFn:', error);
                    if (error instanceof Error && error.stack) {
                        console.error('[AppModel:JournalSource] Error stack:', error.stack);
                    }
                    // We'll continue without throwing to keep the app functional
                    console.warn('[AppModel:JournalSource] Continuing despite error to prevent UI from getting stuck');
                    // No yield and no throw - the iterator will just finish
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
            
            // Initialize dependent models in sequence - BEFORE network components
            console.log('[AppModel] LeuteModel ready, initializing channel manager');
            await this.channelManager.init();
            console.log('[AppModel] ChannelManager initialized, continuing with app models');

            // *** CRITICAL MODELS - Initialize these first before any network components ***
            await this.questionnaireModel.init();
            console.log('[AppModel] QuestionnaireModel initialized');
            
            await this.topicModel.init(); 
            console.log('[AppModel] TopicModel initialized');
            
            await this.journalModel.init();
            console.log('[AppModel] JournalModel initialized');
            
            // Get profile after ensuring leute model is fully ready
            const me = await this.leuteModel.me();
            this.profile = await me.mainProfile();
            console.log('[AppModel] Profile loaded');

            // Now that core models are initialized, start network components in parallel
            // This ensures the app UI can become functional even if network initialization is slow
            console.log('[AppModel] Core models initialized, starting network components initialization');
            
            // Start QuicModel initialization in the background
            const quicInitPromise = this.initQuicModel().catch(error => {
                console.warn('[AppModel] QuicModel initialization failed but continuing app startup:', error);
                // We continue anyway
            });
            
            // Meanwhile, continue with LLMManager initialization
            console.log('[AppModel] Initializing LLMManager');
            const modelManager = await LLMManager.getInstance(
                this.profile.personId,
                this.channelManager,
                this.leuteModel
            );
            this.setModelManager(modelManager);
            console.log('[AppModel] LLMManager initialized');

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
            try {
                await this.aiAssistantModel.initializeAITopics();
                console.log('[AppModel] AI topics initialized');
            } catch (aiTopicsError) {
                console.error('[AppModel] ERROR: Exception during AI topics initialization:', aiTopicsError);
                // Log the stack trace if available
                if (aiTopicsError instanceof Error && aiTopicsError.stack) {
                    console.error('[AppModel] AI topics initialization error stack:', aiTopicsError.stack);
                }
                // Log some details about the AI assistant model state
                console.log('[AppModel] AI assistant model state:', {
                    aiAssistantModelConstructed: !!this.aiAssistantModel,
                    profilePersonId: this.profile?.personId,
                    profileIdHash: this.profile?.idHash
                });
                // Continue despite the error to keep the app functional
                console.warn('[AppModel] Continuing despite AI topics initialization error');
            }
            
            // Wait for QuicModel initialization to complete (or timeout)
            try {
                await quicInitPromise;
                console.log('[AppModel] QuicModel initialization completed');
                
                // Log diagnostics after initialization
                try {
                    // Check if the model is ready
                    console.log('[AppModel] QuicModel ready state:', this.quicModel.isReady());
                } catch (diagnosticError) {
                    console.warn('[AppModel] Error checking QuicModel state:', diagnosticError);
                }
            } catch (error) {
                console.warn('[AppModel] Error while waiting for QuicModel initialization:', error);
            }
            
            // Initialize DeviceDiscoveryModel with QuicModel - AFTER everything else is ready
            console.log('[AppModel] Setting up DeviceDiscoveryModel...');
            try {
                // Ensure QuicModel is initialized first
                await QuicModel.ensureInitialized();
                
                // Define discovery configuration once and reuse
                const discoveryConfig = {
                    discoveryPort: 49497,
                    host: '0.0.0.0',
                    discoveryInterval: 5000,
                    deviceId: `device_${Date.now()}`,
                    deviceName: 'Lama Device',
                    deviceType: 'mobile',
                    capabilities: { basicTransfer: true },
                    version: '1.0.0'
                };
                
                // Set QuicModel in DeviceDiscoveryModel before initialization
                const deviceDiscoveryModel = DeviceDiscoveryModel.getInstance();
                deviceDiscoveryModel.setQuicModel(this.quicModel);
                
                // Now initialize DeviceDiscoveryModel with complete config
                console.log('[AppModel] Initializing DeviceDiscoveryModel with config:', discoveryConfig);
                await deviceDiscoveryModel.init();
                
                // Start discovery with the SAME config to ensure consistency
                console.log('[AppModel] Starting device discovery with same config');
                await deviceDiscoveryModel.startDiscovery(discoveryConfig);
                console.log('[AppModel] Device discovery started successfully');
            } catch (deviceError) {
                console.error('[AppModel] Error setting up device discovery:', deviceError);
            }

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
    async createUdpSocket(options: UDPSocketOptions = {}): Promise<UDPSocket> {
        return await this.quicModel.createUdpSocket(options);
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
        // Clean up device discovery service
        if (this.deviceDiscoveryService) {
            this.deviceDiscoveryService.dispose();
            this.deviceDiscoveryService = undefined;
        }
        
        // ... existing cleanup code ...
    }

    /**
     * Initialize the QUIC model
     */
    private async initQuicModel(): Promise<void> {
        console.log('[AppModel] Initializing QUIC model');
        
        // Set a timeout for the entire initialization process
        const timeout = setTimeout(() => {
            console.warn('[AppModel] QuicModel initialization timed out, continuing app startup anyway');
            // We don't need to do anything else here, just let the app continue
        }, 7000); // 7 seconds should be enough
        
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
            clearTimeout(timeout);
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
}

export interface UDPSocketOptions extends UdpSocketOptions {}
export interface UDPSocket extends UdpSocket {} 
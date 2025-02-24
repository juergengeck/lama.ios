import { Model } from '@refinio/one.models/lib/models/Model.js';
import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import Notifications from '@refinio/one.models/lib/models/Notifications.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { JournalModel } from './journal/JournalModel';
import { LLMManager } from './llm/LLMManager';
import { AIAssistantModel } from './AIAssistantModel';
import type { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import type { AuthState, AuthEvent } from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type Authenticator from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import { getInstanceIdHash } from '@refinio/one.core/lib/instance.js';
import PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { SettingsManager } from '../settings/SettingsManager';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { TopicModelExtended } from './TopicModelExtended';
import type { Settings } from '@src/settings/types';
import IoMManager from '@refinio/one.models/lib/models/IoM/IoMManager.js';
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import { DeviceDiscoveryManager } from './device/DeviceDiscoveryManager';

/**
 * The main application model that manages questionnaires and user data.
 */
export class AppModel extends Model {
    // Core infrastructure - created in constructor
    private _propertyTree: PropertyTreeStore;
    private _settingsManager: SettingsManager;
    private _leuteModel: LeuteModel;
    private _channelManager: ChannelManager;
    private _questionnaireModel: QuestionnaireModel;
    private _topicModel: TopicModelExtended;
    private _notifications: Notifications;
    private _journalModel: JournalModel | null = null;
    private _iom: IoMManager;
    private _connections: ConnectionsModel;
    private readonly _commServerUrl: string;
    
    // Runtime models - initialized after auth
    private _modelManager?: LLMManager;
    
    // Runtime state
    private _profile?: ProfileModel;
    private _auth?: Authenticator;

    // Events
    public readonly onUpdated = new OEvent<() => void>();
    public readonly onModelManagerReady = new OEvent<() => void>();
    public readonly onJournalReady = new OEvent<() => void>();
    public readonly onTopicReady = new OEvent<() => void>();
    public readonly onPropertyTreeReady = new OEvent<() => void>();
    public readonly onError = new OEvent<(error: Error) => void>();

    // State tracking
    private _isModelManagerReady = false;
    private _isInitializing = false;
    private _isShuttingDown = false;

    private _initializationPromise: Promise<void> | null = null;

    protected readonly personId: SHA256IdHash<Person>;

    private initialized = false;

    private _deviceDiscovery: DeviceDiscoveryManager | undefined;

    constructor(personId: SHA256IdHash<Person>, commServerUrl: string) {
        super();
        this.personId = personId;
        this._commServerUrl = commServerUrl;
        
        // Initialize PropertyTreeStore early since it doesn't require crypto
        const instanceId = getInstanceIdHash();
        if (!instanceId) {
            throw new Error('Instance ID not available');
        }
        this._propertyTree = new PropertyTreeStore(instanceId);
        this._settingsManager = new SettingsManager(this._propertyTree);

        // Initialize core infrastructure
        this._leuteModel = new LeuteModel(this._commServerUrl, true);
        this._channelManager = new ChannelManager(this._leuteModel);
        this._questionnaireModel = new QuestionnaireModel(this._channelManager);
        this._topicModel = new TopicModelExtended(this._channelManager, this._leuteModel);
        this._notifications = new Notifications(this._channelManager);
        this._iom = new IoMManager(this._leuteModel, this._commServerUrl);
        
        // Initialize connections model
        this._connections = new ConnectionsModel(this._leuteModel, {
            commServerUrl: this._commServerUrl,
            acceptIncomingConnections: true,
            acceptUnknownInstances: true,
            acceptUnknownPersons: false,
            allowPairing: true,
            allowDebugRequests: true,
            pairingTokenExpirationDuration: 60000 * 15, // 15 minutes for pairing token expiration
            establishOutgoingConnections: true
        });

        // Ensure all core models are initialized
        if (!this._leuteModel || !this._channelManager || !this._questionnaireModel || 
            !this._topicModel || !this._notifications || !this._iom || !this._connections) {
            throw new Error('Failed to initialize core infrastructure');
        }
    }

    // Public getters with null checks
    public get leuteModel(): LeuteModel {
        if (!this._leuteModel) throw new Error('LeuteModel not initialized');
        return this._leuteModel;
    }

    public get channelManager(): ChannelManager {
        if (!this._channelManager) throw new Error('ChannelManager not initialized');
        return this._channelManager;
    }

    public get questionnaireModel(): QuestionnaireModel {
        if (!this._questionnaireModel) throw new Error('QuestionnaireModel not initialized');
        return this._questionnaireModel;
    }

    public get topicModel(): TopicModelExtended {
        if (!this._topicModel) throw new Error('TopicModel not initialized');
        return this._topicModel;
    }

    public get notifications(): Notifications {
        if (!this._notifications) throw new Error('Notifications not initialized');
        return this._notifications;
    }

    public get journalModel(): JournalModel {
        if (!this._journalModel) throw new Error('JournalModel not initialized');
        return this._journalModel;
    }

    public get iom(): IoMManager {
        if (!this._iom) throw new Error('IoMManager not initialized');
        return this._iom;
    }

    /**
     * Get the settings manager instance
     * @throws Error if settings manager is not initialized
     */
    public get settingsManager(): SettingsManager {
        if (!this._settingsManager) {
            throw new Error('SettingsManager not initialized');
        }
        return this._settingsManager;
    }

    /**
     * Get the property tree instance
     * @deprecated Use settingsManager instead
     */
    public get propertyTree(): PropertyTreeStore {
        if (!this._propertyTree) {
            throw new Error('Property tree not initialized');
        }
        return this._propertyTree;
    }

    // Add getter for connections
    public get connections(): ConnectionsModel {
        if (!this._connections) throw new Error('ConnectionsModel not initialized');
        return this._connections;
    }

    /**
     * Initialize the application model and its components
     */
    public async init(): Promise<void> {
        const startTime = Date.now();
        console.log('[AppModel] INITIALIZATION START:', {
            currentState: this.state.currentState,
            isInitializing: this._isInitializing,
            isShuttingDown: this._isShuttingDown,
            timestamp: startTime,
            state: 'starting'
        });

        // Only initialize once
        if (this.state.currentState === 'Initialised') {
            console.log('[AppModel] INITIALIZATION SKIPPED:', {
                reason: 'already initialized',
                timestamp: Date.now() - startTime,
                state: 'skipped'
            });
            return;
        }

        if (this._isInitializing) {
            console.log('[AppModel] INITIALIZATION SKIPPED:', {
                reason: 'already in progress',
                timestamp: Date.now() - startTime,
                state: 'skipped'
            });
            return;
        }

        this._isInitializing = true;

        try {
            // 1. Initialize core infrastructure
            console.log('[AppModel] CORE INIT START:', {
                timestamp: Date.now() - startTime,
                state: 'core_starting'
            });

            await this._leuteModel.init();
            console.log('[AppModel] LEUTE MODEL READY:', {
                timestamp: Date.now() - startTime,
                state: 'leute_ready'
            });
            
            await this._channelManager.init();
            console.log('[AppModel] CHANNEL MANAGER READY:', {
                timestamp: Date.now() - startTime,
                state: 'channel_ready'
            });

            // Initialize IoM after LeuteModel
            await this._iom.init();
            console.log('[AppModel] IoM READY:', {
                timestamp: Date.now() - startTime,
                state: 'iom_ready'
            });

            // Get IoM group for device management
            const iomGroup = await this._iom.iomGroup();
            console.log('[AppModel] IoM GROUP READY:', {
                groupId: iomGroup.groupIdHash,
                timestamp: Date.now() - startTime,
                state: 'iom_group_ready'
            });

            console.log('[AppModel] CORE INFRASTRUCTURE READY:', {
                timestamp: Date.now() - startTime,
                state: 'core_ready'
            });

            // 2. Get user profile
            console.log('[AppModel] PROFILE INIT START:', {
                timestamp: Date.now() - startTime,
                state: 'profile_starting'
            });

            const me = await this._leuteModel.me();
            if (!me) {
                const error = 'Failed to get user';
                console.error('[AppModel] PROFILE INIT FAILED:', {
                    error,
                    timestamp: Date.now() - startTime,
                    state: 'error'
                });
                throw new Error(error);
            }
            console.log('[AppModel] USER RETRIEVED:', {
                timestamp: Date.now() - startTime,
                state: 'user_ready'
            });

            const mainIdentity = await me.mainIdentity();
            if (!mainIdentity) {
                const error = 'Failed to get main identity';
                console.error('[AppModel] PROFILE INIT FAILED:', {
                    error,
                    timestamp: Date.now() - startTime,
                    state: 'error'
                });
                throw new Error(error);
            }
            console.log('[AppModel] IDENTITY RETRIEVED:', {
                timestamp: Date.now() - startTime,
                state: 'identity_ready'
            });
            
            this._profile = await me.mainProfile();
            if (!this._profile) {
                const error = 'Failed to get user profile';
                console.error('[AppModel] PROFILE INIT FAILED:', {
                    error,
                    timestamp: Date.now() - startTime,
                    state: 'error'
                });
                throw new Error(error);
            }
            console.log('[AppModel] PROFILE READY:', {
                timestamp: Date.now() - startTime,
                state: 'profile_ready'
            });

            // 3. Initialize models
            console.log('[AppModel] MODELS INIT START:', {
                timestamp: Date.now() - startTime,
                state: 'models_starting'
            });
            await this.initializeModels();
            console.log('[AppModel] MODELS READY:', {
                timestamp: Date.now() - startTime,
                state: 'models_ready'
            });

            // 4. Initialize settings manager
            if (!this._settingsManager && this._propertyTree) {
                console.log('[AppModel] SETTINGS INIT START:', {
                    timestamp: Date.now() - startTime,
                    state: 'settings_starting'
                });
                this._settingsManager = new SettingsManager(this._propertyTree);
                await this._settingsManager.initialize();
                console.log('[AppModel] SETTINGS READY:', {
                    timestamp: Date.now() - startTime,
                    state: 'settings_ready'
                });

                // Initialize device discovery after settings are ready
                console.log('[AppModel] DEVICE DISCOVERY INIT START:', {
                    timestamp: Date.now() - startTime,
                    state: 'device_discovery_starting'
                });
                const deviceSettings = await this._settingsManager.getValue('device');
                this._deviceDiscovery = new DeviceDiscoveryManager({
                    discoveryPort: 49497,  // Always use port 49497 to match ESP32 firmware
                    host: '0.0.0.0',
                    maxDatagramSize: 1500
                });
                console.log('[AppModel] DEVICE DISCOVERY READY:', {
                    timestamp: Date.now() - startTime,
                    state: 'device_discovery_ready'
                });
            } else {
                console.log('[AppModel] SETTINGS INIT SKIPPED:', {
                    hasManager: !!this._settingsManager,
                    hasPropertyTree: !!this._propertyTree,
                    timestamp: Date.now() - startTime,
                    state: 'settings_skipped'
                });
            }

            // 5. Initialize AI system
            if (this._profile && this._channelManager && this._leuteModel && this._topicModel && this._settingsManager) {
                console.log('[AppModel] AI SYSTEM INIT START:', {
                    timestamp: Date.now() - startTime,
                    state: 'ai_starting'
                });
                try {
                    this._modelManager = await LLMManager.getInstance(
                        this._profile.personId,
                        this._channelManager,
                        this._leuteModel,
                        this._topicModel,
                        this._settingsManager
                    );
                    this._isModelManagerReady = true;
                    this.onModelManagerReady.emit();
                    console.log('[AppModel] AI SYSTEM READY:', {
                        timestamp: Date.now() - startTime,
                        state: 'ai_ready'
                    });
                } catch (error) {
                    console.error('[AppModel] AI SYSTEM INIT FAILED:', {
                        error: error instanceof Error ? error.message : 'Unknown error',
                        stack: error instanceof Error ? error.stack : undefined,
                        timestamp: Date.now() - startTime,
                        state: 'error'
                    });
                }
            } else {
                console.log('[AppModel] AI SYSTEM INIT SKIPPED:', {
                    hasProfile: !!this._profile,
                    hasChannelManager: !!this._channelManager,
                    hasLeuteModel: !!this._leuteModel,
                    hasTopicModel: !!this._topicModel,
                    hasSettingsManager: !!this._settingsManager,
                    timestamp: Date.now() - startTime,
                    state: 'ai_skipped'
                });
            }

            this.state.triggerEvent('init');
            this._isInitializing = false;
            console.log('[AppModel] INITIALIZATION COMPLETE:', {
                duration: Date.now() - startTime,
                state: 'complete'
            });
            
        } catch (error) {
            this._isInitializing = false;
            console.error('[AppModel] INITIALIZATION FAILED:', {
                error: error instanceof Error ? error.message : 'Unknown error',
                stack: error instanceof Error ? error.stack : undefined,
                timestamp: Date.now() - startTime,
                state: 'error'
            });
            throw error;
        }
    }

    private async initializeModels(): Promise<void> {
        if (!this._channelManager || !this._leuteModel) {
            throw new Error('Required dependencies not initialized');
        }

        // Create and initialize models in sequence
        console.log('[AppModel] Initializing models in sequence...');
        
        // Initialize JournalModel first since it's critical
        this._journalModel = new JournalModel(this._channelManager, this._leuteModel);
        await this._journalModel.init();
        this.onJournalReady.emit();
        
        // Then initialize other models
        this._questionnaireModel = new QuestionnaireModel(this._channelManager);
        await this._questionnaireModel.init();
        
        this._topicModel = new TopicModelExtended(this._channelManager, this._leuteModel);
        await this._topicModel.init();
        this.onTopicReady.emit();
        
        this._notifications = new Notifications(this._channelManager);
    }

    public async shutdown(): Promise<void> {
        if (this._isShuttingDown) {
            console.log('[AppModel] Shutdown already in progress');
            return;
        }

        this._isShuttingDown = true;
        console.log('[AppModel] Starting shutdown');
        try {
            // Wait for any ongoing initialization to complete
            if (this._initializationPromise) {
                try {
                    await this._initializationPromise;
                } catch {
                    // Ignore initialization errors during shutdown
                }
            }

            // Shutdown in reverse order
            if (this._journalModel) {
                await this._journalModel.shutdown();
            }
            if (this._iom) {
                await this._iom.shutdown();
            }
            await this.topicModel.shutdown();
            await this.questionnaireModel.shutdown();
            await this.channelManager.shutdown();
            await this.leuteModel.shutdown();

            // Clear model manager
            this._modelManager = undefined;
            this._isModelManagerReady = false;
            this._initializationPromise = null;
            
            // Finally trigger state change
            this.state.triggerEvent('shutdown');
            console.log('[AppModel] Shutdown complete');

        } catch (error) {
            console.error('[AppModel] Shutdown failed:', error);
            if (error instanceof Error) {
                console.error('[AppModel] Error stack:', error.stack);
            }
            throw error;
        } finally {
            this._isShuttingDown = false;
        }
    }

    /**
     * Get the current LLM manager instance
     * This will return undefined if the manager is not initialized
     */
    public get modelManager(): LLMManager | undefined {
        return this._modelManager;
    }

    /**
     * Get or initialize the LLM manager instance
     */
    public async getModelManager(): Promise<LLMManager> {
        if (!this._profile) {
            console.error('[AppModel] Cannot get LLMManager - profile not available');
            throw new Error('Profile not available - please log in');
        }

        if (this._modelManager?.state.currentState === 'Initialised') {
            return this._modelManager;
        }

        if (!this._modelManager && this._profile && this._channelManager && this._leuteModel && this._topicModel && this._settingsManager) {
            console.log('[AppModel] Initializing AI system...');
            this._modelManager = await LLMManager.getInstance(
                this._profile.personId,
                this._channelManager,
                this._leuteModel,
                this._topicModel,
                this._settingsManager
            );
            this._isModelManagerReady = true;
            this.onModelManagerReady.emit();
            console.log('[AppModel] AI system initialized');
        }

        if (!this._modelManager) {
            console.error('[AppModel] LLMManager not available after initialization');
            throw new Error('LLMManager not available');
        }

        return this._modelManager;
    }

    /**
     * Set the authenticator instance for this model
     */
    public setAuth(auth: Authenticator): void {
        this._auth = auth;
    }

    /**
     * Get the current authenticator instance
     */
    public get auth(): Authenticator {
        if (!this._auth) {
            throw new Error('Authenticator not set');
        }
        return this._auth;
    }

    /**
     * Get the current owner information
     * @throws Error if profile is not available
     */
    public get owner(): { personId: string } {
        if (!this._profile) {
            throw new Error('Profile not available');
        }
        return { personId: this._profile.personId };
    }

    public getPersonId(): SHA256IdHash<Person> {
        return this.personId;
    }

    /**
     * Get the device discovery manager instance
     * @throws Error if device discovery manager is not initialized
     */
    public get deviceDiscovery(): DeviceDiscoveryManager {
        if (!this._deviceDiscovery) {
            throw new Error('DeviceDiscoveryManager not initialized');
        }
        return this._deviceDiscovery;
    }
}
import { Model } from '@refinio/one.models/lib/models/Model.js';
import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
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
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';
import { SettingsManager } from '../settings/SettingsManager';
import { LeuteModelExtended } from './LeuteModelExtended';
import { TopicModelExtended } from './TopicModelExtended';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';

/**
 * The main application model that manages questionnaires and user data.
 */
export class AppModel extends Model {
    // Core infrastructure - created in constructor
    private _propertyTree: PropertyTreeStore | null = null;
    private _settingsManager: SettingsManager | null = null;
    private readonly _leuteModel: LeuteModelExtended;
    private readonly _channelManager: ChannelManager;
    private readonly _questionnaireModel: QuestionnaireModel;
    private readonly _topicModel: TopicModelExtended;
    private readonly _notifications: Notifications;
    private readonly _journalModel: JournalModel;
    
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

    constructor(commServerUrl: string) {
        super();
        
        // Initialize core infrastructure in correct order
        // First create LeuteModel without a ChannelManager
        this._leuteModel = new LeuteModelExtended(commServerUrl);
        
        // Then create ChannelManager with the LeuteModel reference
        this._channelManager = new ChannelManager(this._leuteModel);
        
        // Update LeuteModel with the ChannelManager reference
        this._leuteModel.setChannelManager(this._channelManager);
        
        // Create other models that depend on ChannelManager
        this._questionnaireModel = new QuestionnaireModel(this._channelManager);
        this._topicModel = new TopicModelExtended(this._channelManager, this._leuteModel);
        this._notifications = new Notifications(this._channelManager);
        this._journalModel = new JournalModel(this._channelManager, this._leuteModel);

        // Initialize PropertyTreeStore early
        const instanceId = getInstanceIdHash();
        if (!instanceId) {
            throw new Error('Instance ID not available');
        }
        this._propertyTree = new PropertyTreeStore(instanceId);
        this._settingsManager = new SettingsManager(this._propertyTree);
    }

    // Public getters for core infrastructure
    public get leuteModel(): LeuteModelExtended {
        return this._leuteModel;
    }

    public get channelManager(): ChannelManager {
        return this._channelManager;
    }

    public get questionnaireModel(): QuestionnaireModel {
        return this._questionnaireModel;
    }

    public get topicModel(): TopicModelExtended {
        return this._topicModel;
    }

    public get notifications(): Notifications {
        return this._notifications;
    }

    public get journalModel(): JournalModel {
        return this._journalModel;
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

    /**
     * Wait for channel manager to be fully ready and operational
     */
    private async waitForChannelManager(timeoutMs: number = 10000): Promise<void> {
        console.log('[AppModel] Waiting for channel manager to be ready...');
        
        return new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error('ChannelManager ready wait timeout'));
            }, timeoutMs);

            // Listen for channel updates
            const unsubscribe = this.channelManager.onUpdated(() => {
                // Check if we can query channels
                this.channelManager.channels({}).then(channels => {
                    if (channels !== undefined) {
                        clearTimeout(timeout);
                        unsubscribe();
                        console.log('[AppModel] Channel manager is ready');
                        resolve();
                    }
                }).catch(error => {
                    console.log('[AppModel] Channel manager not ready yet:', error);
                });
            });

            // Also try immediately in case it's already ready
            this.channelManager.channels({}).then(channels => {
                if (channels !== undefined) {
                    clearTimeout(timeout);
                    unsubscribe();
                    console.log('[AppModel] Channel manager is ready');
                    resolve();
                }
            }).catch(() => {
                // Ignore error, we'll wait for the event
            });

            // Handle shutdown
            if (this._isShuttingDown) {
                clearTimeout(timeout);
                unsubscribe();
                reject(new Error('Shutdown requested'));
            }
        });
    }

    /**
     * Wait for LeuteModel to be fully initialized and ready
     */
    private async waitForLeuteModel(timeoutMs: number = 10000): Promise<void> {
        console.log('[AppModel] Waiting for LeuteModel to be ready...');
        
        return new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error('LeuteModel ready wait timeout'));
            }, timeoutMs);

            // Listen for state changes
            const unsubscribe = this.leuteModel.state.onStateChange.listen((state) => {
                if (state === 'Initialised') {
                    clearTimeout(timeout);
                    unsubscribe();
                    console.log('[AppModel] LeuteModel state machine ready');
                    resolve();
                }
            });

            // Check current state in case it's already ready
            if (this.leuteModel.state.currentState === 'Initialised') {
                clearTimeout(timeout);
                unsubscribe();
                console.log('[AppModel] LeuteModel state machine ready');
                resolve();
            }

            // Handle shutdown
            if (this._isShuttingDown) {
                clearTimeout(timeout);
                unsubscribe();
                reject(new Error('Shutdown requested'));
            }
        });
    }

    /**
     * Initialize the application model and its components
     */
    public async init(): Promise<void> {
        // Only initialize once
        if (this.state.currentState === 'Initialised') {
            console.log('[AppModel] Already initialized');
            return;
        }

        // Assert we're in the correct state
        this.state.assertCurrentState('Uninitialised');

        try {
            console.log('[AppModel] Starting initialization');
            console.log('[AppModel] Current state:', {
                leuteModelState: this.leuteModel?.state?.currentState,
                channelManagerReady: !!this.channelManager,
                settingsManager: !!this._settingsManager,
                propertyTree: !!this._propertyTree,
                profile: !!this._profile
            });
            
            // Initialize core infrastructure first
            console.log('[AppModel] Initializing core infrastructure...');
            await this.channelManager.init();
            await this.leuteModel.init();
            
            // Wait for core models to be ready
            console.log('[AppModel] Waiting for core models to be ready...');
            await Promise.all([
                this.waitForChannelManager(),
                this.waitForLeuteModel()
            ]);
            
            // Initialize settings manager early
            if (!this._settingsManager && this._propertyTree) {
                console.log('[AppModel] Initializing settings manager');
                this._settingsManager = new SettingsManager(this._propertyTree);
                await this._settingsManager.initializeCore().catch(error => {
                    console.log('[AppModel] Note: Settings initialization failed:', error);
                });
            }

            if (!this._settingsManager) {
                throw new Error('Settings manager initialization failed');
            }
            
            // Get user profile
            console.log('[AppModel] Getting user profile...');
            const me = await this.leuteModel.me();
            console.log('[AppModel] Me object state:', {
                exists: !!me,
                hasMainIdentity: !!(me && me.mainIdentity),
                hasMainProfile: !!(me && me.mainProfile),
                identityCount: me?.identities()?.length ?? 0
            });

            if (!me) {
                throw new Error('Failed to get user');
            }

            // Get main identity (this is just the ID)
            const mainIdentity = await me.mainIdentity();
            console.log('[AppModel] Main identity:', mainIdentity?.slice(0, 8));

            if (!mainIdentity) {
                throw new Error('Failed to get main identity');
            }
            
            // Get the actual profile
            this._profile = await me.mainProfile();
            const displayName = await me.getMainProfileDisplayName();
            console.log('[AppModel] Profile state:', {
                exists: !!this._profile,
                id: this._profile?.idHash?.slice(0, 8),
                personId: this._profile?.personId?.slice(0, 8),
                name: displayName
            });

            if (!this._profile) {
                throw new Error('Failed to get user profile');
            }

            console.log('[AppModel] User profile ready');

            // Initialize models in sequence
            console.log('[AppModel] Initializing models...');
            
            if (this.questionnaireModel) {
                console.log('[AppModel] Initializing questionnaire model...');
                await this.questionnaireModel.init();
            }
            
            if (this.topicModel) {
                console.log('[AppModel] Initializing topic model...');
                await this.topicModel.init();
                this.onTopicReady.emit();
            }
            
            if (this._journalModel) {
                console.log('[AppModel] Initializing journal model...');
                await this._journalModel.init();
                this.onJournalReady.emit();
            }

            // Initialize AI system last, after all identities are ready
            try {
                console.log('[AppModel] Starting AI system initialization...');
                await this.initializeAISystem();
            } catch (error) {
                console.log('[AppModel] Note: AI system initialization failed:', error);
                if (error instanceof Error) {
                    console.log('[AppModel] AI system error stack:', error.stack);
                }
            }

            // Finally trigger state change
            console.log('[AppModel] Initialization complete');
            this.state.triggerEvent('init');
            
        } catch (error) {
            console.error('[AppModel] Initialization failed:', error);
            if (error instanceof Error) {
                console.error('[AppModel] Error stack:', error.stack);
            }
            throw error;
        }
    }

    private async initializeAISystem(): Promise<void> {
        try {
            if (!this._profile) {
                console.log('[AppModel] No profile available - skipping AI initialization');
                return;
            }

            console.log('[AppModel] Starting AI system initialization...');
            
            // Get or create LLM manager
            this._modelManager = await LLMManager.getInstance(
                this._profile.personId,
                this._channelManager,
                this._leuteModel,
                this._topicModel,
                this._settingsManager!
            );

            // Initialize the manager
            await this._modelManager.init();
            
            console.log('[AppModel] AI system initialized');
            this.onModelManagerReady.emit();

        } catch (error) {
            console.log('[AppModel] Note: AI system initialization failed:', error);
            if (error instanceof Error) {
                console.log('[AppModel] AI system error stack:', error.stack);
            }
        }
    }

    public async shutdown(): Promise<void> {
        if (this._isShuttingDown) {
            console.log('[AppModel] Shutdown already in progress');
            return;
        }

        this._isShuttingDown = true;
        console.log('[AppModel] Starting shutdown');
        try {
            // Shutdown in reverse order
            if (this._journalModel) {
                await this._journalModel.shutdown();
            }
            await this.topicModel.shutdown();
            await this.questionnaireModel.shutdown();
            await this.channelManager.shutdown();
            await this.leuteModel.shutdown();

            // Clear model manager
            this._modelManager = undefined;
            this._isModelManagerReady = false;
            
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
     */
    public get modelManager(): LLMManager | undefined {
        return this._modelManager;
    }

    /**
     * Get or initialize the LLM manager instance
     * Required by the Model interface
     * 
     * This method ensures:
     * 1. We have a valid owner profile and ID
     * 2. The LLMManager is properly initialized with all dependencies
     * 3. The manager is a singleton instance
     * 
     * @throws Error if:
     * - Profile is not available (not logged in or initialized)
     * - Required dependencies are missing
     * - Initialization fails
     */
    public getModelManager(): LLMManager {
        // First verify we have a profile, which is required for the owner ID
        if (!this._profile) {
            console.error('[AppModel] Cannot get LLMManager - profile not available');
            throw new Error('Profile not available - please log in');
        }

        // Get or create the manager instance
        if (!this._modelManager) {
            console.log('[AppModel] Initializing LLMManager with:', {
                hasProfile: !!this._profile,
                profileId: this._profile.idHash,
                personId: this._profile.personId,
                hasChannelManager: !!this._channelManager,
                hasLeuteModel: !!this._leuteModel,
                hasTopicModel: !!this._topicModel,
                hasSettingsManager: !!this._settingsManager
            });

            // Verify all required dependencies are available
            if (!this._channelManager || !this._leuteModel || !this._topicModel || !this._settingsManager) {
                console.error('[AppModel] Cannot initialize LLMManager - missing dependencies');
                throw new Error('Required services not available');
            }

            // Initialize the manager with the owner's person ID and all required dependencies
            LLMManager.getInstance(
                this._profile.personId,
                this._channelManager,
                this._leuteModel,
                this._topicModel,
                this._settingsManager
            ).then(manager => {
                console.log('[AppModel] LLMManager initialized successfully');
                this._modelManager = manager;
                this._isModelManagerReady = true;
                this.onModelManagerReady.emit();
            }).catch(error => {
                console.error('[AppModel] Failed to initialize LLMManager:', error);
                this._isModelManagerReady = false;
                this.onError.emit(error instanceof Error ? error : new Error('Failed to initialize LLMManager'));
            });
        }

        // Return the manager instance
        if (!this._modelManager) {
            console.error('[AppModel] LLMManager not available');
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
}
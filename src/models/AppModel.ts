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
    private _leuteModel: LeuteModelExtended | null = null;
    private _channelManager: ChannelManager | null = null;
    private _questionnaireModel: QuestionnaireModel | null = null;
    private _topicModel: TopicModelExtended | null = null;
    private _notifications: Notifications | null = null;
    private _journalModel: JournalModel | null = null;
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

    constructor(commServerUrl: string) {
        super();
        this._commServerUrl = commServerUrl;
        
        // Initialize PropertyTreeStore early since it doesn't require crypto
        const instanceId = getInstanceIdHash();
        if (!instanceId) {
            throw new Error('Instance ID not available');
        }
        this._propertyTree = new PropertyTreeStore(instanceId);
        this._settingsManager = new SettingsManager(this._propertyTree);
    }

    // Public getters with null checks
    public get leuteModel(): LeuteModelExtended {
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
    private async waitForChannelManager(): Promise<void> {
        // Check if we can query channels
        try {
            const channels = await this.channelManager.channels({});
            if (channels !== undefined) return;
        } catch {
            // Not ready yet
        }
        
        return new Promise((resolve, reject) => {
            const unsubscribe = this.channelManager.onUpdated.listen(() => {
                // Check if we can query channels
                this.channelManager.channels({}).then(channels => {
                    if (channels !== undefined) {
                        unsubscribe();
                        resolve();
                    }
                }).catch(err => reject(err));
            });
        });
    }

    /**
     * Wait for LeuteModel to be fully initialized and ready
     */
    private async waitForLeuteModel(): Promise<void> {
        if (this.leuteModel.state.currentState === 'Initialised') return;

        return new Promise((resolve, reject) => {
            const unsubscribe = this.leuteModel.state.onStateChange.listen((state: string) => {
                if (state === 'Initialised') {
                    unsubscribe();
                    resolve();
                } else if (state === 'Error') {
                    unsubscribe();
                    reject(new Error('LeuteModel failed to initialize'));
                }
            });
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

        try {
            console.log('[AppModel] Starting initialization');
            
            // 1. Initialize settings manager first - both core and runtime
            if (!this._settingsManager && this._propertyTree) {
                console.log('[AppModel] Initializing settings manager...');
                this._settingsManager = new SettingsManager(this._propertyTree);
                await this._settingsManager.initializeCore();
                console.log('[AppModel] Core settings initialized, initializing runtime settings...');
                await this._settingsManager.initialize();
            }
            
            // 2. Initialize core infrastructure
            console.log('[AppModel] Initializing core infrastructure...');
            this._leuteModel = new LeuteModelExtended(this._commServerUrl);
            await this._leuteModel.init();
            
            this._channelManager = new ChannelManager(this._leuteModel);
            await this._channelManager.init();
            
            this._leuteModel.setChannelManager(this._channelManager);

            // 3. Get user profile
            console.log('[AppModel] Getting user profile...');
            const me = await this._leuteModel.me();
            if (!me) throw new Error('Failed to get user');

            const mainIdentity = await me.mainIdentity();
            if (!mainIdentity) throw new Error('Failed to get main identity');
            
            this._profile = await me.mainProfile();
            if (!this._profile) throw new Error('Failed to get user profile');

            // 4. Initialize models
            await this.initializeModels();

            // 5. Initialize AI system
            try {
                await this.initializeAISystem();
            } catch (error) {
                console.warn('[AppModel] Note: AI system initialization failed:', error);
            }

            console.log('[AppModel] Initialization complete');
            this.state.triggerEvent('init');
            
        } catch (error) {
            console.error('[AppModel] Initialization failed:', error);
            throw error;
        }
    }

    private async initializeAISystem(): Promise<void> {
        if (!this._settingsManager) {
            throw new Error('Settings manager not initialized');
        }

        if (!this._channelManager || !this._leuteModel || !this._topicModel || !this._profile) {
            throw new Error('Required dependencies not initialized');
        }

        try {
            // Initialize AI system
            this._modelManager = new LLMManager(
                this._profile.personId,
                this._channelManager,
                this._leuteModel,
                this._topicModel,
                this._settingsManager
            );
            await this._modelManager.init();

            this._isModelManagerReady = true;
            this.onModelManagerReady.emit();

        } catch (error) {
            console.error('[AppModel] AI system initialization failed:', error);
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
    public async getModelManager(): Promise<LLMManager> {
        // First verify we have a profile, which is required for the owner ID
        if (!this._profile) {
            console.error('[AppModel] Cannot get LLMManager - profile not available');
            throw new Error('Profile not available - please log in');
        }

        // Return existing manager if available and initialized
        if (this._modelManager?.state.currentState === 'Initialised') {
            return this._modelManager;
        }

        // Initialize the AI system if needed
        await this.initializeAISystem();

        // At this point initialization should be complete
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
}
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
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import { getStorageDir } from '@refinio/one.core/lib/system/storage-base';
import { STORAGE } from '@refinio/one.core/lib/storage-base-common.js';

/**
 * The main application model that manages questionnaires and user data.
 */
export class AppModel extends Model {
    // Core models
    public readonly questionnaireModel: QuestionnaireModel;
    public readonly leuteModel: LeuteModel;
    public readonly channelManager: ChannelManager;
    public readonly topicModel: TopicModel;
    public readonly notifications: Notifications;
    public journalModel: JournalModel;
    public aiAssistantModel: AIAssistantModel;
    private _modelManager?: LLMManager;
    public profile!: ProfileModel;
    private _propertyTree: PropertyTreeStore;
    
    // Authentication
    public authState!: StateMachine<AuthState, AuthEvent>;
    private auth?: Authenticator;

    // Events for component readiness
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
        console.log('[AppModel] Starting construction');

        // Get instance ID first - this is required for everything else
        const instanceId = getInstanceIdHash();
        if (!instanceId) {
            throw new Error('Instance ID not available');
        }

        try {
            // Initialize PropertyTreeStore first since other components may need it
            this._propertyTree = new PropertyTreeStore(instanceId);

            // Initialize models that don't depend on PropertyTreeStore
            this.leuteModel = new LeuteModel(commServerUrl, true);
            this.channelManager = new ChannelManager(this.leuteModel);
            this.questionnaireModel = new QuestionnaireModel(this.channelManager);
            this.topicModel = new TopicModel(this.channelManager, this.leuteModel);
            this.notifications = new Notifications(this.channelManager);
            
            // Initialize journal model with channel manager
            this.journalModel = new JournalModel(this.channelManager);

            // Initialize AI assistant model with placeholder values
            this.aiAssistantModel = new AIAssistantModel(
                this.topicModel,
                this.leuteModel,
                this.channelManager,
                '' as SHA256IdHash<Person>,
                '' as SHA256IdHash<Profile>,
                this._propertyTree
            );

            console.log('[AppModel] Construction complete');
        } catch (error) {
            console.error('[AppModel] Construction failed:', error);
            throw error;
        }
    }

    /**
     * Initialize a component with proper error handling and logging
     */
    private async initializeComponent<T>(
        name: string,
        initFn: () => Promise<T>,
        timeoutMs: number = 10000
    ): Promise<T> {
        console.log(`[AppModel] Starting ${name} initialization`);
        try {
            const result = await Promise.race([
                initFn(),
                new Promise<never>((_, reject) => 
                    setTimeout(() => reject(new Error(`${name} initialization timeout`)), timeoutMs)
                )
            ]);
            console.log(`[AppModel] ${name} initialized successfully`);
            return result;
        } catch (error) {
            console.error(`[AppModel] ${name} initialization failed:`, error);
            this.onError.emit(error instanceof Error ? error : new Error(`${name} initialization failed`));
            throw error;
        }
    }

    /**
     * Get storage path for various components
     */
    private async getStoragePath(type: string): Promise<string> {
        const baseDir = await getStorageDir(STORAGE.PRIVATE);
        const path = `${baseDir}/${type}`;
        return path;
    }

    async init(): Promise<void> {
        if (this._isInitializing) {
            console.log('[AppModel] Initialization already in progress');
            return;
        }

        this._isInitializing = true;
        console.log('[AppModel] Starting initialization');

        try {
            // Initialize PropertyTreeStore first
            await this.initializeComponent('PropertyTreeStore', async () => {
                await this._propertyTree.init();
                await this.initializeSettings();
                this.onPropertyTreeReady.emit();
            });

            // Verify auth is set
            if (!this.auth) {
                throw new Error('Cannot initialize app model - auth not set');
            }

            // Initialize base models in sequence
            await this.initializeComponent('LeuteModel', async () => {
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
            });

            // Initialize channel manager
            await this.initializeComponent('ChannelManager', async () => {
                await this.channelManager.init();
            });

            // Get profile after LeuteModel is ready
            const me = await this.leuteModel.me();
            this.profile = await me.mainProfile();

            // Create and verify journal channel
            await this.initializeComponent('JournalChannel', async () => {
                const mainIdentity = await this.leuteModel.myMainIdentity();
                this.channelManager.defaultOwner = mainIdentity;
                const journalChannel = await this.channelManager.createChannel('journal', undefined);
                
                // Verify channel exists
                const channels = await this.channelManager.channels({ channelId: 'journal' });
                if (!channels || channels.length === 0) {
                    throw new Error('Failed to create journal channel');
                }
            });

            // Initialize dependent models
            await this.initializeComponent('TopicModel', async () => {
                await this.topicModel.init();
                this.onTopicReady.emit();
            });

            // Initialize journal model
            await this.initializeComponent('JournalModel', async () => {
                await this.journalModel.init();
                await new Promise<void>((resolve, reject) => {
                    const unsubscribe = this.journalModel.onStateChange.listen((state) => {
                        if (state === 'ready') {
                            unsubscribe();
                            resolve();
                        } else if (state === 'error') {
                            unsubscribe();
                            reject(new Error('Journal model initialization failed'));
                        }
                    });
                    
                    // Check current state
                    const currentState = this.journalModel['state'];
                    if (currentState === 'ready') {
                        unsubscribe();
                        resolve();
                    } else if (currentState === 'error') {
                        unsubscribe();
                        reject(new Error('Journal model initialization failed'));
                    }
                });
                this.onJournalReady.emit();
            });

            // Initialize LLMManager
            try {
                const modelManager = await this.initializeComponent('LLMManager', async () => {
                    return await LLMManager.getInstance(
                        this.profile.personId,
                        this.channelManager,
                        this.leuteModel,
                        this.topicModel,
                        this._propertyTree
                    );
                });
                this.setModelManager(modelManager);
            } catch (modelError) {
                // Log but continue - AI features will be disabled
                console.log('[AppModel] Note: LLMManager initialization failed:', modelError);
            }

            // Initialize AI assistant model
            await this.initializeComponent('AIAssistantModel', async () => {
                this.aiAssistantModel = new AIAssistantModel(
                    this.topicModel,
                    this.leuteModel,
                    this.channelManager,
                    this.profile.personId,
                    this.profile.idHash,
                    this._propertyTree
                );

                // Initialize AI topics
                try {
                    await this.aiAssistantModel.initializeAITopics();
                } catch (topicError) {
                    console.log('[AppModel] Note: AI topics initialization failed:', topicError);
                }
            });

            // Finally trigger state change
            this.state.triggerEvent('init');
            console.log('[AppModel] Initialization complete');

        } catch (error) {
            console.error('[AppModel] Initialization failed:', error);
            this.onError.emit(error instanceof Error ? error : new Error('Initialization failed'));
            throw error;
        } finally {
            this._isInitializing = false;
        }
    }

    setAuth(auth: Authenticator) {
        this.auth = auth;
        this.authState = auth.authState;
    }

    /**
     * Initialize settings with default values if not already set
     */
    private async initializeSettings(): Promise<void> {
        if (!this._propertyTree) {
            throw new Error('PropertyTree not initialized');
        }
        
        try {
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
     * Shutdown the app model
     */
    public async shutdown(): Promise<void> {
        if (this._isShuttingDown) {
            console.log('[AppModel] Shutdown already in progress');
            return;
        }

        this._isShuttingDown = true;
        console.log('[AppModel] Starting shutdown');
        try {
            // Shutdown in reverse order
            await this.journalModel.shutdown();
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
} 
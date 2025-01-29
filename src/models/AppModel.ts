import { Model } from '@refinio/one.models/lib/models/Model.js';
import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import Notifications from '@refinio/one.models/lib/models/Notifications.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { JournalModel } from './journal/JournalModel';
import { ModelManager } from './ai/ModelManager';
import type { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import type { AuthState, AuthEvent } from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type Authenticator from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import { ensurePlatformLoaded } from '@refinio/one.core/lib/system/platform.js';
import PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import { getInstanceIdHash } from '@refinio/one.core/lib/instance.js';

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
    private _modelManager?: ModelManager;
    public profile!: ProfileModel;
    private _propertyTree?: PropertyTreeStore;
    public authState!: StateMachine<AuthState, AuthEvent>;
    private auth?: Authenticator;

    constructor(commServerUrl: string) {
        super();
        this.leuteModel = new LeuteModel(commServerUrl, true);
        this.channelManager = new ChannelManager(this.leuteModel);
        this.questionnaireModel = new QuestionnaireModel(this.channelManager);
        this.topicModel = new TopicModel(this.channelManager, this.leuteModel);
        this.notifications = new Notifications(this.channelManager);
        this.journalModel = new JournalModel([], this.channelManager);
    }

    setAuth(auth: Authenticator) {
        this.auth = auth;
        this.authState = auth.authState;
        
        // Ensure platform is loaded before accessing settings
        ensurePlatformLoaded();
        
        // Initialize property tree with instance ID
        const instanceId = getInstanceIdHash();
        if (!instanceId) {
            throw new Error('Instance ID not available');
        }
        this._propertyTree = new PropertyTreeStore(instanceId);
        
        // Set initial theme values if not already set
        this.initializeSettings();
    }

    /**
     * Initialize settings with default values if not already set
     */
    private async initializeSettings(): Promise<void> {
        try {
            if (!this._propertyTree) {
                throw new Error('PropertyTree not initialized');
            }
            
            await this._propertyTree.init();
            
            const darkMode = await this.getDarkMode();
            
            if (darkMode === null) {
                await this.setDarkMode(false);
            }
        } catch (error) {
            console.error('[AppModel] Failed to initialize settings:', error);
        }
    }

    /**
     * Get the current dark mode setting
     * @returns Promise<boolean | null> The current dark mode setting, or null if not set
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
     * @param value The dark mode value to set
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
     * Get the model manager instance
     */
    getModelManager(): ModelManager {
        if (!this._modelManager) {
            throw new Error('ModelManager not initialized');
        }
        return this._modelManager;
    }

    async init(): Promise<void> {
        if (!this.auth) {
            throw new Error('Cannot initialize model - auth not set');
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
        
        // Initialize ModelManager
        this._modelManager = await ModelManager.getInstance();
        
        await this.channelManager.init();
        
        // Then initialize dependent models
        await this.questionnaireModel.init();
        await this.topicModel.init();
        await this.journalModel.init();
        
        // Get profile after ensuring leute model is fully ready
        const me = await this.leuteModel.me();
        this.profile = await me.mainProfile();
        
        // Finally trigger state change
        this.state.triggerEvent('init');
        this.onUpdated.emit();
    }

    async shutdown(): Promise<void> {
        // Shutdown in reverse order
        await this.journalModel.shutdown();
        await this.topicModel.shutdown();
        await this.questionnaireModel.shutdown();
        await this.channelManager.shutdown();
        await this.leuteModel.shutdown();
        
        // Clear model manager and property tree
        this._modelManager = undefined;
        this._propertyTree = undefined;
        
        // Finally trigger state change
        this.state.triggerEvent('shutdown');
    }
} 
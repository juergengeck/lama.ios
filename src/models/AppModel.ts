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
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import type Authenticator from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';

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
    public readonly modelManager: ModelManager;
    public profile!: ProfileModel;
    public propertyTree!: PropertyTreeStore;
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
        this.modelManager = new ModelManager(this);
    }

    setAuth(auth: Authenticator) {
        this.auth = auth;
        this.propertyTree = auth.store;
        this.authState = auth.authState;
    }

    /**
     * Get the model manager instance
     */
    getModelManager(): ModelManager {
        return this.modelManager;
    }

    async init(): Promise<void> {
        if (!this.auth) {
            throw new Error('Cannot initialize model - auth not set');
        }

        // Initialize base models first
        await this.leuteModel.init();
        await this.channelManager.init();
        
        // Then initialize dependent models
        await this.questionnaireModel.init();
        await this.topicModel.init();
        await this.journalModel.init();
        
        // Get profile after leute model is initialized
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
        
        this.state.triggerEvent('shutdown');
        this.onUpdated.emit();
    }
} 
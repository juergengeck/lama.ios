/**
 * Model Base Class
 * 
 * Extends the base Model with additional functionality.
 */

import type {Model as BaseModel} from '@refinio/one.models/lib/models/Model.js';
import type QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type Notifications from '@refinio/one.models/lib/models/Notifications.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { JournalModel } from './journal/JournalModel';
import type { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import type { AuthState, AuthEvent } from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { LLMManager } from './llm/LLMManager';
import type { AIAssistantModel } from './AIAssistantModel';
import type { SettingsManager } from '../settings/SettingsManager';
import type { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';

export interface Model extends BaseModel {
    questionnaireModel: QuestionnaireModel;
    leuteModel: LeuteModel;
    topicModel: TopicModel;
    notifications: Notifications;
    journalModel: JournalModel;
    profile: ProfileModel;
    propertyTree: PropertyTreeStore;
    authState: StateMachine<AuthState, AuthEvent>;
    channelManager: ChannelManager;
    aiAssistantModel: AIAssistantModel;
    settingsManager: SettingsManager;
    owner: {
        personId: string;
    };
    getModelManager(): LLMManager;
    init(): Promise<void>;
    shutdown(): Promise<void>;
    onJournalReady: OEvent<() => void>;
}

export default Model; 
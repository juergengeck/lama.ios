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
import type JournalModel from '@refinio/one.models/lib/models/JournalModel.js';
import type { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import type { AuthState, AuthEvent } from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { LLMManager } from '../types/ai';
import type AIAssistantModel from './AIAssistantModel';
import { AppModel } from "./AppModel";
import { ChatModel } from "./chat/ChatModel";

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
    chatModel?: ChatModel;
    app: AppModel;
    getModelManager(): LLMManager;
    init(): Promise<void>;
    shutdown(): Promise<void>;
    
    // System topics
    everyoneTopic?: any;
    glueTopic?: any;
} 
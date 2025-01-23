/**
 * Model Base Class
 * 
 * Extends the base Model with additional functionality.
 */

import type {Model as BaseModel} from '@refinio/one.models/lib/models/Model.js';
import type QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import type {StudyParticipantRoleModel} from './roles/StudyParticipantRoleModel';

export interface Model extends BaseModel {
    questionnaireModel: QuestionnaireModel;
    studyParticipant: StudyParticipantRoleModel;
    init(): Promise<void>;
    shutdown(): Promise<void>;
} 
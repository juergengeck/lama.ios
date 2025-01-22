/**
 * Extended Model class for our application
 * 
 * Extends digionko's Model with additional functionality.
 */

import type {Model as BaseModel} from '@refinio/one.models/lib/models/Model.js';
import type QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel.js';
import type {StudyParticipantRoleModel} from './roles/StudyParticipantRoleModel';

export interface Model extends BaseModel {
    questionnaireModel: QuestionnaireModel;
    studyParticipant: StudyParticipantRoleModel;
} 
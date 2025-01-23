import type { Instance } from '@refinio/one.core/lib/recipes';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { BaseRoleModel } from './BaseRoleModel';
import { Role } from './role-utils';

export class StudyParticipantRoleModel extends BaseRoleModel {
    constructor(instance: Instance, leuteModel: LeuteModel) {
        super(instance, leuteModel, Role.STUDY_PARTICIPANT, 'lama');
    }
} 
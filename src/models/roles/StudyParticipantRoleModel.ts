/**
 * Study Participant Role Model
 * 
 * Manages study participant-specific functionality and group membership.
 * Instance is managed by MultiUser during login/initialization.
 */

import type { Instance } from '@refinio/one.core/lib/recipes';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { BaseRoleModel } from './BaseRoleModel';
import { Role } from './role-utils';
import { createGroupIfNotExist, addPersonToGroupByName, getGroupMembersByName } from '../../utils/groupUtils';

export class StudyParticipantRoleModel extends BaseRoleModel {
    private static readonly STUDY_PARTICIPANTS_GROUP = 'StudyParticipants';

    constructor(leuteModel: LeuteModel) {
        // Pass empty instance - real instance will be set by MultiUser during login
        super({} as Instance, leuteModel, Role.STUDY_PARTICIPANT, 'digionko');
    }

    /**
     * Initialize the study participant model
     */
    public async init(): Promise<void> {
        await super.init();
        await createGroupIfNotExist(StudyParticipantRoleModel.STUDY_PARTICIPANTS_GROUP);
    }

    /**
     * Shutdown the study participant model
     */
    public async shutdown(): Promise<void> {
        // Call parent shutdown first
        await super.shutdown();
        // No special cleanup needed for this class
    }

    /**
     * Make a person a study participant
     */
    public async makeStudyParticipant(personId: SHA256IdHash<Person>): Promise<void> {
        try {
            // Add to study participants group
            await addPersonToGroupByName(StudyParticipantRoleModel.STUDY_PARTICIPANTS_GROUP, personId);

            // Create study participant role certificate
            await this.assignRole(personId);
        } catch (error) {
            console.error('[StudyParticipantRoleModel] Error making study participant:', error);
            throw error;
        }
    }

    /**
     * Get study identity
     */
    public async getStudyIdentity(): Promise<SHA256IdHash<Person>> {
        const me = await this.leuteModel.me();
        const identities = me.identities();
        for (const identity of identities) {
            if (await this.hasRole(identity)) {
                return identity;
            }
        }
        throw new Error('Study identity not found');
    }
}

export default {
    StudyParticipantRoleModel,
};
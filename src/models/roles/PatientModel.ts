/**
 * Patient Role Model
 * 
 * Manages patient-specific functionality and group membership.
 */

import type { Instance } from '@refinio/one.core/lib/recipes';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { BaseRoleModel } from './BaseRoleModel';
import { Role } from './role-utils';
import GroupModel from '@refinio/one.models/lib/models/Leute/GroupModel';

export class PatientModel extends BaseRoleModel {
    private static readonly PATIENT_GROUP = 'patients';
    private patientGroup?: GroupModel;

    constructor(instance: Instance, leuteModel: LeuteModel) {
        super(instance, leuteModel, Role.PATIENT, 'digionko');
    }

    /**
     * Initialize the patient model
     */
    public async initialize(): Promise<void> {
        await super.initialize();
        this.patientGroup = await GroupModel.constructWithNewGroup(PatientModel.PATIENT_GROUP);
    }

    /**
     * Shutdown the patient model
     */
    public async shutdown(): Promise<void> {
        // No special cleanup needed
    }

    /**
     * Make a person a patient
     */
    public async makePatient(personId: SHA256IdHash<Person>): Promise<void> {
        try {
            if (!this.patientGroup) {
                throw new Error('Patient group not initialized');
            }

            // Add to patient group
            if (!this.patientGroup.persons.includes(personId)) {
                this.patientGroup.persons.push(personId);
                await this.patientGroup.saveAndLoad();
            }

            // Create patient role certificate
            await this.assignRole(personId);
        } catch (error) {
            console.error('[PatientModel] Error making patient:', error);
            throw error;
        }
    }
}

export default {
    PatientModel,
};
/**
 * Clinic Role Model
 * 
 * Manages clinic-specific functionality and group membership.
 */

import type { Instance } from '@refinio/one.core/lib/recipes';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { BaseRoleModel } from './BaseRoleModel';
import { Role } from './role-utils';
import GroupModel from '@refinio/one.models/lib/models/Leute/GroupModel';

export class ClinicModel extends BaseRoleModel {
    private static readonly CLINIC_GROUP = 'clinics';
    private clinicGroup?: GroupModel;

    constructor(instance: Instance, leuteModel: LeuteModel) {
        super(instance, leuteModel, Role.CLINIC, 'digionko');
    }

    /**
     * Initialize the clinic model
     */
    public async initialize(): Promise<void> {
        await super.initialize();
        this.clinicGroup = await GroupModel.constructWithNewGroup(ClinicModel.CLINIC_GROUP);
    }

    /**
     * Shutdown the clinic model
     */
    public async shutdown(): Promise<void> {
        // No special cleanup needed
    }

    /**
     * Make a person a clinic
     */
    public async makeClinic(personId: SHA256IdHash<Person>): Promise<void> {
        try {
            if (!this.clinicGroup) {
                throw new Error('Clinic group not initialized');
            }

            // Add to clinic group
            if (!this.clinicGroup.persons.includes(personId)) {
                this.clinicGroup.persons.push(personId);
                await this.clinicGroup.saveAndLoad();
            }

            // Create clinic role certificate
            await this.assignRole(personId);
        } catch (error) {
            console.error('[ClinicModel] Error making clinic:', error);
            throw error;
        }
    }
}

export default {
    ClinicModel,
};
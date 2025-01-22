/**
 * Physician Role Model
 * 
 * Manages physician-specific functionality and group membership.
 */

import type { Instance } from '@refinio/one.core/lib/recipes';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { BaseRoleModel } from './BaseRoleModel';
import { Role } from './role-utils';
import GroupModel from '@refinio/one.models/lib/models/Leute/GroupModel';

export class PhysicianModel extends BaseRoleModel {
    private static readonly PHYSICIAN_GROUP = 'physicians';
    private physicianGroup?: GroupModel;

    constructor(instance: Instance, leuteModel: LeuteModel) {
        super(instance, leuteModel, Role.PHYSICIAN, 'digionko');
    }

    /**
     * Initialize the physician model
     */
    public async initialize(): Promise<void> {
        await super.initialize();
        this.physicianGroup = await GroupModel.constructWithNewGroup(PhysicianModel.PHYSICIAN_GROUP);
    }

    /**
     * Shutdown the physician model
     */
    public async shutdown(): Promise<void> {
        // No special cleanup needed
    }

    /**
     * Make a person a physician
     */
    public async makePhysician(personId: SHA256IdHash<Person>): Promise<void> {
        try {
            if (!this.physicianGroup) {
                throw new Error('Physician group not initialized');
            }

            // Add to physician group
            if (!this.physicianGroup.persons.includes(personId)) {
                this.physicianGroup.persons.push(personId);
                await this.physicianGroup.saveAndLoad();
            }

            // Create physician role certificate
            await this.assignRole(personId);
        } catch (error) {
            console.error('[PhysicianModel] Error making physician:', error);
            throw error;
        }
    }
}

export default {
    PhysicianModel,
};
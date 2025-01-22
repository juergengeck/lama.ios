/**
 * Base Role Model
 * 
 * Base class for all role-specific models.
 * Provides common functionality for role management.
 */

import type { Instance } from '@refinio/one.core/lib/recipes';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { RoleCertificate } from '../../utils/RoleCertificate';
import type { OneVersionedObjectTypeNames } from '@refinio/one.core/lib/recipes';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { Model } from '@refinio/one.models/lib/models/Model';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher';
import { hasRole, Role, getPersonIdsForRole } from './role-utils';

export abstract class BaseRoleModel extends Model {
    protected readonly instance: Instance;
    protected readonly leuteModel: LeuteModel;
    protected readonly roleName: string;
    protected readonly appName: string;

    public onRoleChange = new OEvent<() => void | Promise<void>>();
    private roleChangeListener: (() => void) | null = null;

    constructor(instance: Instance, leuteModel: LeuteModel, roleName: string, appName: string) {
        super();
        this.instance = instance;
        this.leuteModel = leuteModel;
        this.roleName = roleName;
        this.appName = appName;
    }

    /**
     * Initialize the model
     */
    public async init(): Promise<void> {
        // Only initialize once
        if (this.state.currentState === 'Initialised') {
            return;
        }

        try {
            // Set up role change listener using objectEvents
            this.roleChangeListener = objectEvents.onNewVersion(
                async () => {
                    await this.leuteModel.trust.refreshCaches();
                    await this.onRoleChange.emitAll();
                },
                `${this.roleName}Model: Role certificate changes`,
                'RoleCertificate' as OneVersionedObjectTypeNames
            );

            // Mark as initialized
            await this.state.triggerEvent('init');
        } catch (error) {
            // Clean up if initialization fails
            if (this.roleChangeListener) {
                this.roleChangeListener();
                this.roleChangeListener = null;
            }
            console.error(`[${this.roleName}Model] Error during initialization:`, error);
            throw error;
        }
    }

    /**
     * Clean up the model
     */
    public async shutdown(): Promise<void> {
        // Only shutdown if initialized
        if (this.state.currentState !== 'Initialised') {
            return;
        }

        try {
            // Clear event listeners
            if (this.roleChangeListener) {
                this.roleChangeListener();
                this.roleChangeListener = null;
            }

            // Create new event instance to clear all listeners
            this.onRoleChange = new OEvent<() => void | Promise<void>>();

            // Mark as uninitialized
            await this.state.triggerEvent('shutdown');
        } catch (error) {
            console.error(`[${this.roleName}Model] Error during shutdown:`, error);
            throw error;
        }
    }

    /**
     * Check if a person has this role
     */
    async hasRole(personId?: SHA256IdHash<Person>): Promise<boolean> {
        // Ensure model is initialized
        if (this.state.currentState !== 'Initialised') {
            throw new Error(`${this.roleName}Model must be initialized before checking roles`);
        }

        try {
            // If no personId provided, use current user
            const targetId = personId || await this.leuteModel.myMainIdentity();
            if (!targetId) return false;

            return hasRole(this.leuteModel, targetId, this.roleName as Role);
        } catch (error) {
            console.error(`[${this.roleName}Model] Error checking role:`, error);
            return false;
        }
    }

    /**
     * Get all persons with this role
     */
    async getPersonsWithRole(): Promise<SHA256IdHash<Person>[]> {
        // Ensure model is initialized
        if (this.state.currentState !== 'Initialised') {
            throw new Error(`${this.roleName}Model must be initialized before getting persons with role`);
        }

        try {
            return getPersonIdsForRole(this.leuteModel, this.hasRole.bind(this));
        } catch (error) {
            console.error(`[${this.roleName}Model] Error getting persons with role:`, error);
            return [];
        }
    }

    /**
     * Check if a certificate is a role certificate for this role
     */
    protected isRoleCertificate(
        certificate: RoleCertificate,
        person?: SHA256IdHash<Person>
    ): boolean {
        // Ensure model is initialized
        if (this.state.currentState !== 'Initialised') {
            throw new Error(`${this.roleName}Model must be initialized before checking certificates`);
        }

        return (
            certificate.app === this.appName &&
            certificate.role === this.roleName &&
            (person === undefined || certificate.person === person)
        );
    }

    /**
     * Assign this role to a person
     */
    protected async assignRole(personId: SHA256IdHash<Person>): Promise<void> {
        // Ensure model is initialized
        if (this.state.currentState !== 'Initialised') {
            throw new Error(`${this.roleName}Model must be initialized before assigning roles`);
        }

        try {
            const myMainIdentity = await this.leuteModel.myMainIdentity();

            // Create role certificate
            await this.leuteModel.trust.certify(
                'RoleCertificate',
                {
                    person: personId,
                    role: this.roleName,
                    app: this.appName
                },
                myMainIdentity
            );

            // Refresh caches and emit change
            await this.leuteModel.trust.refreshCaches();
            await this.onRoleChange.emitAll();
        } catch (error) {
            console.error(`[${this.roleName}Model] Error assigning role:`, error);
            throw error;
        }
    }
} 
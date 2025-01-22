import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes';
import { Model } from '@refinio/one.models/lib/models/Model';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';

import type { StudyParticipantRoleModel } from './StudyParticipantRoleModel';
import { Role } from './role-utils';

/**
 * Manages study participant functionality following one.baypass patterns.
 * 
 * This model is responsible for:
 * 1. Role Management:
 *    - Works with StudyParticipantRoleModel to manage participant roles
 *    - Provides role verification through isParticipant()
 * 
 * 2. Identity Synchronization:
 *    - Handles name synchronization between main identity and study identity
 *    - Ensures consistent identity presentation across the system
 * 
 * 3. Basic Participant Functionality:
 *    - Provides core participant operations
 *    - Manages participant state and lifecycle
 * 
 * This model follows the separation of concerns pattern from one.baypass:
 * - Focuses only on participant role and identity management
 * - Delegates sharing functionality to StudyShareModel
 * - Delegates data management to other specialized models
 */
export class StudyParticipantModel extends Model {
    /** Application identifier for DigiOnko */
    public static AppIdentifier = 'DigiOnko';

    /** Role model for managing participant roles */
    private roleModel: StudyParticipantRoleModel;

    /** Base model for identity management */
    private leuteModel: LeuteModel;

    /** Initialization state */
    private isInitialized: boolean = false;

    /**
     * Creates a new StudyParticipantModel instance.
     * 
     * @param roleModel - Model for managing participant roles
     * @param leuteModel - Base model for identity management
     */
    constructor(
        roleModel: StudyParticipantRoleModel,
        leuteModel: LeuteModel
    ) {
        super();
        this.roleModel = roleModel;
        this.leuteModel = leuteModel;
    }

    /**
     * Initialize the model.
     * 
     * Initialization sequence:
     * 1. Initialize event handling through objectEvents
     * 2. Initialize role model for role management
     * 
     * @throws Error if initialization fails
     */
    public async init(): Promise<void> {
        if (this.isInitialized) {
            return;
        }

        await objectEvents.init();
        await this.roleModel.init();

        this.isInitialized = true;
    }

    /**
     * Shutdown the model.
     * 
     * Shutdown sequence:
     * 1. Shutdown role model
     * 2. Reset initialization state
     */
    public async shutdown(): Promise<void> {
        if (!this.isInitialized) {
            return;
        }

        await this.roleModel.shutdown();
        this.isInitialized = false;
    }

    /**
     * Check if the current user has the study participant role.
     * 
     * @returns true if the user has the study participant role
     */
    public async isParticipant(): Promise<boolean> {
        const role: Person = {
            $type$: 'Person',
            email: Role.STUDY_PARTICIPANT
        };
        const roleId = await calculateIdHashOfObj<Person>(role);
        return this.roleModel.hasRole(roleId);
    }

    /**
     * Synchronize the study identity's name with the main identity.
     * This ensures consistent identity presentation across the system.
     * 
     * TODO: Implement based on one.baypass patterns when code is available
     */
    public async syncNameWithMainIdentity(): Promise<void> {
        // TODO: Implement name synchronization with main identity
        // This should be implemented based on one.baypass patterns
        // when we have access to that code
    }
} 
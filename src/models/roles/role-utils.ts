/**
 * Role utilities and types
 */

import type { Person } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import type { RoleCertificate } from '@/utils/RoleCertificate';

/**
 * Available roles in the system
 */
export enum Role {
    ADMIN = 'admin',
    CLINIC = 'clinic',
    PHYSICIAN = 'physician',
    PATIENT = 'patient',
    STUDY_PARTICIPANT = 'study_participant'
}

/**
 * Check if a person has a specific role
 */
export async function hasRole(
    leuteModel: LeuteModel,
    personId: SHA256IdHash<Person>,
    role: Role
): Promise<boolean> {
    try {
        // Get all certificates for this person
        const certificatesData = await leuteModel.trust.getCertificatesOfType(
            personId,
            'RoleCertificate'
        );

        // Check for role certificate
        for (const certificateData of certificatesData) {
            const certificate = certificateData.certificate as RoleCertificate;
            if (
                certificate.app === 'digionko' &&
                certificate.role === role &&
                certificate.person === personId
            ) {
                return true;
            }
        }

        return false;
    } catch (error) {
        console.error(`[role-utils] Error checking role:`, error);
        return false;
    }
}

/**
 * Get all persons with a specific role
 */
export async function getPersonIdsForRole(
    leuteModel: LeuteModel,
    roleChecker: (personId: SHA256IdHash<Person>) => Promise<boolean>
): Promise<SHA256IdHash<Person>[]> {
    try {
        // Get all persons
        const me = await leuteModel.me();
        const persons = me.identities();
        const result: SHA256IdHash<Person>[] = [];

        // Check each person for role
        for (const personId of persons) {
            if (await roleChecker(personId)) {
                result.push(personId);
            }
        }

        return result;
    } catch (error) {
        console.error(`[role-utils] Error getting persons with role:`, error);
        return [];
    }
}

export default {
    Role,
};
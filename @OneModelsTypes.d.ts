/**
 * Type definitions for one.models
 * 
 * This file contains type definitions for the one.models package.
 */
import { Instance } from '@refinio/one.core/lib/recipes';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type { Person, OneObjectTypes } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';

declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        OEvent: OEvent;
    }
}

declare module '@OneModelsTypes' {
    interface OneModelsTypes {
        Instance: Instance;
        LeuteModel: LeuteModel;
        Person: Person;
        OneObjectTypes: OneObjectTypes;
        SHA256IdHash: SHA256IdHash;
    }
} 
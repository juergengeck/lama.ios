/// <reference path="../../node_modules/@refinio/one.core/@OneObjectInterfaces.d.ts" />
/// <reference path="../../node_modules/@refinio/one.models/@OneObjectInterfaces.d.ts" />

import type { Recipe, Person } from '@refinio/one.core/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { LLM } from './llm.js';

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
    interface RecipeTypes {
        'LLM': LLM
    }
}

declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        LLM: LLM
    }

    interface OneIdObjectInterfaces {
        LLM: {
            $type$: 'LLM'
            id: string
        }
    }

    interface OneVersionedObjectInterfaces {
        LLM: LLM
    }
}

// Register with one.core's storage system
declare module '@OneCoreTypes' {
    interface OneVersionedObjectInterfaces {
        LLM: LLM
    }
} 
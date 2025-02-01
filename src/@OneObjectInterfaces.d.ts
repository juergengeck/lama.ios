import type { VersionNode } from '@refinio/one.core/lib/recipes'
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Person } from '@refinio/one.core/lib/recipes'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import type { AIMetadata, AICapability } from './types/one'

declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        AIMetadata: AIMetadata;
        AICapability: AICapability;
    }

    interface OneIdObjectInterfaces {
        AIMetadata: {
            $type$: 'AIMetadata';
            name: string;  // ID property for AI models
        };
    }

    interface OneVersionedObjectInterfaces {
        AIMetadata: AIMetadata;
    }
}

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
    interface RecipeTypes {
        AIMetadata: AIMetadata;
        AICapability: AICapability;
    }

    interface OneObjectTypeNames {
        AIMetadata: 'AIMetadata';
        AICapability: 'AICapability';
    }
}

export type { AIMetadata, AICapability }; 
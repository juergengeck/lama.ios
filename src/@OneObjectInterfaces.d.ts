import type { VersionNode } from '@refinio/one.core/lib/recipes'
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Person } from '@refinio/one.core/lib/recipes'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import type { AIMetadata, AICapability } from './types/one'
import type { GlobalLLMSettings } from './models/ai/LLMSettingsManager'

declare module '@OneObjectInterfaces' {
    interface OneUnversionedObjectInterfaces {
        AIMetadata: AIMetadata;
        AICapability: AICapability;
    }

    interface OneIdObjectInterfaces {
        AIMetadata: {
            $type$: 'AIMetadata';
            filename: string;
        };
        GlobalLLMSettings: {
            $type$: 'GlobalLLMSettings';
            creator: string;
        };
    }

    interface OneVersionedObjectInterfaces {
        AIMetadata: AIMetadata;
        GlobalLLMSettings: GlobalLLMSettings;
    }
}

export type { AIMetadata, AICapability, GlobalLLMSettings }; 
import type { VersionNode } from '@refinio/one.core/lib/recipes'
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Recipe, RecipeRule, OneObjectTypeNames, BLOB, Person } from '@refinio/one.core/lib/recipes.js'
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
        LLM: LLM;
        Topic: {
            $type$: 'Topic';
            id: string;
            name?: string;
            description?: string;
            created: number;
            modified: number;
            messages?: any[];
            participants?: string[];
        };
    }
    
    /**
     * Large Language Model metadata
     */
    export interface LLM {
        $type$: 'LLM';
        name: string;
        modelType: 'local' | 'cloud';
        filename: string;
        personId?: string;
        deleted: boolean;
        active: boolean;
        creator: string;
        created: number;
        modified: number;
        createdAt: string;
        lastUsed: string;
        usageCount: number;
        size: number;
        capabilities: Array<'chat' | 'inference'>;
        lastInitialized: number;
        
        // Model parameters
        temperature?: number;
        batchSize?: number;
        threads?: number;
        maxTokens?: number;
        contextSize?: number;
        mirostat?: number;
        topK?: number;
        topP?: number;
        
        // Optional properties
        architecture?: string;
        contextLength?: number;
        quantization?: string;
        checksum?: string;
        provider?: string;
        modelLoaded?: boolean;
        modelPath: string;
        $versionHash$?: string;
    }
}

export type { AIMetadata, AICapability, GlobalLLMSettings, LLM }; 
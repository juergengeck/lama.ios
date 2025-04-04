import type { VersionNode } from '@refinio/one.core/lib/recipes'
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Recipe, RecipeRule, OneObjectTypeNames, BLOB, Person } from '@refinio/one.core/lib/recipes.js'
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone'
import type { AIMetadata, AICapability } from './types/one'
import type { GlobalLLMSettings } from './models/ai/LLMSettingsManager'
import type { LLMSettings } from './types/ai'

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
        LLMSettings: {
            $type$: 'LLMSettings';
            name: string;
            llm: string;
        };
    }

    interface OneVersionedObjectInterfaces {
        AIMetadata: AIMetadata;
        GlobalLLMSettings: GlobalLLMSettings;
        LLM: LLM;
        LLMSettings: LLMSettings;
        Topic: Topic;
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
        $versionHash$?: string;
    }
}

export type { AIMetadata, AICapability, GlobalLLMSettings, LLM, LLMSettings }; 
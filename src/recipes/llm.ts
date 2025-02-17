import type { Recipe, RecipeRule, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Person } from '@refinio/one.core/lib/recipes.js'
import type { LLMCapability, LLMBackend } from '../types/llm'

/**
 * Core LLM metadata interface - represents a specific LLM instance
 */
export interface LLM {
    $type$: 'LLM';
    $version$: number;
    
    /** Unique identifier for this LLM instance */
    id: string;
    
    /** Human readable name for display */
    name: string;
    
    /** Specific LLM identifier (e.g. 'claude-3-sonnet-20240229') */
    llmName: string;
    
    /** Technical specifications */
    architecture: string;
    parameters: number;
    contextLength: number;
    quantization: string;
    size?: number;
    threads?: number;
    path?: string;
    loaded?: boolean;
    
    /** LLM configuration */
    temperature: number;
    maxTokens: number;
    capabilities: LLMCapability[];
    backend?: LLMBackend;
    
    /** Provider information */
    modelType: 'local' | 'cloud' | 'anthropic' | 'huggingface' | 'openai';
    apiKeyOwner?: string;
    
    /** Identity and state */
    personId: SHA256IdHash<Person>;
    createdAt: string;
    lastInitialized: number;
    lastUsed: string;
    usageCount: number;
    deleted: boolean;
}

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
    interface OneVersionedObjectInterfaces {
        'LLM': LLM;
    }

    interface OneVersionedObjectTypeNames {
        'LLM': true;
    }
}

// Register with OneObjectInterfaces
declare module '@OneObjectInterfaces' {
    interface OneIdObjectInterfaces {
        LLM: Pick<LLM, 'name'>;  // Only name is used for ID calculation
    }
}

/**
 * Recipe for Large Language Models (LLMs)
 * Handles model metadata and filesystem references
 * This is a versioned object type
 * 
 * Note on email handling:
 * - The AI contact's email (name@provider.local) is NOT stored here
 *   It is stored in the Person object created by createLLMIdentity
 * - The apiKeyOwner email is stored here as documentation
 *   It tracks who registered/owns the API key
 */
export const LLMRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLM' as OneObjectTypeNames,
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^LLM$/ }
        },
        {
            itemprop: '$version$',
            itemtype: { type: 'integer' }
        },
        {
            itemprop: 'id',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'name',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'llmName',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'architecture',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'parameters',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'contextLength',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'quantization',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'size',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'threads',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'path',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'loaded',
            itemtype: { type: 'boolean' },
            optional: true
        },
        {
            itemprop: 'temperature',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'maxTokens',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'capabilities',
            itemtype: { type: 'array', item: { type: 'string' } }
        },
        {
            itemprop: 'backend',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'modelType',
            itemtype: { type: 'string', regexp: /^(local|cloud|anthropic|huggingface|openai)$/ }
        },
        {
            itemprop: 'apiKeyOwner',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'personId',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'createdAt',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'lastInitialized',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'lastUsed',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'usageCount',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'deleted',
            itemtype: { type: 'boolean' }
        }
    ]
};

export default LLMRecipe;
import type { Recipe, OneObjectTypeNames, ValueType } from '@refinio/one.core/lib/recipes.js';
import type { LLMProviderConfig } from './llm-types';

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
    interface RecipeTypes {
        'LLMProviderConfig': LLMProviderConfig;
    }

    interface OneVersionedObjectTypeNames {
        'LLMProviderConfig': true;
    }
}

// Register with @OneObjectInterfaces
declare module '@OneObjectInterfaces' {
    interface OneVersionedObjectInterfaces {
        'LLMProviderConfig': LLMProviderConfig;
    }
}

/**
 * Recipe for LLM Provider Configuration
 * Defines the structure and validation rules for provider configs
 * The name field is used for ID calculation by one.core
 */
export const LLMProviderConfigRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLMProviderConfig' as OneObjectTypeNames,
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^LLMProviderConfig$/ } as ValueType
        },
        {
            itemprop: '$version$',
            itemtype: { type: 'integer' } as ValueType
        },
        {
            itemprop: 'name',
            itemtype: { type: 'string' } as ValueType,
            isId: true  // This field is used for ID calculation
        },
        {
            itemprop: 'modelName',
            itemtype: { type: 'string' } as ValueType,
            optional: true
        },
        {
            itemprop: 'type',
            itemtype: { type: 'string', regexp: /^(local|cloud|anthropic|huggingface|openai)$/ } as ValueType
        },
        {
            itemprop: 'enabled',
            itemtype: { type: 'boolean' } as ValueType
        },
        {
            itemprop: 'capabilities',
            itemtype: { type: 'array', item: { type: 'string' } } as ValueType
        },
        {
            itemprop: 'lastUpdated',
            itemtype: { type: 'number' } as ValueType
        },
        {
            itemprop: 'temperature',
            itemtype: { type: 'number', min: 0, max: 1 } as ValueType
        },
        {
            itemprop: 'maxTokens',
            itemtype: { type: 'integer', min: 1 } as ValueType
        },
        {
            itemprop: 'settings',
            itemtype: {
                type: 'object',
                rules: [
                    // Common settings
                    {
                        itemprop: 'temperature',
                        itemtype: { type: 'number', min: 0, max: 1 } as ValueType
                    },
                    {
                        itemprop: 'maxTokens',
                        itemtype: { type: 'integer', min: 1 } as ValueType
                    },
                    {
                        itemprop: 'email',
                        itemtype: { type: 'string' } as ValueType,
                        optional: true
                    },
                    // Cloud provider settings
                    {
                        itemprop: 'apiKey',
                        itemtype: { type: 'string' } as ValueType,
                        optional: true
                    },
                    {
                        itemprop: 'endpoint',
                        itemtype: { type: 'string' } as ValueType,
                        optional: true
                    },
                    {
                        itemprop: 'model',
                        itemtype: { type: 'string' } as ValueType,
                        optional: true
                    },
                    {
                        itemprop: 'organization',
                        itemtype: { type: 'string' } as ValueType,
                        optional: true
                    },
                    // Local provider settings
                    {
                        itemprop: 'modelPath',
                        itemtype: { type: 'string' } as ValueType,
                        optional: true
                    },
                    {
                        itemprop: 'modelName',
                        itemtype: { type: 'string' } as ValueType,
                        optional: true
                    },
                    {
                        itemprop: 'threads',
                        itemtype: { type: 'integer', min: 1 } as ValueType,
                        optional: true
                    },
                    {
                        itemprop: 'batchSize',
                        itemtype: { type: 'integer', min: 1 } as ValueType,
                        optional: true
                    },
                    {
                        itemprop: 'backend',
                        itemtype: { type: 'string', regexp: /^(mlx|coreml|llama)$/ } as ValueType,
                        optional: true
                    }
                ]
            } as ValueType
        },
        {
            itemprop: 'personId',
            itemtype: { type: 'string' } as ValueType,
            optional: true
        }
    ]
};

export default LLMProviderConfigRecipe; 
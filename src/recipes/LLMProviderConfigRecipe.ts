import type { Recipe, OneObjectTypeNames, ValueType } from '@refinio/one.core/lib/recipes.js';
import type { LLMSettings } from './llm-types';

// Register with one.core recipes
declare module '@refinio/one.core/lib/recipes' {
    interface RecipeTypes {
        'LLMSettings': LLMSettings;
    }

    interface OneVersionedObjectTypeNames {
        'LLMSettings': true;
    }
}

// Register with @OneObjectInterfaces
declare module '@OneObjectInterfaces' {
    interface OneVersionedObjectInterfaces {
        'LLMSettings': LLMSettings;
    }
}

/**
 * Recipe for LLM Settings
 * Defines the structure and validation rules for provider settings
 * The name field identifies which provider these settings belong to
 */
export const LLMSettingsRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLMSettings' as OneObjectTypeNames,
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^LLMSettings$/ } as ValueType
        },
        {
            itemprop: '$version$',
            itemtype: { type: 'integer' } as ValueType
        },
        {
            itemprop: 'name',
            itemtype: { type: 'string' } as ValueType,
            isId: true  // Provider name is the sole identity field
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
            itemprop: 'model',
            itemtype: { type: 'string' } as ValueType
        },
        // Provider-specific settings
        {
            itemprop: 'apiKey',
            itemtype: { type: 'string' } as ValueType,
            optional: true
        },
        {
            itemprop: 'organization',
            itemtype: { type: 'string' } as ValueType,
            optional: true
        },
        {
            itemprop: 'endpoint',
            itemtype: { type: 'string' } as ValueType,
            optional: true
        },
        {
            itemprop: 'email',
            itemtype: { type: 'string' } as ValueType,
            optional: true
        },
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
        }
    ]
};

export default LLMSettingsRecipe; 
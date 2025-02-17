import type { Recipe, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { LLMSettings } from '../types/llm';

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
 * Defines validation rules for provider settings
 */
export const LLMSettingsRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'LLMSettings' as OneObjectTypeNames,
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^LLMSettings$/ }
        },
        {
            itemprop: '$version$',
            itemtype: { type: 'integer' }
        },
        {
            itemprop: 'type',
            itemtype: { type: 'string', regexp: /^(local|cloud|anthropic|huggingface|openai)$/ }
        },
        {
            itemprop: 'name',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'enabled',
            itemtype: { type: 'boolean' }
        },
        {
            itemprop: 'lastUpdated',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'llmName',
            itemtype: { type: 'string' }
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
            itemtype: { type: 'array', item: { type: 'string' } },
            optional: true
        },
        {
            itemprop: 'apiKey',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'organization',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'endpoint',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'email',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'modelPath',
            itemtype: { type: 'string' },
            optional: true
        },
        {
            itemprop: 'threads',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'batchSize',
            itemtype: { type: 'number' },
            optional: true
        },
        {
            itemprop: 'backend',
            itemtype: { type: 'string', regexp: /^(llama|gguf|onnx)$/ },
            optional: true
        }
    ]
};

export default LLMSettingsRecipe; 
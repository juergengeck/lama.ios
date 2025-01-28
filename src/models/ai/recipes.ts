import type { Recipe, OneObjectTypeNames } from '@refinio/one.core/lib/recipes';

/**
 * Model registry interface
 */
export interface ModelRegistry {
    $type$: 'ModelRegistry';
    id: string;
    models: string[];
}

/**
 * Model registry recipe
 */
export const ModelRegistryRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'ModelRegistry',
    rule: [
        {
            itemprop: 'id',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'models',
            itemtype: { type: 'array', item: { type: 'string' } }
        }
    ]
};

// Map ModelRegistry type
export const ModelRegistryReverseMap: [OneObjectTypeNames, Set<string>] = [
    'ModelRegistry',
    new Set(['id', 'models'])
];

// Export recipe as array to match one.models pattern
const recipes = [ModelRegistryRecipe];
export default recipes; 

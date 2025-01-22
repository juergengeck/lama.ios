import type { Recipe, RecipeRule, OneObjectTypeNames } from '@refinio/one.core/lib/recipes';

/**
 * Model type extending ONE's Recipe system
 */
export interface Model extends Recipe {
  id: string;
  name: OneObjectTypeNames;
  description: string;
  isLocal: boolean;
  $type$: 'Recipe';
  rule: RecipeRule[];
}

/**
 * Default LLM models available in the system
 */
export const DEFAULT_MODELS: Model[] = [
  {
    id: 'llama-2-7b',
    name: 'LLM' as OneObjectTypeNames,
    description: 'Local Llama 2 model optimized for Apple Silicon',
    isLocal: true,
    $type$: 'Recipe',
    rule: [],
  },
  {
    id: 'claude-instant',
    name: 'LLM' as OneObjectTypeNames,
    description: 'Fast and efficient model from Anthropic',
    isLocal: false,
    $type$: 'Recipe',
    rule: [],
  },
]; 
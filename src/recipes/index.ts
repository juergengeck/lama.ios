/**
 * Central Recipe Registry
 * 
 * Collects and exports all application-specific recipes.
 * These recipes complement the core recipes from one.core and one.models.
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js';
import { MessageRecipe, TypingStatusRecipe } from './MessageRecipes';
import { RoleCertificateRecipe } from './RoleCertificate';
import { LLMRecipe } from './llm';
import LLMProviderConfigRecipe from './LLMProviderConfigRecipe';
import JournalRecipes from './JournalRecipes';
import { hasRecipe } from '@refinio/one.core/lib/object-recipes';

// Debug output for recipe registration
console.log('[Recipes] Starting recipe registration...');

// Helper function to safely wrap recipe in array
const wrapRecipe = (recipe: Recipe | Recipe[] | undefined): Recipe[] => {
  if (!recipe) return [];
  return Array.isArray(recipe) ? recipe : [recipe];
};

// Application recipes in registration order
const ALL_RECIPES: Recipe[] = [
  // Core functionality
  ...(!hasRecipe('RoleCertificate') ? wrapRecipe(RoleCertificateRecipe) : []),
  
  // LLM recipes must be registered first
  ...(!hasRecipe('LLM') ? wrapRecipe(LLMRecipe) : []),
  ...(!hasRecipe('LLMProviderConfig') ? wrapRecipe(LLMProviderConfigRecipe) : []),
  
  // Journal and communication recipes
  ...(!hasRecipe('JournalEntry') ? wrapRecipe(JournalRecipes) : []),
  ...(!hasRecipe('Message') ? wrapRecipe(MessageRecipe) : []),
  ...(!hasRecipe('TypingStatus') ? wrapRecipe(TypingStatusRecipe) : [])
];

// Debug output for final recipe collection
console.log('[Recipes] Final recipe collection:', ALL_RECIPES.map(r => ({
  type: r.$type$,
  name: r.name,
  ruleCount: r.rule?.length || 0
})));

export { ALL_RECIPES }; 
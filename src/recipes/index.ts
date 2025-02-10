/**
 * Central Recipe Registry
 * 
 * Collects and exports all application-specific recipes.
 * These recipes complement the core recipes from one.core and one.models.
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js';
import { MessageRecipe, TypingStatusRecipe } from './MessageRecipes';
import RoleCertificate from './RoleCertificate';
import { LLMRecipe } from './llm';
import { LLMProviderConfigRecipe } from './LLMRecipes';

// Debug output for recipe registration
console.log('[Recipes] Starting recipe registration...');

// Log each recipe's details
console.log('[Recipes] LLMRecipe:', {
  type: LLMRecipe.$type$,
  name: LLMRecipe.name,
  ruleCount: LLMRecipe.rule.length,
  rules: LLMRecipe.rule.map(r => r.itemprop)
});

console.log('[Recipes] LLMProviderConfigRecipe:', {
  type: LLMProviderConfigRecipe.$type$,
  name: LLMProviderConfigRecipe.name,
  ruleCount: LLMProviderConfigRecipe.rule.length,
  rules: LLMProviderConfigRecipe.rule.map(r => r.itemprop)
});

// Application recipes in registration order
const ALL_RECIPES: Recipe[] = [
  // Core functionality
  RoleCertificate.Recipe,
  LLMRecipe,
  LLMProviderConfigRecipe,
  
  // Communication
  MessageRecipe,
  TypingStatusRecipe
];

// Debug output for final recipe collection
console.log('[Recipes] Final recipe collection:', ALL_RECIPES.map(r => ({
  type: r.$type$,
  name: r.name,
  ruleCount: r.rule.length
})));

// Export individual recipes for direct access
export {
  RoleCertificate,
  LLMRecipe,
  LLMProviderConfigRecipe,
  MessageRecipe,
  TypingStatusRecipe
};

// Export the recipe collection
export { ALL_RECIPES }; 
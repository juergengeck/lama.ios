/**
 * Central Recipe Registry
 * 
 * Collects and exports all application-specific recipes.
 * These recipes complement the core recipes from one.core and one.models.
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js';
import { MessageRecipe, TypingStatusRecipe } from './MessageRecipes';
import RoleCertificate from './RoleCertificate';

// Debug output for recipe registration
console.log('[Recipes] Starting recipe registration...');

// Application recipes in registration order
const ALL_RECIPES: Recipe[] = [
  // Core functionality
  RoleCertificate.Recipe,
  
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

export { ALL_RECIPES }; 
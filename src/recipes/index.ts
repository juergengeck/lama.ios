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
import { JournalEntryRecipe } from './JournalRecipes';
import { GlobalLLMSettingsRecipe } from './GlobalLLMSettingsRecipe';
import LLMSettingsRecipes, { LLMSettingsRecipe } from './LLMSettingsRecipe';
import MessageSignatureRecipe from './MessageSignatureRecipe';

// Debug log to check what LLMSettingsRecipes contains
console.log('[RECIPES] LLMSettingsRecipe definition:', 
  LLMSettingsRecipe ? 
  `Found (type: ${LLMSettingsRecipe.$type$}, name: ${LLMSettingsRecipe.name})` : 
  'Not found');

// Verify the recipe array
console.log('[RECIPES] LLMSettingsRecipes array:', 
  Array.isArray(LLMSettingsRecipes) ? 
  `Array with ${LLMSettingsRecipes.length} items` : 
  'Not an array');

// Application recipes in registration order 
// Make sure each recipe appears exactly once
export const ALL_RECIPES: Recipe[] = [
  // Core functionality
  RoleCertificate.Recipe,
  LLMRecipe,
  GlobalLLMSettingsRecipe,
  // Include LLMSettingsRecipe only once
  LLMSettingsRecipe,
  
  // Journal
  JournalEntryRecipe,
  
  // Communication
  MessageRecipe,
  TypingStatusRecipe,
  MessageSignatureRecipe.Recipe,
];

// Log all registered recipes for diagnostics
console.log('[RECIPES] Registered recipes:', ALL_RECIPES.map(recipe => {
  const name = recipe.name || 'unnamed';
  return `${recipe.$type$} - ${name}`;
}));

// Check for duplicate recipes
const recipeNames = ALL_RECIPES.map(recipe => recipe.name);
const uniqueNames = new Set(recipeNames);
if (recipeNames.length !== uniqueNames.size) {
  const duplicates = recipeNames.filter((name, index) => 
    recipeNames.indexOf(name) !== index);
  console.warn('[RECIPES] ⚠️ Found duplicate recipes:', [...new Set(duplicates)]);
}

// Export individual recipes for direct access
export {
  RoleCertificate,
  LLMRecipe,
  MessageRecipe,
  TypingStatusRecipe,
  JournalEntryRecipe,
  GlobalLLMSettingsRecipe,
  LLMSettingsRecipe,
  LLMSettingsRecipes,
  MessageSignatureRecipe
}; 
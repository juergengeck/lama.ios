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

// Application recipes in registration order
const ALL_RECIPES: Recipe[] = [
  // Core functionality
  RoleCertificate.Recipe,
  LLMRecipe,
  
  // Journal
  JournalEntryRecipe,
  
  // Communication
  MessageRecipe,
  TypingStatusRecipe
];

// Export individual recipes for direct access
export {
  RoleCertificate,
  LLMRecipe,
  MessageRecipe,
  TypingStatusRecipe,
  JournalEntryRecipe
};

// Export the recipe collection
export { ALL_RECIPES }; 
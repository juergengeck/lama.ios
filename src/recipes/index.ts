/**
 * Central Recipe Registry
 * 
 * Collects and exports all application-specific recipes.
 * These recipes complement the core recipes from one.core and one.models.
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js';
import { MessageRecipe, TypingStatusRecipe } from './MessageRecipes';
import RoleCertificate from './RoleCertificate';
import { AIMetadataRecipe, AICapabilityRecipe } from './ai-metadata';
import { AIMetadataReverseMap, AIMetadataIdReverseMap } from './ai-metadata-maps';

// Application recipes in registration order
const ALL_RECIPES: Recipe[] = [
  // Core functionality
  RoleCertificate.Recipe,
  AIMetadataRecipe,
  AICapabilityRecipe,
  
  // Communication
  MessageRecipe,
  TypingStatusRecipe
];

// Reverse maps for efficient object lookup
export const REVERSE_MAPS = new Map([
  ...AIMetadataReverseMap
]);

// Reverse maps for ID objects
export const REVERSE_MAPS_FOR_ID_OBJECTS = new Map([
  ...AIMetadataIdReverseMap
]);

// Export individual recipes for direct access
export {
  RoleCertificate,
  AIMetadataRecipe,
  AICapabilityRecipe,
  MessageRecipe,
  TypingStatusRecipe
};

// Export the recipe collection
export { ALL_RECIPES }; 
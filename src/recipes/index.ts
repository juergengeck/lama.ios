/**
 * Central Recipe Registry
 * 
 * Collects and exports all application-specific recipes.
 * These recipes complement the core recipes from one.core and one.models.
 */

import { Recipe } from '@refinio/one.core/lib/recipes';
console.log('[Recipes] Loading recipe imports...');

console.log('[Recipes] Loading health recipes...');
import { HEALTH_RECIPES } from './health/recipes';
console.log('[Recipes] Health recipes loaded:', HEALTH_RECIPES.length);

console.log('[Recipes] Loading ring recipes...');
import { RING_RECIPES } from '../models/health/ring/recipes';
console.log('[Recipes] Ring recipes loaded:', RING_RECIPES.length);

console.log('[Recipes] Loading message recipes...');
import { MessageRecipe, TypingStatusRecipe } from './MessageRecipes';
console.log('[Recipes] Message recipes loaded');

console.log('[Recipes] Loading role certificate recipe...');
import { RoleCertificateRecipe } from '../utils/RoleCertificate';
console.log('[Recipes] Role certificate recipe loaded');

import { addRecipeToRuntime } from '@refinio/one.core/lib/object-recipes';

// Combine all recipes
console.log('[Recipes] Combining all recipes...');
export const ALL_RECIPES: Recipe[] = [
  // Core recipes first
  RoleCertificateRecipe,
  
  // Health-related recipes
  ...HEALTH_RECIPES,
  ...RING_RECIPES,
  
  // Communication recipes
  MessageRecipe,
  TypingStatusRecipe
];
console.log('[Recipes] All recipes combined, total:', ALL_RECIPES.length);
console.log('[Recipes] All recipe names:', ALL_RECIPES.map(r => r.name));

// Single function to register all recipes
export async function registerAllRecipes() {
  console.log('[Recipes] Starting recipe registration');
  console.log('[Recipes] Available recipes to register:', ALL_RECIPES.map(r => r.name).join(', '));
  
  try {
    // Register in a specific order to avoid conflicts
    // Core recipes first
    console.log('[Recipes] Registering core recipes');
    console.log('[Recipes] Checking RoleCertificateRecipe:', RoleCertificateRecipe.name);
    try {
      await Promise.resolve(addRecipeToRuntime(RoleCertificateRecipe)).catch((err: Error) => {
        // Skip if recipe already exists
        if (!err.message?.includes('already exists')) {
          throw err;
        }
        console.log('[Recipes] RoleCertificateRecipe already registered, skipping');
      });
    } catch (err) {
      if (err instanceof Error && !err.message?.includes('already exists')) {
        console.error('[Recipes] Failed to register RoleCertificateRecipe:', err);
        throw err;
      }
    }

    // Health recipes next as they are fundamental
    console.log('[Recipes] Registering health recipes');
    for (const recipe of HEALTH_RECIPES) {
      try {
        console.log('[Recipes] Registering health recipe:', recipe.name);
        await Promise.resolve(addRecipeToRuntime(recipe)).catch((err: Error) => {
          // Skip if recipe already exists
          if (!err.message?.includes('already exists')) {
            throw err;
          }
          console.log('[Recipes] Health recipe already registered, skipping:', recipe.name);
        });
      } catch (err) {
        if (err instanceof Error && !err.message?.includes('already exists')) {
          console.error('[Recipes] Failed to register health recipe:', recipe.name, err);
          throw err;
        }
      }
    }

    // Ring recipes depend on health types
    console.log('[Recipes] Registering ring recipes');
    for (const recipe of RING_RECIPES) {
      try {
        console.log('[Recipes] Registering ring recipe:', recipe.name);
        await Promise.resolve(addRecipeToRuntime(recipe)).catch((err: Error) => {
          // Skip if recipe already exists
          if (!err.message?.includes('already exists')) {
            throw err;
          }
          console.log('[Recipes] Ring recipe already registered, skipping:', recipe.name);
        });
      } catch (err) {
        if (err instanceof Error && !err.message?.includes('already exists')) {
          console.error('[Recipes] Failed to register ring recipe:', recipe.name, err);
          throw err;
        }
      }
    }

    // Communication recipes
    console.log('[Recipes] Registering communication recipes');
    try {
      console.log('[Recipes] Registering MessageRecipe');
      await Promise.resolve(addRecipeToRuntime(MessageRecipe)).catch((err: Error) => {
        // Skip if recipe already exists
        if (!err.message?.includes('already exists')) {
          throw err;
        }
        console.log('[Recipes] MessageRecipe already registered, skipping');
      });
      console.log('[Recipes] Registering TypingStatusRecipe');
      await Promise.resolve(addRecipeToRuntime(TypingStatusRecipe)).catch((err: Error) => {
        // Skip if recipe already exists
        if (!err.message?.includes('already exists')) {
          throw err;
        }
        console.log('[Recipes] TypingStatusRecipe already registered, skipping');
      });
    } catch (err) {
      if (err instanceof Error && !err.message?.includes('already exists')) {
        console.error('[Recipes] Failed to register communication recipes:', err);
        throw err;
      }
    }

    console.log('[Recipes] All recipes registered successfully');
  } catch (err) {
    console.error('[Recipes] Failed during recipe registration:', err);
    // Re-throw to maintain existing behavior
    throw err;
  }
}

export default ALL_RECIPES; 
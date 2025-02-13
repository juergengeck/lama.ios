/**
 * Main Initialization Module
 * 
 * Handles core initialization:
 * 1. Platform and environment setup
 * 2. Recipe loading and MultiUser creation
 * 3. Model initialization and lifecycle management
 * 4. State management and cleanup
 * 
 * This module is the single source of truth for model and authenticator instances.
 */

import { ensurePlatformLoaded } from '@refinio/one.core/lib/system/platform';
import { createRandomString } from '@refinio/one.core/lib/system/crypto-helpers';
import { createMessageBus } from '@refinio/one.core/lib/message-bus';
import { init as initCryptoHelpers } from '@refinio/one.core/lib/system/expo/crypto-helpers';
import { Model } from '@refinio/one.models/lib/models/Model.js';
import { AppModel } from '@src/models/AppModel';
import { LLMManager } from '@src/models/ai/LLMManager';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import type { Recipe, OneObjectTypeNames, OneVersionedObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { OneVersionedObjectInterfaces } from '@OneObjectInterfaces';
import { closeAndDeleteCurrentInstance } from '@refinio/one.core/lib/instance';
import { createError } from '@refinio/one.core/lib/errors';
import { APP_CONFIG, COMMSERVER_URL } from '@src/config/app';
import MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser.js';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { onUnversionedObj } from '@refinio/one.core/lib/storage-unversioned-objects';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects';
import { hasRecipe, addRecipeToRuntime } from '@refinio/one.core/lib/object-recipes';
import { addEnabledRvMapType } from '@refinio/one.core/lib/reverse-map-updater';
import { ALL_RECIPES } from '../recipes/index';
import { getInstanceIdHash } from '@refinio/one.core/lib/instance';
import * as SecureStore from 'expo-secure-store';
import { SECURE_STORE } from '@src/settings/constants';

// Import recipes and maps
import RecipesStable from '@refinio/one.models/lib/recipes/recipes-stable';
import RecipesExperimental from '@refinio/one.models/lib/recipes/recipes-experimental';
import RoleCertificate from '../recipes/RoleCertificate';

// Create message bus for crypto helpers
const cryptoMessageBus = createMessageBus('crypto-helpers');

// Recipe maps for reverse lookups
export const RECIPE_MAPS = new Map<OneObjectTypeNames, Set<string>>([
  ['Someone' as OneObjectTypeNames, new Set(['personId', 'mainProfile', 'identities'])],
  ['Profile' as OneObjectTypeNames, new Set(['personId', 'owner'])],
  ['LLM' as OneObjectTypeNames, new Set(['name', 'personId', 'someoneId', 'backend', 'localModel'])]
]);

// Global state
let model: AppModel | undefined;
let authenticator: MultiUser | undefined;

/**
 * Initialize the platform environment
 */
export async function initializePlatform(): Promise<void> {
  try {
    await objectEvents.init();
  } catch (err) {
    // If already initialized, continue
    if (err instanceof Error && err.message.includes('already initialized')) {
      return;
    }
    throw err;
  }

  await ensurePlatformLoaded();
  await initCryptoHelpers();
}

/**
 * Initializes or returns existing model instance
 * Only called after successful login
 */
export async function initModel(auth: MultiUser): Promise<Model> {
  if (model?.state.currentState === 'Initialised') {
    return model;
  }

  if (auth.authState.currentState !== 'logged_in') {
    throw new Error('Cannot initialize model - user not logged in');
  }

  try {
    // Create and store model instance
    const newModel = new AppModel(COMMSERVER_URL);
    newModel.setAuth(auth);
    model = newModel;

    // Initialize model and wait for completion
    await newModel.init();
    
    return model;
  } catch (err) {
    model = undefined;
    console.error('[Init] Failed to initialize model:', err);
    throw err;
  }
}

/**
 * Gets the current model instance
 */
export function getModel(): AppModel | undefined {
  console.log('[Init] Getting app model instance:', model ? 'exists' : 'null');
  return model;
}

/**
 * Clears the current model instance
 */
export async function clearModel(): Promise<void> {
  if (!model) return;

  try {
    await model.shutdown();
  } catch (err) {
    console.error('[Init] Error during model shutdown:', err);
  }
  model = undefined;
}

/**
 * Sets up auth state change handler for model lifecycle management
 */
function setupAuthStateHandler(auth: MultiUser): void {
  auth.authState.onStateChange(async (fromState: string, toState: string) => {
    try {
      if (toState === 'logging_in') {
        await clearModel();
      } else if (toState === 'logged_in' && !model) {
        await initModel(auth);
      } else if (toState === 'logged_out' || toState === 'logging_out') {
        await clearModel();
      }
    } catch (err) {
      if (err instanceof Error && 
          !err.message.includes('User does not exist') &&
          !err.message.includes('without an active instance')) {
        console.error('[Init] Error in auth state handler:', err);
      }
    }
  });
}

/**
 * Creates a new authenticator instance
 */
export async function createInstance(): Promise<MultiUser> {
  if (authenticator) {
    return authenticator;
  }

  try {
    const recipes: Recipe[] = [
      ...RecipesStable,
      ...RecipesExperimental,
      ...ALL_RECIPES
    ];

    authenticator = new MultiUser({
      directory: APP_CONFIG.name,
      recipes,
      reverseMaps: RECIPE_MAPS,
      reverseMapsForIdObjects: new Map<OneVersionedObjectTypeNames, Set<string>>([
        ['LLM' as OneVersionedObjectTypeNames, new Set(['filename'])]
      ])
    });
    
    setupAuthStateHandler(authenticator);
    return authenticator;
  } catch (err) {
    if (err instanceof Error && !err.message.includes('User does not exist')) {
      console.error('[Init] Failed to create authenticator:', err);
    }
    throw err;
  }
}

/**
 * Gets the current authenticator instance
 */
export function getAuthenticator(): MultiUser {
  console.log('[Init] Getting authenticator instance');
  if (!authenticator) {
    console.error('[Init] Authenticator not initialized');
    throw new Error('Authenticator not initialized');
  }
  return authenticator;
}

export default {
  createInstance,
  getModel,
  getAuthenticator,
  clearModel,
  initModel
}; 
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

// Import recipes and maps
import RecipesStable from '@refinio/one.models/lib/recipes/recipes-stable';
import RecipesExperimental from '@refinio/one.models/lib/recipes/recipes-experimental';
import RoleCertificate from '../recipes/RoleCertificate';

// Create message bus for crypto helpers
const cryptoMessageBus = createMessageBus('crypto-helpers');

// Global state with initialization tracking
let model: AppModel | undefined;
let authenticator: MultiUser | undefined;
let platformInitialized = false;
let objectEventsInitialized = false;
let initializationInProgress = false;

// Update recipe maps
const RECIPE_MAPS = new Map<OneObjectTypeNames, Set<string>>([
  ['Someone' as OneObjectTypeNames, new Set(['personId', 'mainProfile', 'identities'])],
  ['Profile' as OneObjectTypeNames, new Set(['personId', 'owner'])],
  ['LLM' as OneObjectTypeNames, new Set(['name', 'personId', 'someoneId', 'backend', 'localModel'])]
]);

// Early debug logging
const earlyDebug = (msg: string) => {
  console.log(`[INIT_EARLY] ${msg}`);
};

earlyDebug('Loading initialization module');

/**
 * Initialize the platform environment
 * This must be called before any other initialization
 */
export async function initializePlatform(): Promise<void> {
  if (platformInitialized) {
    earlyDebug('Platform already initialized');
    return;
  }

  if (initializationInProgress) {
    earlyDebug('Platform initialization already in progress');
    return;
  }

  initializationInProgress = true;

  try {
    earlyDebug('Starting platform initialization');
    
    // Initialize object events first if not already initialized
    if (!objectEventsInitialized) {
      earlyDebug('Initializing object events');
      try {
        await objectEvents.init();
        objectEventsInitialized = true;
        earlyDebug('Object events initialized');
      } catch (err) {
        if (err instanceof Error && err.message.includes('already initialized')) {
          objectEventsInitialized = true;
          earlyDebug('Object events were already initialized');
        } else {
          throw err;
        }
      }
    }
    
    // Ensure platform is loaded next
    await ensurePlatformLoaded();
    earlyDebug('Platform loaded');
    
    // Initialize crypto helpers
    await initCryptoHelpers();
    earlyDebug('Crypto initialized successfully');
    
    // Load any required assets
    earlyDebug('Starting asset loading');
    // Add asset loading here if needed
    earlyDebug('Assets loaded successfully');
    
    platformInitialized = true;
    earlyDebug('Platform initialization complete');
  } catch (err) {
    console.error('[Init] Platform initialization failed:', err);
    if (err instanceof Error) {
      console.error('[Init] Error stack:', err.stack);
    }
    // Reset flags on error to allow retry
    platformInitialized = false;
    objectEventsInitialized = false;
    throw err;
  } finally {
    initializationInProgress = false;
  }
}

/**
 * Initializes or returns existing model instance
 */
export async function initModel(auth: MultiUser): Promise<Model> {
  earlyDebug('initModel called');
  
  if (model) {
    earlyDebug('Returning existing model instance');
    return model as Model;
  }

  try {
    // Check if we have a valid instance owner
    if (auth.authState.currentState !== 'logged_in') {
      throw new Error('Cannot initialize model - user not logged in');
    }

    // Register all recipes first
    earlyDebug('Registering application recipes');
    
    // Register core recipes first
    const coreRecipes = [
      ...(Array.isArray(RecipesStable) ? RecipesStable : []),
      ...(Array.isArray(RecipesExperimental) ? RecipesExperimental : [])
    ];

    earlyDebug('Registering core recipes');
    for (const recipe of coreRecipes) {
      if (recipe && typeof recipe === 'object' && 'name' in recipe && !hasRecipe(recipe.name)) {
        addRecipeToRuntime(recipe);
      }
    }

    // Then register application recipes
    earlyDebug('Registering application recipes');
    if (ALL_RECIPES && Array.isArray(ALL_RECIPES)) {
      for (const recipe of ALL_RECIPES) {
        if (recipe && typeof recipe === 'object' && 'name' in recipe && !hasRecipe(recipe.name)) {
          addRecipeToRuntime(recipe);
        }
      }
    }
    
    earlyDebug('Recipes registered');

    // Initialize LLMManager first
    console.log('[Init] Initializing LLMManager');
    const newModel = new AppModel(COMMSERVER_URL);
    newModel.setAuth(auth);
    await newModel.init();

    const me = await newModel.leuteModel.me();
    const profile = await me.mainProfile();
    const modelManager = await LLMManager.getInstance(
        profile.personId,
        newModel.channelManager,
        newModel.leuteModel,
        newModel.topicModel
    );
    console.log('[Init] LLMManager initialized');

    // Set model manager and continue initialization
    newModel.setModelManager(modelManager);
    model = newModel as AppModel;

    // Check if we have any models loaded
    const models = await modelManager.listModels();
    if (models.length === 0) {
      earlyDebug('No models found');
      // Just log the state - consumers can listen to model changes through LLMManager
      console.warn('[Init] No models available in LLMManager');
    }
    
    earlyDebug('Model initialized successfully');
    return model;
  } catch (err) {
    console.error('[Init] Failed to initialize model:', err);
    if (err instanceof Error) {
      console.error('[Init] Error stack:', err.stack);
    }
    throw err;
  } finally {
    // Clear LLMManager instance
    LLMManager.clearInstance();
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
 * Safely shuts down and clears the model
 */
export async function clearModel(): Promise<void> {
  console.log('[Init] Clearing app model');
  if (model) {
    try {
      console.log('[Init] Shutting down existing app model');
      // First shutdown the model which will cleanup all sub-models
      await model.shutdown();
      
      // Clear LLMManager instance
      LLMManager.clearInstance();
      
      // Clear the model reference
      model = undefined;
      
      // Finally cleanup the instance
      await closeAndDeleteCurrentInstance();
      
      console.log('[Init] App model and instance cleared successfully');
    } catch (err) {
      // Only log cleanup errors if they're not about missing instance
      if (err instanceof Error && !err.message.includes('without an active instance')) {
        console.error('[Init] Error clearing app model:', err);
        console.error('[Init] Error stack:', err.stack);
      }
    }
  }
}

/**
 * Sets up auth state change handler for model lifecycle management
 */
function setupAuthStateHandler(auth: MultiUser): void {
  console.log('[Init] Setting up auth state handler');
  
  auth.authState.onStateChange(async (fromState: string, toState: string) => {
    try {
      console.log(`[Init] Auth state changed: ${fromState} -> ${toState}`);
      
      if (toState === 'logging_in') {
        console.log('[Init] Cleaning up before login');
        // Ensure clean slate before login
        await clearModel();
        // Wait for cleanup to complete
        await new Promise(resolve => setTimeout(resolve, 100));
      } else if (toState === 'logged_in') {
        console.log('[Init] Initializing app model after login');
        // Check if we already have a model
        if (!model) {
          await initModel(auth);
        } else {
          console.warn('[Init] Model already exists during login, this should not happen');
          // Clean up and reinitialize
          await clearModel();
          await initModel(auth);
        }
      } else if (toState === 'logged_out' || toState === 'logging_out') {
        console.log('[Init] Cleaning up after logout');
        await clearModel();
        // Wait for cleanup to complete
        await new Promise(resolve => setTimeout(resolve, 100));
      }
    } catch (err) {
      // Only log errors that aren't about missing user/instance
      if (err instanceof Error && 
          !err.message.includes('User does not exist') &&
          !err.message.includes('without an active instance')) {
        console.error('[Init] Error in auth state handler:', err);
        console.error('[Init] Error stack:', err.stack);
      }
      // Don't rethrow - we want to keep the auth state handler running
      // Just log the error and continue
    }
  });
  
  console.log('[Init] Auth state handler setup complete');
}

/**
 * Creates a new authenticator instance
 */
export async function createInstance(): Promise<MultiUser> {
  console.log('[Init] Creating new authenticator instance');
  
  if (authenticator) {
    console.log('[Init] Returning existing authenticator instance');
    return authenticator;
  }

  try {
    console.log('[Init] Loading recipes');
    const recipes: Recipe[] = [
      ...RecipesStable,
      ...RecipesExperimental,
      ...ALL_RECIPES, // Our application recipes including LLM
    ];
    console.log('[Init] Recipes loaded:', recipes.length);

    // Create MultiUser instance - Someone type registration is handled by MultiUser
    console.log('[Init] Creating MultiUser instance');
    authenticator = new MultiUser({
      directory: APP_CONFIG.name,
      recipes,
      reverseMaps: RECIPE_MAPS,
      // LLM reverse maps for filename
      reverseMapsForIdObjects: new Map<OneVersionedObjectTypeNames, Set<string>>([
        ['LLM' as OneVersionedObjectTypeNames, new Set(['filename'])]
      ])
    });
    
    // Set up auth state handler
    setupAuthStateHandler(authenticator);
    
    console.log('[Init] Authenticator created and initialized');
    return authenticator;
  } catch (err) {
    // Only log errors that aren't about missing user
    if (err instanceof Error && !err.message.includes('User does not exist')) {
      console.error('[Init] Failed to create authenticator:', err);
      console.error('[Init] Error stack:', err.stack);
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

/**
 * Initialize recipes and reverse maps
 */
export function registerRecipes() {
  // Register all recipes
  ALL_RECIPES.forEach(recipe => {
    if (!hasRecipe(recipe.name)) {
      addRecipeToRuntime(recipe);
    }
  });

  // Register reverse maps
  RECIPE_MAPS.forEach((fields, recipeName) => {
    addEnabledRvMapType(recipeName, fields);
  });
}

export default {
  createInstance,
  getModel,
  getAuthenticator,
  clearModel,
  initModel
}; 
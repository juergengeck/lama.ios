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
import { initializeQuicTransport } from '@src/models/network/setup';
import { Model } from '@refinio/one.models/lib/models/Model.js';
import { AppModel } from '@src/models/AppModel';
import { LLMManager } from '@src/models/ai/LLMManager';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import type { Recipe, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { OneVersionedObjectInterfaces } from '@OneObjectInterfaces';
import { closeAndDeleteCurrentInstance } from '@refinio/one.core/lib/instance';
import { createError } from '@refinio/one.core/lib/errors';
import { APP_CONFIG, COMMSERVER_URL } from '@src/config/app';
import MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { onUnversionedObj } from '@refinio/one.core/lib/storage-unversioned-objects';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects';
import { hasRecipe, addRecipeToRuntime } from '@refinio/one.core/lib/object-recipes';
import { addEnabledRvMapType } from '@refinio/one.core/lib/reverse-map-updater';
import { ALL_RECIPES } from '../recipes/index';
import { getInstanceIdHash } from '@refinio/one.core/lib/instance';
import { createDeviceSettingsService } from '@src/services/createDeviceSettingsService';
import { registerServices } from '@src/services/registerServices';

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
let quicTransportInitialized = false;

// Update recipe maps
const RECIPE_MAPS = new Map<OneObjectTypeNames, Set<string>>([
  ['LLM' as OneObjectTypeNames, new Set(['name', 'someoneId'])]
]);

// Early debug logging
const earlyDebug = (msg: string) => {
  console.log(`[INIT_EARLY] ${msg}`);
};

earlyDebug('Loading initialization module');

/**
 * Platform initialization
 * 
 * Sets up all platform-specific functionality and ensures the app
 * can run across different environments.
 */
export async function initializePlatform() {
  if (platformInitialized) {
    return;
  }

  try {
    // Initialize QUIC transport as early as possible
    // This uses our simplified cross-platform implementation
    initializeQuicTransport();
    
    // ... existing initialization ...
  } catch (err) {
    console.error('[Initialization] Failed to initialize platform:', err);
    throw createError('Failed to initialize platform', { cause: err });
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

  // Add a global timeout for the entire initialization process
  const GLOBAL_TIMEOUT = 30000; // 30 seconds
  let initializationTimeout: number | null = null;
  let isTimedOut = false;
  
  // Create a promise that will reject after the timeout
  const timeoutPromise = new Promise<Model>((_, reject) => {
    initializationTimeout = setTimeout(() => {
      isTimedOut = true;
      reject(new Error('App initialization timed out after 30 seconds'));
    }, GLOBAL_TIMEOUT);
  });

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

    // Create a promise for the normal initialization flow
    const initPromise = (async () => {
      // Initialize LLMManager first
      console.log('[Init] Initializing LLMManager');
      const newModel = new AppModel(COMMSERVER_URL);
      newModel.setAuth(auth);
      await newModel.init();

      // Create and register device settings service
      console.log('[Init] Creating DeviceSettingsService');
      const deviceSettingsService = await createDeviceSettingsService(newModel as any);
      registerServices(newModel, deviceSettingsService);
      console.log('[Init] DeviceSettingsService registered');

      const me = await newModel.leuteModel.me();
      const profile = await me.mainProfile();
      const modelManager = await LLMManager.getInstance(
          profile.personId,
          newModel.channelManager,
          newModel.leuteModel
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
    })();
    
    // Race the initialization against the timeout
    return await Promise.race([initPromise, timeoutPromise]);
  } catch (err) {
    console.error('[Init] Failed to initialize model:', err);
    if (err instanceof Error) {
      console.error('[Init] Error stack:', err.stack);
    }
    
    if (isTimedOut) {
      console.error('[Init] INITIALIZATION TIMED OUT - Creating partial app model for recovery');
      // Create a minimal app model to allow the app to at least start
      try {
        const recoveryModel = new AppModel(COMMSERVER_URL);
        recoveryModel.setAuth(auth);
        // Set the app state to initialized even though it's not fully initialized
        // This will allow the UI to become responsive
        recoveryModel.state.currentState = 'Initialised';
        model = recoveryModel as AppModel;
        console.warn('[Init] Created partial recovery model - app will have limited functionality');
        return model;
      } catch (recoveryError) {
        console.error('[Init] Even recovery initialization failed:', recoveryError);
        throw new Error(`App initialization timed out and recovery failed: ${String(err)}`);
      }
    }
    
    throw err;
  } finally {
    // Clear the timeout
    if (initializationTimeout) {
      clearTimeout(initializationTimeout);
    }
    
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
      await model.shutdown();
      // Clear LLMManager instance
      LLMManager.clearInstance();
      model = undefined;
      console.log('[Init] App model cleared successfully');
    } catch (err) {
      console.error('[Init] Error clearing app model:', err);
      if (err instanceof Error) {
        console.error('[Init] Error stack:', err.stack);
      }
      // Still clear the references even if shutdown fails
      LLMManager.clearInstance();
      model = undefined;
      throw err;
    }
  } else {
    console.log('[Init] No app model to clear');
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
        await clearModel();
      } else if (toState === 'logged_in') {
        console.log('[Init] Initializing app model after login');
        try {
          await initModel(auth);
          console.log('[Init] Model initialized successfully');
        } catch (initError) {
          console.error('[Init] Failed to initialize model:', initError);
          if (initError instanceof Error) {
            // Log the error details for debugging
            console.error('[Init] Error details:', initError.message);
            console.error('[Init] Error stack:', initError.stack);
          }
          
          // Don't rethrow - we want to keep the auth state handler running
          // Just log the error and continue
        }
      } else if (toState === 'logged_out' || toState === 'logging_out') {
        console.log('[Init] Cleaning up after logout');
        await clearModel();
      }
    } catch (err) {
      console.error('[Init] Error in auth state handler:', err);
      if (err instanceof Error) {
        console.error('[Init] Error stack:', err.stack);
      }
      // Don't rethrow - we want to keep the auth state handler running
      // Just log the error and continue
    }
  });
  
  console.log('[Init] Auth state handler setup complete');
}

/**
 * Creates or returns existing authenticator instance
 */
export async function createInstance(): Promise<MultiUser> {
  console.log('[Init] Starting createInstance');
  
  if (authenticator) {
    console.log('[Init] Returning existing authenticator');
    return authenticator;
  }

  try {
    console.log('[Init] Loading recipes');
    const recipes: Recipe[] = [
      ...RecipesStable,
      ...RecipesExperimental,
      ...ALL_RECIPES, // Our application recipes including AIMetadata
    ];
    console.log('[Init] Recipes loaded:', recipes.length);

    console.log('[Init] Registering recipes with runtime');
    for (const recipe of recipes) {
      if (!hasRecipe(recipe.name)) {
        addRecipeToRuntime(recipe);
      }
    }
    console.log('[Init] All recipes registered');

    // Create MultiUser instance - Someone type registration is handled by MultiUser
    console.log('[Init] Creating MultiUser instance');
    authenticator = new MultiUser({
      directory: APP_CONFIG.name,
      recipes,
      reverseMaps: new Map<OneObjectTypeNames, Set<string>>([
        ['Someone', new Set(['personId', 'mainProfile', 'identities'])],
        ['Profile', new Set(['personId', 'owner'])]
      ]),
      // AIMetadata reverse maps are now only registered here
      reverseMapsForIdObjects: new Map([
        ['AIMetadata', new Set(['filename'])]
      ])
    });
    
    // Set up auth state handler
    setupAuthStateHandler(authenticator);
    
    console.log('[Init] MultiUser instance created successfully');
    return authenticator;
  } catch (err) {
    console.error('[Init] Failed to create instance:', err);
    if (err instanceof Error) {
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
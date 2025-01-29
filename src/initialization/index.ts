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
import { AppModel } from '@src/models/AppModel';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { Model } from '@src/models/Model';
import { ModelManager } from '@src/models/ai/ModelManager';
import { recipes as AIModelRecipes } from '@src/models/ai/recipes';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import type { Instance, Recipe, OneObjectTypeNames } from '@refinio/one.core/lib/recipes';
import { closeAndDeleteCurrentInstance } from '@refinio/one.core/lib/instance';
import { createError } from '@refinio/one.core/lib/errors';
import { APP_CONFIG, COMMSERVER_URL } from '@src/config/app';
import MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { onUnversionedObj } from '@refinio/one.core/lib/storage-unversioned-objects';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects';
import { hasRecipe, addRecipeToRuntime } from '@refinio/one.core/lib/object-recipes';

// Import recipes and maps
import RecipesStable from '@refinio/one.models/lib/recipes/recipes-stable';
import RecipesExperimental from '@refinio/one.models/lib/recipes/recipes-experimental';
import { RoleCertificateRecipe, RoleCertificateReverseMap } from '@src/utils/RoleCertificate';
import { AIModelMetadataReverseMap } from '@src/models/ai/recipes';

// Create message bus for crypto helpers
const cryptoMessageBus = createMessageBus('crypto-helpers');

// Global state
let model: Model | undefined;
let authenticator: MultiUser | undefined;
let platformInitialized = false;

// Early debug logging - this should show up even if logger isn't initialized
const earlyDebug = (msg: string) => {
  console.log(`[INIT_EARLY] ${msg}`);
  // @ts-ignore - __DEV__ is defined by React Native
  if (global.__DEV__) {
    console.warn(`[INIT_EARLY] ${msg}`); // Warnings show up more reliably in dev
  }
};

earlyDebug('Loading initialization module');

// Initialize object event dispatcher
let objectEventsInitialized = false;

/**
 * Initialize the platform environment
 * This must be called before any other initialization
 */
export async function initializePlatform(): Promise<void> {
  if (platformInitialized) {
    return;
  }

  try {
    earlyDebug('Starting platform initialization');
    
    // Initialize object events first
    if (!objectEventsInitialized) {
      earlyDebug('Initializing object events');
      await objectEvents.init();
      objectEventsInitialized = true;
      earlyDebug('Object events initialized');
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
    throw err;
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

    earlyDebug('Creating new model instance');
    earlyDebug(`Using COMMSERVER_URL: ${COMMSERVER_URL}`);
    const newModel = new AppModel(COMMSERVER_URL);
    earlyDebug('Model instance created, starting initialization');
    
    // Set auth before initialization
    newModel.setAuth(auth);
    earlyDebug('Auth set on model');
    
    await newModel.init();
    
    // Check if we have any models loaded
    const modelManager = newModel.getModelManager();
    const models = await modelManager.listModels();
    if (models.length === 0) {
      earlyDebug('No models found');
      // Just log the state - consumers can listen to model changes through ModelManager
      console.warn('[Init] No models available in ModelManager');
    }
    
    earlyDebug('Model initialized successfully');
    model = newModel as Model;
    return model;
  } catch (err) {
    console.error('[Init] Failed to initialize model:', err);
    if (err instanceof Error) {
      console.error('[Init] Error stack:', err.stack);
    }
    throw err;
  }
}

/**
 * Gets the current model instance
 */
export function getModel(): Model | undefined {
  console.log('[Init] Getting model instance:', model ? 'exists' : 'null');
  return model;
}

/**
 * Safely shuts down and clears the model
 */
export async function clearModel(): Promise<void> {
  console.log('[Init] Clearing model');
  if (model) {
    try {
      console.log('[Init] Shutting down existing model');
      await model.shutdown();
      // Clear ModelManager instance
      ModelManager.clearInstance();
      model = undefined;
      console.log('[Init] Model cleared successfully');
    } catch (err) {
      console.error('[Init] Error clearing model:', err);
      if (err instanceof Error) {
        console.error('[Init] Error stack:', err.stack);
      }
      // Still clear the references even if shutdown fails
      ModelManager.clearInstance();
      model = undefined;
      throw err;
    }
  } else {
    console.log('[Init] No model to clear');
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
        console.log('[Init] Initializing model after login');
        await initModel(auth);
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
    // Load recipes
    console.log('[Init] Loading recipes');
    const recipes = [
      ...RecipesStable,
      ...RecipesExperimental,
      ...AIModelRecipes,
      RoleCertificateRecipe
    ];
    console.log('[Init] Recipes loaded:', recipes.length);

    // Register recipes with runtime
    console.log('[Init] Registering recipes with runtime');
    recipes.forEach(recipe => {
      try {
        addRecipeToRuntime(recipe);
      } catch (err) {
        // Log but don't fail if recipe is already registered
        console.warn('[Init] Error registering recipe:', err);
      }
    });

    // Create new instance
    authenticator = new MultiUser({
      directory: APP_CONFIG.name,
      recipes
    });

    // Wait for recipes to be registered
    await new Promise<void>((resolve, reject) => {
      let attempts = 0;
      const maxAttempts = 50; // 5 seconds max
      
      const checkRecipes = () => {
        try {
          attempts++;
          console.log('[Init] Checking for Profile recipe (attempt ' + attempts + ')');
          
          // Check if Profile recipe is available
          const hasProfile = hasRecipe('Profile');
          if (hasProfile) {
            console.log('[Init] Profile recipe registered successfully');
            resolve();
          } else if (attempts >= maxAttempts) {
            console.error('[Init] Timed out waiting for Profile recipe');
            reject(new Error('Timed out waiting for Profile recipe'));
          } else {
            console.log('[Init] Profile recipe not yet available, waiting...');
            setTimeout(checkRecipes, 100);
          }
        } catch (err) {
          console.warn('[Init] Error checking recipes:', err);
          if (attempts >= maxAttempts) {
            reject(err);
          } else {
            setTimeout(checkRecipes, 100);
          }
        }
      };
      
      // Start checking after a short delay to allow MultiUser to initialize
      setTimeout(checkRecipes, 100);
    });
    
    // Set up auth state handler - this will manage model initialization
    setupAuthStateHandler(authenticator);
    
    console.log('[Init] MultiUser instance created successfully');
    
    return authenticator;
  } catch (err) {
    console.error('[Init] Error creating authenticator:', err);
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

export default {
  createInstance,
  getModel,
  getAuthenticator,
  clearModel,
  initModel
}; 
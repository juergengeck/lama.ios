/**
 * Main Initialization Module
 * 
 * Handles core initialization:
 * 1. Recipe loading and MultiUser creation
 * 2. Model initialization and lifecycle management
 * 3. State management and cleanup
 * 
 * This module is the single source of truth for model and authenticator instances.
 */

import { EventEmitter } from 'events';
import { ensurePlatformLoaded } from '@refinio/one.core/lib/system/platform';
import { createRandomString } from '@refinio/one.core/lib/system/crypto-helpers';
import { createMessageBus, type MessageHandlerCb } from '@refinio/one.core/lib/message-bus';
import { init as initCryptoHelpers } from '@refinio/one.core/lib/system/expo/crypto-helpers';
import * as expoCrypto from 'expo-crypto';
import { AppModel } from '@src/models/AppModel';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { Model } from '@src/models/Model';

// Early debug logging - this should show up even if logger isn't initialized
const earlyDebug = (msg: string) => {
  console.log(`[INIT_EARLY] ${msg}`);
  // @ts-ignore - __DEV__ is defined by React Native
  if (global.__DEV__) {
    console.warn(`[INIT_EARLY] ${msg}`); // Warnings show up more reliably in dev
  }
};

earlyDebug('Loading initialization module');

import { APP_CONFIG, COMM_SERVER_URL } from '@src/config/app';
earlyDebug('Config imported');

import MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser';
earlyDebug('MultiUser imported');

import { 
  ReverseMapsStable,
  ReverseMapsForIdObjectsStable
} from '@refinio/one.models/lib/recipes/reversemaps-stable';
import {
  ReverseMapsExperimental,
  ReverseMapsForIdObjectsExperimental
} from '@refinio/one.models/lib/recipes/reversemaps-experimental';
import RecipesStable from '@refinio/one.models/lib/recipes/recipes-stable';
import RecipesExperimental from '@refinio/one.models/lib/recipes/recipes-experimental';
import { RoleCertificateRecipe, RoleCertificateReverseMap } from '@src/utils/RoleCertificate';
import { getInstanceName, getInstanceIdHash } from '@refinio/one.core/lib/instance';
earlyDebug('All dependencies imported');

// Singleton instances
let model: Model | undefined;
let authenticator: MultiUser | undefined;

// Event emitter for initialization state
export const initEvents = new EventEmitter();

// Create message bus for crypto helpers
const cryptoMessageBus = createMessageBus('crypto-helpers');

/**
 * Initialize the platform and verify crypto dependencies are ready.
 * This must be called before any other initialization.
 */
export async function initializePlatform() {
  console.log('[Init] Starting platform initialization');
  
  // Ensure platform is loaded
  await ensurePlatformLoaded();
  console.log('[Init] Platform loaded');
  
  // Initialize crypto helpers directly
  try {
    await initCryptoHelpers();
    console.log('[Init] Crypto initialized successfully');
  } catch (err) {
    console.error('[Init] First crypto initialization attempt failed:', err);
    // Try one more time
    try {
      await initCryptoHelpers();
      console.log('[Init] Crypto initialized on retry');
    } catch (retryErr) {
      console.error('[Init] Crypto initialization retry also failed:', retryErr);
      throw new Error('Crypto initialization failed after retry');
    }
  }
  
  console.log('[Init] Platform initialization complete');
}

/**
 * Initializes or returns existing model instance
 */
export async function initModel(auth: MultiUser): Promise<Model> {
  earlyDebug('initModel called');
  
  if (model) {
    earlyDebug('Returning existing model instance');
    return model;
  }

  try {
    earlyDebug('Creating new model instance');
    earlyDebug(`Using COMM_SERVER_URL: ${COMM_SERVER_URL}`);
    model = new AppModel(COMM_SERVER_URL, undefined, auth);
    earlyDebug('Model instance created, starting initialization');
    await model.init();
    earlyDebug('Model initialized successfully');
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
      model = undefined;
      console.log('[Init] Model cleared successfully');
    } catch (err) {
      console.error('[Init] Error clearing model:', err);
      if (err instanceof Error) {
        console.error('[Init] Error stack:', err.stack);
      }
      // Still clear the reference even if shutdown fails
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
        const instanceName = getInstanceName();
        const instanceId = getInstanceIdHash();

        console.log('[Init] Instance details:', { instanceName, instanceId });

        if (!instanceName || !instanceId) {
          console.error('[Init] Missing instance details:', { instanceName, instanceId });
          throw new Error('Instance not initialized - missing name or id');
        }

        await initModel(auth);
      } else if (toState === 'logged_out') {
        console.log('[Init] Cleaning up after logout');
        await clearModel();
      }
    } catch (err) {
      console.error('[Init] Error in auth state handler:', err);
      if (err instanceof Error) {
        console.error('[Init] Error stack:', err.stack);
      }
      throw err;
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
    console.log('[Init] Creating new MultiUser instance');
    
    // Load recipes
    console.log('[Init] Loading recipes');
    const recipes = [...RecipesStable, ...RecipesExperimental, RoleCertificateRecipe];
    console.log('[Init] Recipes loaded:', recipes.length);
    
    // Load reverse maps
    console.log('[Init] Loading reverse maps');
    const reverseMaps = new Map([
        ...ReverseMapsStable,
        ...ReverseMapsExperimental,
        RoleCertificateReverseMap
    ]);
    console.log('[Init] Reverse maps loaded:', reverseMaps.size);
    
    // Load ID object maps
    console.log('[Init] Loading ID object maps');
    const reverseMapsForIdObjects = new Map([
        ...ReverseMapsForIdObjectsStable,
        ...ReverseMapsForIdObjectsExperimental
    ]);
    console.log('[Init] ID object maps loaded:', reverseMapsForIdObjects.size);

    console.log('[Init] Creating MultiUser with config:', {
      directory: APP_CONFIG.name,
      recipesCount: recipes.length,
      reverseMapsCount: reverseMaps.size,
      reverseMapsForIdObjectsCount: reverseMapsForIdObjects.size
    });

    // Create MultiUser with recipes and maps
    authenticator = new MultiUser({
      directory: APP_CONFIG.name,
      recipes,
      reverseMaps,
      reverseMapsForIdObjects
    });

    if (!authenticator) {
      console.error('[Init] MultiUser constructor returned null');
      throw new Error('Failed to create authenticator - constructor returned null');
    }

    console.log('[Init] MultiUser instance created successfully');
    setupAuthStateHandler(authenticator);
    console.log('[Init] Auth state handler setup complete');
    
    return authenticator;
  } catch (err) {
    console.error('[Init] Error creating authenticator:', err);
    if (err instanceof Error) {
      console.error('[Init] Error stack:', err.stack);
    }
    // Clear the instance if creation fails
    authenticator = undefined;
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
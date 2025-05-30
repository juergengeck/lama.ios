// Enable comprehensive one.core debug output for troubleshooting
process.env.ONE_CORE_DEBUG = 'true';
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'true';
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'true';
process.env.ONE_CORE_NETWORK_DEBUG = 'true';
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
process.env.DEBUG = 'one:*,chum:*,websocket:*,connection:*,handshake:*,-*serialize*,-*lock*,-*promise*,-*version*';
process.env.NODE_DEBUG = '';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'true';
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'true';
process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';
process.env.CHANNEL_MANAGER_DEBUG = 'true';
// Enable comprehensive network debugging
process.env.ONE_NETWORK_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG_LEVEL = 'debug';
process.env.ONE_CHUM_DEBUG = 'true';
process.env.ONE_PROTOCOL_DEBUG = 'true';
process.env.ONE_SYNC_DEBUG = 'true';
process.env.ONE_HANDSHAKE_DEBUG = 'true';

/**
 * Core module initialization
 * 
 * This module handles the initialization of core system components:
 * 1. objectEvents - the event system for storage events
 * 2. LeuteModel - primary identity model
 * 3. ChannelManager - manages channels and messages
 * 4. More models like TopicModel, QuestionnaireModel, etc.
 * 5. TopicModel instrumentation to verify ChannelManager integration
 * 6. Channel event diagnostics to ensure events flow correctly
 * 7. Automatic channel event fixes when needed
 * 
 * Note: The initialization sequence is critical. Do not change the order unless you
 * fully understand the dependencies between components.
 */

// Import debug configuration first
import { configureDebugEnvironment } from '../config/debug';

// Configure debug environment before any other imports
configureDebugEnvironment();

// Import global references second
import '../global/references';

// Import preload third to ensure StateMachine and OEvent are loaded
import './preload';

import { ensurePlatformLoaded } from '@refinio/one.core/lib/system/platform';
import { createRandomString } from '@refinio/one.core/lib/system/crypto-helpers';
import { createMessageBus } from '@refinio/one.core/lib/message-bus.js';
import { init as initCryptoHelpers } from '@refinio/one.core/lib/system/expo/crypto-helpers';
// Import UDP bridge to connect JSI and TurboModule implementations
// import '@src/UDPDirectModuleBridge';
// Import UDP diagnostics
// import { diagnoseUDPModule } from '@src/UDPDirectModule';
// Only import as a type
import type { Model } from '@refinio/one.models/lib/models/Model';
import { AppModel } from '@src/models/AppModel';
import { LLMManager } from '@src/models/ai/LLMManager';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';
import type { Recipe, OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';
import type { OneVersionedObjectInterfaces } from '@OneObjectInterfaces';
import { closeAndDeleteCurrentInstance } from '@refinio/one.core/lib/instance';
import { createError } from '@refinio/one.core/lib/errors.js';
import { APP_CONFIG } from '@src/config/app';
import MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser';
// Only import as a type
import type { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import { onUnversionedObj } from '@refinio/one.core/lib/storage-unversioned-objects';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects';
import { hasRecipe, addRecipeToRuntime } from '@refinio/one.core/lib/object-recipes';
import { addEnabledRvMapType } from '@refinio/one.core/lib/reverse-map-updater';
import { ALL_RECIPES } from '../recipes/index';
import { getInstanceIdHash } from '@refinio/one.core/lib/instance.js';
import { createDeviceSettingsService } from '@src/services/createDeviceSettingsService';
import { registerServices } from '@src/services/registerServices';
import { ModelService } from '@src/services/ModelService';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { COMMSERVER_URL } from '@src/config/server';

// Import recipes and maps
import RecipesStable from '@refinio/one.models/lib/recipes/recipes-stable';
import RecipesExperimental from '@refinio/one.models/lib/recipes/recipes-experimental';
import RoleCertificate from '../recipes/RoleCertificate';

// Create message bus for crypto helpers
const cryptoMessageBus = createMessageBus('crypto-helpers');

// Early debug logging (keep this minimal)
const earlyDebug = (msg: string) => {
  console.log(`[INIT_EARLY] ${msg}`);
};

earlyDebug('Loading initialization module');

// Global authenticator instance (initialized before login)
let authInstance: MultiUser | undefined = undefined;

// Track if we're logged in
let isLoggedIn = false;
let isModelInitializing = false;

// Add protection against multiple auth handler attachment
let handlersAttached = false;

// Add protection against multiple login attempts
let loginInProgress = false;

// Declare variables for object events and platform initialization status
let objectEventsInitialized = false;
let platformInitialized = false;

// Add a proper RECIPE_MAPS definition at the top of the file with other declarations
// Define recipe maps for reverse mapping
const RECIPE_MAPS = new Map<OneObjectTypeNames, Set<string>>();

// Import channelManagerSingleton functions directly
import {
  createChannelManager,
  getChannelManager as getSingletonManager, // Import the getter
  getChannelManagerInstanceId // Import function to get ID
} from './channelManagerSingleton';

// Import storage functions from the specific platform implementation
import { initStorage, closeStorage } from '@refinio/one.core/lib/system/expo/storage-base.js';

// Import InitStorageOptions type
import type { InitStorageOptions } from '@refinio/one.core/lib/storage-base-common.js';

// Note: Using one.core functions for key generation to ensure consistency with LLMManager

import * as SecureStore from 'expo-secure-store';

/**
 * Enhanced loginOrRegister that provides explicit keys during registration
 * This fixes the React Native key generation issue by ensuring proper keys are provided
 */
export async function loginOrRegisterWithKeys(
  auth: MultiUser, 
  email: string, 
  secret: string, 
  instanceName: string
): Promise<void> {
  const { instanceExists } = await import('@refinio/one.core/lib/instance.js');
  
  if (await instanceExists(instanceName, email)) {
    console.log('[Initialization] Instance exists, logging in...');
    await auth.login(email, secret, instanceName);
  } else {
    console.log('[Initialization] Instance does not exist, registering with explicit keys...');
    
    // Generate explicit keys using one.core functions (same as LLMManager)
    const { createKeyPair } = await import('@refinio/one.core/lib/crypto/encryption.js');
    const { createSignKeyPair } = await import('@refinio/one.core/lib/crypto/sign.js');
    
    console.log('[Initialization] Creating explicit key pairs for registration');
    const encryptionKeyPair = createKeyPair();
    const signKeyPair = createSignKeyPair();
    
    // Validate that keys were created properly
    if (!encryptionKeyPair.secretKey || !encryptionKeyPair.publicKey) {
      throw new Error('Failed to create encryption key pair');
    }
    if (!signKeyPair.secretKey || !signKeyPair.publicKey) {
      throw new Error('Failed to create signing key pair');
    }
    
    console.log('[Initialization] Key pairs validated, calling register with explicit keys');
    console.log(`[Initialization] Encryption key length: ${encryptionKeyPair.secretKey.length}`);
    console.log(`[Initialization] Signing key length: ${signKeyPair.secretKey.length}`);
    
    await auth.register(
      email, 
      secret, 
      instanceName, 
      encryptionKeyPair.secretKey, 
      signKeyPair.secretKey
    );
    
    console.log('[Initialization] Registration completed successfully with explicit keys');
    console.log('[Initialization] Note: Secret key verification will happen after login when storage is available');
  }
  
  // CRITICAL FIX: Unlock the keychain immediately after authentication
  console.log('[Initialization] 🔓 Unlocking keychain with user secret...');
  try {
    const { unlockOrCreateKeyChain } = await import('@refinio/one.core/lib/keychain/keychain.js');
    await unlockOrCreateKeyChain(secret);
    console.log('[Initialization] ✅ Keychain unlocked successfully');
  } catch (keychainError) {
    console.error('[Initialization] ❌ Failed to unlock keychain:', keychainError);
    console.error('[Initialization] This will prevent pairing from working correctly');
    // Don't throw here - let the app continue but warn about the issue
  }
}

/**
 * Get the global authenticator instance
 * This is safe to call before login
 */
export function getAuthenticator(): MultiUser | undefined {
  return authInstance;
}

/**
 * Get the global AppModel instance
 * Returns undefined if not logged in
 */
export function getModel(): AppModel | undefined {
  return isLoggedIn ? ModelService.getModel() : undefined;
}

/**
 * Clear the model instance
 * Called during logout
 */
export async function clearModel(): Promise<void> {
  const model = ModelService.getModel();
  if (model) {
    console.log('[Initialization] Clearing model instance');
    try {
      await model.shutdown();
      ModelService.clearModel();
      console.log('[Initialization] Model shutdown completed');
    } catch (error: unknown) {
      console.error('[Initialization] Error during model shutdown:', error);
    }
  }
  isLoggedIn = false;
}

// Note: Previously had EnhancedMultiUser wrapper to fix key generation issues,
// but this has been fixed upstream in one.models, so we can use MultiUser directly

/**
 * Create a new authenticator instance
 * This happens BEFORE login - minimal setup only
 */
export async function createInstance(): Promise<MultiUser> {
  // Check if instance already exists
  if (authInstance) {
    console.log('[Initialization] Reusing existing authenticator instance');
    return authInstance;
  }

  console.log('[Initialization] Creating minimal authenticator instance with standard MultiUser');
  
  try {
    // Ensure platform is initialized first
    if (!platformInitialized) {
      console.log('[Initialization] Platform not initialized, initializing now...');
      await initializePlatform();
    }
    
    // Create auth instance using standard MultiUser (fixed upstream)
    authInstance = new MultiUser({
      directory: APP_CONFIG.name,
      recipes: [
        ...RecipesStable,
        ...RecipesExperimental,
        ...ALL_RECIPES
      ],
      reverseMaps: new Map<OneObjectTypeNames, Set<string>>([
        ['Someone', new Set(['personId', 'mainProfile', 'identities'])],
        ['Profile', new Set(['personId', 'owner'])]
      ]),
      reverseMapsForIdObjects: new Map([
        ['AIMetadata', new Set(['filename'])]
      ]) as unknown as Map<keyof OneVersionedObjectInterfaces, Set<string>>
    });
    
    // Log the state to confirm it's properly initialized by the constructor
    console.log(`[Initialization] Auth state after creation: ${authInstance.authState?.currentState || 'undefined'}`);
    
    // Attach handlers once - only the first time we create the instance
    await attachAuthHandlers(authInstance);
    
    console.log('[Initialization] Standard MultiUser authenticator instance created');
    return authInstance;
  } catch (error) {
    console.error('[Initialization] Error creating authenticator instance:', error);
    throw error;
  }
}

/**
 * Attach login/logout handlers to the authenticator
 * This is separated to ensure we only attach handlers once
 */
async function attachAuthHandlers(auth: MultiUser): Promise<void> {
  if (handlersAttached) {
    console.log('[Initialization] Auth handlers already attached, skipping');
    return;
  }
  
  console.log('[Initialization] Attaching auth handlers...');
  
  try {
    // Add debug log for initial state
    console.log(`[Initialization] Auth state before handler attachment: ${auth.authState?.currentState}`);
    
    // Log listener attachment
    console.log('[Initialization] Adding auth state change listener for debugging');
    const debugUnsubscribe = auth.authState.onStateChange.listen((fromState, toState) => {
      console.log(`[Initialization] AUTH STATE CHANGE: ${fromState} -> ${toState}`);
    });
    
    // Set up login/logout handlers
    console.log('[Initialization] Attaching onLogin handler');
    auth.onLogin(async (instanceName, _secret) => {
      console.log(`[Initialization] Login handler triggered for instance: ${instanceName}`);
      
      // Prevent multiple concurrent login attempts
      if (loginInProgress) {
        console.warn('[Initialization] Login already in progress, ignoring duplicate login handler call');
        return;
      }
      
      if (isLoggedIn) {
        console.warn('[Initialization] Already logged in, ignoring duplicate login handler call');
        return;
      }
      
      loginInProgress = true;
      
      try {
        isLoggedIn = true;
        
        // A. Initialize storage *after* login, *before* model initialization
        try {
          const instanceId = getInstanceIdHash(); // Get the instance ID hash after login
          if (!instanceId) {
            throw new Error('Instance ID hash not available after login');
          }
          console.log(`[Initialization] Initializing storage for instance: ${instanceId}`);
          // Ensure all required options are provided, especially instanceIdHash
          const storageOptions: InitStorageOptions = {
             instanceIdHash: instanceId,
             name: APP_CONFIG.name, // Use app name for directory
             encryptStorage: false, // Example: disable encryption
             secretForStorageKey: _secret // Pass the login secret
             // Add other options like wipeStorage if needed, e.g., wipeStorage: false
          };
          await initStorage(storageOptions); // Pass the options object
          console.log('[Initialization] Storage system initialized');
        } catch (error) {
          console.error('[Initialization] Failed to initialize storage:', error);
          isLoggedIn = false; // Prevent further initialization if storage fails
          loginInProgress = false;
          return; // Stop execution here
        }
        
        // B. Initialize model after storage is ready
        try {
          console.log('[Initialization] Initializing model after successful login and storage setup');
          await initModel(auth);
          console.log('[Initialization] Model initialized successfully after login');
          
          // D. Verify secret keys after model initialization
          console.log('[Initialization] Performing post-login secret key verification...');
          await verifySecretKeysAfterLogin();
        } catch (error: any) { // Use any or unknown
          console.error('[Initialization] Failed to initialize model after login:', error);
          isLoggedIn = false;
          // Consider closing storage if model init fails?
          // await closeStorage(); 
        }
      } finally {
        loginInProgress = false;
      }
    });
    
    console.log('[Initialization] Attaching onLogout handler');
    auth.onLogout(async () => {
      console.log('[Initialization] Logout handler triggered');
      const wasLoggedIn = isLoggedIn; // Store previous state
      isLoggedIn = false; // Update state immediately
      
      // A. Clear stored credentials first
      try {
        await clearStoredCredentials();
        console.log('[Initialization] Stored credentials cleared during logout');
      } catch (error) {
        console.error('[Initialization] Error clearing credentials during logout:', error);
      }
      
      // B. Shutdown the model
      const model = ModelService.getModel();
      if (model) {
        console.log('[Initialization] Shutting down model...');
        try {
          await model.shutdown();
          console.log('[Initialization] Model shutdown completed');
        } catch (error: any) { // Use any or unknown
          console.error('[Initialization] Error during model shutdown:', error);
        } finally {
          ModelService.clearModel(); // Clear model regardless of shutdown success
        }
      }
      
      // C. Close storage only if the user was actually logged in before
      if (wasLoggedIn) {
          console.log('[Initialization] Closing storage...');
          try {
              closeStorage(); // Call closeStorage
              console.log('[Initialization] Storage closed successfully.');
          } catch (error) {
              console.error('[Initialization] Error closing storage:', error);
          }
      } else {
          console.log('[Initialization] Skipping storage close as user was not logged in.');
      }
    });
    
    // Add additional test trigger to verify handlers are working
    setTimeout(() => {
      console.log('[Initialization] Testing auth state listener responsiveness...');
      try {
        // Just log current state to verify listener is alive
        console.log(`[Initialization] Current auth state: ${auth.authState?.currentState}`);
      } catch (error) {
        console.error('[Initialization] Error in auth state listener test:', error);
      }
    }, 3000);
    
    handlersAttached = true;
    console.log('[Initialization] Auth handlers attached successfully');
  } catch (error) {
    console.error('[Initialization] Error attaching auth handlers:', error);
    throw error;
  }
}

/**
 * Initialize the message bus
 * Only called AFTER successful login
 */
const initializeMessageBus = async () => {
  try {
    // Import our streamlined message bus utility
    const messageBusUtils = await import('../utils/message-bus').then(m => m.default);
    
    // Set log level to 'none' to disable all output including channel-related logs
    messageBusUtils.setLogLevel('none');
    console.log('[Initialization] MessageBus output disabled to reduce log noise');
    
    return true;
  } catch (error) {
    console.error('[Initialization] Failed to initialize message bus:', error);
    return false;
  }
};

/**
 * Main model initialization after successful login
 */
export async function initModel(auth?: MultiUser): Promise<AppModel> {
  // Prevent multiple simultaneous model initializations
  if (isModelInitializing) {
    console.log('[initModel] Model initialization already in progress, waiting...');
    while (isModelInitializing && !ModelService.getModel()) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const existingModel = ModelService.getModel();
    if (existingModel) {
      console.log('[initModel] Found existing model from concurrent initialization');
      return existingModel;
    }
  }
  
  // Check if model already exists and is initialized
  const existingModel = ModelService.getModel();
  if (existingModel && existingModel.state?.currentState === 'Initialised') {
    console.log('[initModel] Model already exists and is initialized, returning existing model');
    return existingModel;
  }
  
  // Mark as initializing
  isModelInitializing = true;
  
  try {
    console.log('[initModel] Starting model initialization...');
    if (!auth) {
      throw new Error('[initModel] Authenticator instance is required');
    }
    
    console.log('[initModel] Ensuring platform is loaded...');
    await ensurePlatformLoaded(); 
    console.log('[initModel] Platform loaded.');
    
    // Note: Removed explicit one.core initialization 
    // one.core embraces circular dependencies with ambient datatypes
    // and handles its own initialization order naturally
    
    // Initialize network components before any models that might use them
    console.log('[initModel] Initializing network components...');
    try {
      // Import dynamically to avoid circular dependencies
      const { initializeQuicTransport } = await import('@src/models/network/setup');
      await initializeQuicTransport();
      console.log('[initModel] Network components initialized successfully');
    } catch (error) {
      console.error('[initModel] Error initializing network components:', error);
      // Continue with initialization - network is non-critical for basic functionality
    }
    
    // --- Restore Original Logic Flow --- 
    // 1. Create and init temporary LeuteModel for ChannelManager
    console.log('[initModel] Creating temporary LeuteModel...');
    const tempLeuteModel = new LeuteModel(COMMSERVER_URL);
    console.log('[initModel] Initializing temporary LeuteModel...');
    await tempLeuteModel.init();
    console.log('[initModel] Temporary LeuteModel initialized.');

    // 2. Create ChannelManager singleton using the initialized LeuteModel
    console.log('[initModel] Creating ChannelManager singleton...');
    const channelManager = createChannelManager(tempLeuteModel); // Pass LeuteModel
    if (!channelManager) { // Add check
        throw new Error('[initModel] Failed to create ChannelManager singleton');
    }
    console.log('[initModel] ChannelManager singleton created successfully.');
    // --- End Restore --- 

    // Create the AppModel instance 
    console.log('[initModel] Creating new AppModel instance...');
    const model = new AppModel(COMMSERVER_URL); 
    console.log('[initModel] AppModel instance created.');

    // Set the authenticator instance on the model
    console.log('[initModel] Setting authenticator on AppModel...');
    model.setAuth(auth);
    console.log('[initModel] Authenticator set on AppModel.');

    // Register model with the service *before* init to prevent race conditions
    // where other code might try to get the model during initialization
    console.log('[initModel] Registering model with ModelService (before init)');
    ModelService.setModel(model);

    // Perform asynchronous initialization within AppModel (this likely uses ChannelManager)
    console.log('[initModel] Calling model.init()...');
    try {
      await model.init();
      console.log('[initModel] model.init() completed.');
    } catch (error) {
      // If init fails, remove from ModelService to allow retry
      console.error('[initModel] model.init() failed, clearing from ModelService:', error);
      ModelService.clearModel(); 
      throw error;
    }
    
    // Additional setup like service registration
    console.log('[initModel] Registering services...');
    registerServices(model);
    console.log('[initModel] Services registered.');

    console.log('[initModel] FULL Initialization complete. Returning model.');
    return model;
  } catch (error) {
    console.error('[initModel] CRITICAL ERROR during model initialization:', error);
    ModelService.clearModel(); 
    throw error; 
  } finally {
    isModelInitializing = false;
  }
}

/**
 * Initialize objectEvents as early as possible
 * This should be called during platform initialization, 
 * before any model loading or login attempts.
 * Matches one.leute's approach of early objectEvents configuration.
 */
async function initializeObjectEvents() {
  if (objectEventsInitialized) {
    earlyDebug('objectEvents already initialized');
    return;
  }

  try {
    earlyDebug('Configuring objectEvents');
    
    // Import ObjectEventDispatcher module and access objectEvents
    const { objectEvents } = await import('@refinio/one.models/lib/misc/ObjectEventDispatcher');
    
    // Configure priority override function - exactly as one.leute does
    // Note: This just configures priorities but doesn't initialize!
    objectEvents.determinePriorityOverride = (result) => {
      if (result.obj && result.obj.$type$ === 'Person') {
        return 11;
      }
      if (result.obj && result.obj.$type$ === 'Profile') {
        return 10;
      }
      // Add priority for channel-related objects to ensure they process first
      if (result.obj && result.obj.$type$ === 'ChannelInfo') {
        return 8;
      }
      return 0;
    };
    
    // Mark as configured (but not initialized!)
    objectEventsInitialized = true;
    earlyDebug('objectEvents priorities configured successfully');
    
    // Note: We don't initialize objectEvents here anymore.
    // It will be initialized after login in AppModel.init()
    // This matches one.leute's approach
  } catch (error) {
    console.error('[Initialization] Error configuring objectEvents:', error);
      throw error;
  }
}

/**
 * Platform initialization
 * 
 * Sets up all platform-specific functionality and ensures the app
 * can run across different environments.
 */
export async function initializePlatform(): Promise<void> {
  if (platformInitialized) {
    return;
  }

  try {
    console.log('[Initialization] Starting platform initialization');
    
    // CRITICAL: Initialize crypto helpers FIRST (fixes "no PRNG" error)
    console.log('[Initialization] Initializing crypto helpers...');
    try {
      await initCryptoHelpers();
      console.log('[Initialization] Crypto helpers initialized successfully');
    } catch (error) {
      console.error('[Initialization] Failed to initialize crypto helpers:', error);
      throw error; // This is critical - pairing will fail without PRNG
    }
    
    // CRITICAL: Initialize platform-specific features SECOND
    console.log('[Initialization] Initializing platform-specific features (WebSocket, QUIC, etc.)');
    try {
      const { initPlatform } = await import('../platform/init');
      await initPlatform();
      console.log('[Initialization] Platform-specific features initialized successfully');
    } catch (error) {
      console.error('[Initialization] Failed to initialize platform features:', error);
      // Continue with initialization - this is not critical for basic functionality
    }
    
    // Disable debug logging from one.core
    try {
      const coreLogger = await import('@refinio/one.core/lib/logger.js');
      coreLogger.stopLogger();
      console.log('[Initialization] one.core logger disabled');
    } catch (error) {
      console.warn('[Initialization] Could not disable one.core logger:', error);
    }
    
    // NOTE: Network initialization moved to post-login flow
    // No QUIC transport initialization here
    
    // Configure objectEvents priorities (but don't initialize yet)
    console.log('[Initialization] Configuring objectEvents');
    await initializeObjectEvents();
    console.log('[Initialization] objectEvents configured successfully');
    
    platformInitialized = true;
    console.log('[Initialization] Platform initialization complete');
  } catch (error) {
    console.error('[Initialization] Failed to initialize platform:', error);
    platformInitialized = false; // Ensure state reflects failure
    throw createError('INIT-PLATFORM-FAIL', { 
      message: 'Failed to initialize platform',
      cause: error 
    });
  }
}

/**
 * Get the LeuteModel instance
 */
export function getLeuteModel(): any {
  const model = getModel();
  if (!model) {
    console.warn('[Initialization] Cannot get LeuteModel - model not initialized');
    return undefined;
  }
  return model.leuteModel;
}

/**
 * Get the ChannelManager instance
 * 
 * IMPORTANT: This will only return an existing ChannelManager instance if one has been created.
 * It will NOT try to create one if it doesn't exist. This prevents "myMainIdentity" errors.
 * 
 * ChannelManager MUST be created after LeuteModel is fully initialized.
 */
export function getChannelManager(): any {
  console.log('[Initialization] Getting ChannelManager (if exists)');
  // Use the getter function to retrieve the existing singleton
  const instance = getSingletonManager(); 
  
  if (!instance) {
    console.warn('[Initialization] No ChannelManager instance exists yet. It must be created after LeuteModel is fully initialized.');
    return undefined;
  }
  
  // Use the specific function to get the manager's ID if needed, or instance ID
  const managerId = getChannelManagerInstanceId ? getChannelManagerInstanceId() : getInstanceIdHash(); 
  console.log(`[Initialization] Retrieved ChannelManager instance with ID: ${managerId}`);
  return instance;
}

/**
 * Gets the TopicModel singleton instance
 */
export function getTopicModel(): any {
  const model = getModel();
  if (!model) {
    console.warn('[Initialization] Cannot get TopicModel - model not initialized');
    return undefined;
  }
  return model.topicModel;
}

/**
 * Gets the QuestionnaireModel singleton instance
 */
export function getQuestionnaireModel(): any {
  const model = getModel();
  if (!model) {
    console.warn('[Initialization] Cannot get QuestionnaireModel - model not initialized');
    return undefined;
  }
  return model.questionnaireModel;
}

/**
 * Initialize recipes
 */
export function registerRecipes() {
  // Recipes are already registered by MultiUser constructor
  console.log('[Initialization] Recipes already registered by MultiUser constructor');
}

/**
 * Tests the channel events system after initialization
 * This can help diagnose if events are being properly generated and propagated
 */
export async function testChannelEvents(): Promise<boolean> {
  const model = getModel();
  if (!model) {
    console.error('[Test] Cannot test channel events - model not initialized');
    return false;
  }
  
  if (!isLoggedIn) {
    console.error('[Test] Cannot test channel events - not logged in');
    return false;
  }
  
  try {
    console.log('[Test] Testing channel events');
    
    // Create a test channel with a unique ID
    const testChannelId = `event-test-${Date.now()}`;
    
    // Setup a promise to wait for the channel event
    let eventReceived = false;
    const eventPromise = new Promise<boolean>((resolve) => {
      // Set a timeout to resolve with false after 5 seconds
      const timeout = setTimeout(() => {
        console.error('[Test] Channel event test timed out after 5 seconds');
        resolve(false);
      }, 5000);
      
      // Listen for channel updates through the channelManager
      // Since we don't have complete type information, use a type assertion
      // OEvent.listen() returns a disconnect function that we need to call later
      const disconnectFn: any = model.channelManager.onUpdated.listen(
        (channelInfoIdHash: string, channelId: string) => {
          if (channelId === testChannelId) {
            console.log(`[Test] ✅ Channel event received for test channel: ${channelId}`);
            eventReceived = true;
            clearTimeout(timeout);
            // Call the disconnect function to remove the listener
            if (typeof disconnectFn === 'function') {
              disconnectFn();
            }
            resolve(true);
          }
        }
      );
    });
    
    // Create the channel
    console.log(`[Test] Creating test channel: ${testChannelId}`);
    await model.channelManager.createChannel(testChannelId);
    
    // Post some test data to the channel
    console.log('[Test] Posting test data to channel');
    await model.channelManager.postToChannel(testChannelId, {
      $type$: 'TestMessage',
      content: 'Test message',
      timestamp: Date.now()
    });
    
    // Wait for the event or timeout
    const result = await eventPromise;
    
    if (result) {
      console.log('[Test] Channel event test completed successfully');
    } else {
      console.error('[Test] Channel event test failed - no event received');
    }
    
    return result;
  } catch (error) {
    console.error('[Test] Error during channel event test:', error);
    return false;
  }
}

/**
 * Creates a test journal entry to verify journal functionality
 * Only meant to be used after successful login and initialization
 */
export async function createTestJournalEntry(): Promise<boolean> {
  const model = getModel();
  if (!model) {
        console.error('[Test] Cannot create test journal entry - model not initialized');
    return false;
  }
  
    if (!isLoggedIn) {
        console.error('[Test] Cannot create test journal entry - not logged in');
    return false;
  }
  
  try {
        console.log('[Test] Creating test journal entry');
        
        // Only proceed if we have a valid journal model
        if (!model.journalModel) {
            console.error('[Test] JournalModel not available');
            return false;
        }
        
        // Create a test entry using the appropriate method
        // Since we don't have direct access to the JournalModel implementation,
        // we'll use type assertion to access methods we know should exist
        const journalModel = model.journalModel as any;
        if (typeof journalModel.addEntry === 'function') {
            const entry = await journalModel.addEntry({
                title: `Test Journal Entry ${Date.now()}`,
                content: 'This is a test entry created to verify journal functionality',
                date: new Date()
            });
            
            if (entry) {
                console.log('[Test] Successfully created test journal entry');
                return true;
            }
        } else {
            console.error('[Test] JournalModel does not have expected addEntry method');
        }
        
        return false;
    } catch (error) {
        console.error('[Test] Error creating test journal entry:', error);
        return false;
    }
}

/**
 * Check for stored credentials and attempt automatic login
 * This should be called during app initialization to restore user sessions
 */
export async function attemptCredentialRestore(auth: MultiUser): Promise<boolean> {
  try {
    console.log('[Initialization] Checking for stored credentials...');
    
    // Use simple, valid keys for SecureStore
    const emailKey = 'lama_email';
    const secretKey = 'lama_secret';
    
    console.log(`[Initialization] Using keys: ${emailKey}, ${secretKey}`);
    
    const storedEmail = await SecureStore.getItemAsync(emailKey);
    const storedSecret = await SecureStore.getItemAsync(secretKey);
    
    if (!storedEmail || !storedSecret) {
      console.log('[Initialization] No stored credentials found');
      return false;
    }
    
    console.log('[Initialization] Found stored credentials, attempting automatic login...');
    
    try {
      await loginOrRegisterWithKeys(auth, storedEmail, storedSecret, APP_CONFIG.name);
      console.log('[Initialization] Automatic login successful');
      
      // CRITICAL FIX: Also unlock keychain during automatic login
      console.log('[Initialization] 🔓 Unlocking keychain during automatic login...');
      try {
        const { unlockOrCreateKeyChain } = await import('@refinio/one.core/lib/keychain/keychain.js');
        await unlockOrCreateKeyChain(storedSecret);
        console.log('[Initialization] ✅ Keychain unlocked successfully during automatic login');
      } catch (keychainError) {
        console.error('[Initialization] ❌ Failed to unlock keychain during automatic login:', keychainError);
        console.error('[Initialization] This will prevent pairing from working correctly');
      }
      
      return true;
    } catch (error) {
      console.error('[Initialization] Automatic login failed:', error);
      
      // Clear invalid credentials
      await clearStoredCredentials();
      return false;
    }
  } catch (error) {
    console.error('[Initialization] Error during credential restoration:', error);
    return false;
  }
}

/**
 * Store user credentials securely after successful authentication
 */
export async function storeCredentials(email: string, secret: string): Promise<void> {
  try {
    // Use simple, valid keys for SecureStore
    const emailKey = 'lama_email';
    const secretKey = 'lama_secret';
    
    await SecureStore.setItemAsync(emailKey, email);
    await SecureStore.setItemAsync(secretKey, secret);
    console.log('[Initialization] Credentials stored successfully');
  } catch (error) {
    console.error('[Initialization] Failed to store credentials:', error);
    throw error;
  }
}

/**
 * Clear stored credentials (used on logout or when credentials are invalid)
 */
export async function clearStoredCredentials(): Promise<void> {
  try {
    // Use simple, valid keys for SecureStore
    const emailKey = 'lama_email';
    const secretKey = 'lama_secret';
    
    await SecureStore.deleteItemAsync(emailKey);
    await SecureStore.deleteItemAsync(secretKey);
    console.log('[Initialization] Stored credentials cleared');
  } catch (error) {
    console.error('[Initialization] Error clearing stored credentials:', error);
  }
}

/**
 * Check if user has stored credentials (without attempting login)
 */
export async function hasStoredCredentials(): Promise<boolean> {
  try {
    // Use simple, valid keys for SecureStore
    const emailKey = 'lama_email';
    const secretKey = 'lama_secret';
    
    const storedEmail = await SecureStore.getItemAsync(emailKey);
    const storedSecret = await SecureStore.getItemAsync(secretKey);
    return !!(storedEmail && storedSecret);
  } catch (error) {
    console.error('[Initialization] Error checking stored credentials:', error);
    return false;
  }
}

/**
 * Verify secret keys are accessible after login and storage initialization
 */
async function verifySecretKeysAfterLogin(): Promise<void> {
  try {
    console.log('[Initialization] Verifying secret key accessibility after login...');
    
    const { hasDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
    const { getInstanceIdHash } = await import('@refinio/one.core/lib/instance.js');
    
    // Get the current instance's person ID
    const instanceId = getInstanceIdHash();
    if (instanceId) {
      // Check if default keys exist
      const hasKeys = await hasDefaultKeys(instanceId);
      console.log(`[Initialization] Has default keys after login: ${hasKeys}`);
      
      // Try to create crypto API to verify secret keys are accessible
      try {
        const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
        const cryptoApi = await createCryptoApiFromDefaultKeys(instanceId);
        const hasWorkingCrypto = !!(cryptoApi && typeof cryptoApi.encrypt === 'function' && typeof cryptoApi.decrypt === 'function');
        console.log(`[Initialization] Secret keys accessible via crypto API: ${hasWorkingCrypto}`);
        
        if (!hasKeys || !hasWorkingCrypto) {
          console.error('[Initialization] ❌ CRITICAL: Secret keys not accessible after login!');
          console.error('[Initialization] This will prevent pairing from working correctly');
          console.error(`[Initialization] Has keys: ${hasKeys}, Working crypto: ${hasWorkingCrypto}`);
        } else {
          console.log('[Initialization] ✅ Secret keys verified and accessible');
        }
      } catch (cryptoError: unknown) {
        const errorMessage = cryptoError instanceof Error ? cryptoError.message : String(cryptoError);
        console.error(`[Initialization] ❌ Failed to create crypto API: ${errorMessage}`);
        console.error('[Initialization] This indicates secret keys are not properly stored or accessible');
      }
    } else {
      console.warn('[Initialization] No instance ID available for key verification');
    }
  } catch (keyVerificationError: unknown) {
    const errorMessage = keyVerificationError instanceof Error ? keyVerificationError.message : String(keyVerificationError);
    console.error(`[Initialization] Key verification failed: ${errorMessage}`);
  }
}

/**
 * Logout the current user and clear all stored data
 */
export async function logout(): Promise<void> {
  try {
    console.log('[Initialization] Starting logout process...');
    
    const auth = getAuthenticator();
    if (!auth) {
      console.warn('[Initialization] No authenticator available for logout');
      return;
    }
    
    // Clear stored credentials first
    await clearStoredCredentials();
    
    // Trigger logout through the authenticator
    // This will trigger the onLogout handler which clears the model and storage
    await auth.logout();
    
    console.log('[Initialization] Logout completed successfully');
  } catch (error) {
    console.error('[Initialization] Error during logout:', error);
    throw error;
  }
}

export default {
  createInstance,
  getModel,
  getAuthenticator,
  clearModel,
  initModel
}; 
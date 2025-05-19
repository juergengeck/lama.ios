// Enable channel-related debug output, but disable other debug output
process.env.ONE_CORE_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'true';  // Enable one.models debugging
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'false';
process.env.ONE_CORE_NETWORK_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
process.env.DEBUG = 'one:models:channel*,one:*:channel*,*channel*'; // Enable channel debug namespaces only
process.env.NODE_DEBUG = '';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'true';  // Enable channel debugging
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'true';  // Enable verbose channel logging
process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';  // Set debug level to show all channel logs
process.env.CHANNEL_MANAGER_DEBUG = 'true';  // Enable channel manager debugging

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

  console.log('[Initialization] Creating minimal authenticator instance');
  
  try {
    // Ensure platform is initialized first
    if (!platformInitialized) {
      console.log('[Initialization] Platform not initialized, initializing now...');
      await initializePlatform();
    }
    
    // Create auth instance with minimal setup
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
    
    console.log('[Initialization] Authenticator instance created');
    return authInstance;
  } catch (error) {
    console.error('[Initialization] Error creating authenticator instance:', error);
    throw error;
  }
}

// Track if handlers have been attached to prevent multiple attachments
let handlersAttached = false;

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
        return; // Stop execution here
      }
      
      // B. Initialize model after storage is ready
      try {
        console.log('[Initialization] Initializing model after successful login and storage setup');
        await initModel(auth);
        console.log('[Initialization] Model initialized successfully after login');
      } catch (error: any) { // Use any or unknown
        console.error('[Initialization] Failed to initialize model after login:', error);
        isLoggedIn = false;
        // Consider closing storage if model init fails?
        // await closeStorage(); 
      }
    });
    
    console.log('[Initialization] Attaching onLogout handler');
    auth.onLogout(async () => {
      console.log('[Initialization] Logout handler triggered');
      const wasLoggedIn = isLoggedIn; // Store previous state
      isLoggedIn = false; // Update state immediately
      
      // A. Shutdown the model first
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
      
      // B. Close storage only if the user was actually logged in before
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
 * Initialize the model after successful login
 */
export async function initModel(auth?: MultiUser): Promise<AppModel> {
  console.log('[initModel] Starting model initialization...');
  if (!auth) {
    throw new Error('[initModel] Authenticator instance is required');
  }
  
  // Check if already initialized - return existing model if available
  const existingModel = ModelService.getModel();
  if (existingModel) {
     console.log('[initModel] Model already initialized. Returning existing instance.');
     return existingModel;
  }

  try {
    console.log('[initModel] Ensuring platform is loaded...');
    await ensurePlatformLoaded(); 
    console.log('[initModel] Platform loaded.');
    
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

export default {
  createInstance,
  getModel,
  getAuthenticator,
  clearModel,
  initModel
}; 
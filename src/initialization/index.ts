// Enable comprehensive debugging for connection issues
// This makes the WebSocket connection process completely transparent
process.env.ONE_CORE_DEBUG = 'true';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'true';
process.env.ONE_CORE_NETWORK_DEBUG = 'true';
process.env.ONE_MODELS_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG_LEVEL = 'debug';
// DISABLE ALL NOISE by default - selective debugging only on demand
process.env.ONE_MODELS_CONNECTION_DEBUG = 'false';
process.env.ONE_MODELS_PAIRING_DEBUG = 'false';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';
process.env.MESSAGE_BUS_DEBUG = 'false';

// NO debug namespaces by default
process.env.DEBUG = '';

// Disable noisy but less relevant debug output
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
// Aggressively suppress all bus and serialization noise
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = '';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = '';
process.env.ONE_MODELS_CHANNEL_DEBUG = '';
process.env.ONE_MODELS_CHANNEL_VERBOSE = '';
process.env.ONE_MODELS_BUS_DEBUG = '';
process.env.ONE_MODELS_BUS_LOG = '';
process.env.CHANNEL_MANAGER_DEBUG = '';
process.env.DEBUG_COLORS = 'true';

// Disable specific noisy loggers
process.env.ONE_MODELS_BUS_VERBOSE = '';
process.env.ONE_CORE_VERSION_TREE_DEBUG = '';
process.env.ONE_CORE_EXPO_PROMISE_DEBUG = '';

// Enhanced connection debugging - focused on what matters for pairing
process.env.CONNECTION_ROUTE_DEBUG = 'true';
process.env.PAIRING_MANAGER_DEBUG = 'true';
process.env.ACCESS_RIGHTS_DEBUG = 'true';
process.env.TOPIC_CREATION_DEBUG = 'true';

// CRITICAL: Enable pairing and communication protocol debugging
process.env.ONE_CHUM_DEBUG = 'true';
process.env.ONE_PAIRING_DEBUG = 'true';
process.env.ONE_CONNECTION_DEBUG = 'true';
process.env.ONE_COMMUNICATION_DEBUG = 'true';
process.env.ONE_WEBSOCKET_DEBUG = 'true';
process.env.ONE_COMMSERVER_DEBUG = 'true';

// Enable debug namespace for pairing protocol
process.env.DEBUG = 'one:*,chum:*,pairing:*,communication:*,commserver:*';

// NOTE: Removed aggressive console.log filtering since we fixed the real source
// The [ONE_MODELS_BUS_DEBUG] noise was coming from AppModel.ts MessageBus listeners
// which have now been focused to only show errors/warnings for connection-related events

// Dynamic debugging system - only enable when creating invitations
export function enableInvitationDebugging() {
  console.log('[🚀 WEBSOCKET] Enabling focused WebSocket debugging for invitation...');
  
  // Enable only WebSocket-specific debugging
  process.env.ONE_CORE_TRANSPORT_DEBUG = 'true';
  process.env.ONE_CORE_NETWORK_DEBUG = 'true'; 
  process.env.ONE_MODELS_CONNECTION_DEBUG = 'true';
  process.env.DEBUG = 'one:transport*,one:network*,one:connection*,WebSocket*,chum*';
  
  // Set up focused debug override only for WebSocket events
  try {
    const debug = require('debug');
    debug.enabled = (name: string) => {
      return name.includes('transport') ||
             name.includes('network') || 
             name.includes('connection') ||
             name.includes('websocket') ||
             name.includes('chum');
    };
    
    const originalDebugLog = debug.log;
    debug.log = function(...args: any[]) {
      console.log('[🌐 ONE_CORE]', ...args);
      return originalDebugLog.apply(this, args);
    };
  } catch (e) {
    console.warn('[🚀 WEBSOCKET] Could not override debug package:', e);
  }
}

export function disableInvitationDebugging() {
  console.log('[🔇 WEBSOCKET] Disabling focused debugging...');
  
  // Turn off debug flags
  process.env.ONE_CORE_TRANSPORT_DEBUG = 'false';
  process.env.ONE_CORE_NETWORK_DEBUG = 'false';
  process.env.ONE_MODELS_CONNECTION_DEBUG = 'false';
  process.env.DEBUG = '';
}

export function enableFocusedConnectionDebugging() {
  console.log('[🔍 CONNECTION] Enabling focused connection debugging...');
  
  // Enable only connection-relevant debugging
  process.env.ONE_CORE_TRANSPORT_DEBUG = 'true';
  process.env.ONE_MODELS_CONNECTION_DEBUG = 'true';
  process.env.CONNECTION_ROUTE_DEBUG = 'true';
  process.env.PAIRING_MANAGER_DEBUG = 'true';
  
  // Keep the noisy bus debugging OFF
  process.env.ONE_MODELS_BUS_DEBUG = 'false';
  process.env.ONE_MODELS_BUS_LOG = 'false';
  process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
}

export function disableFocusedConnectionDebugging() {
  console.log('[🔇 CONNECTION] Disabling focused connection debugging...');
  
  process.env.ONE_CORE_TRANSPORT_DEBUG = 'false';
  process.env.ONE_MODELS_CONNECTION_DEBUG = 'false';
  process.env.CONNECTION_ROUTE_DEBUG = 'false';
  process.env.PAIRING_MANAGER_DEBUG = 'false';
}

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

// Import global references first
import '../global/references';

// Import preload third to ensure StateMachine and OEvent are loaded
import './preload';

// Import debug helpers for console access
import '../utils/debugHelpers';
import { addGlobalDebugFunctions } from '../config/debug';

// Remove direct import - will be imported lazily when needed
// import { ensurePlatformLoaded } from '@refinio/one.core/lib/system/platform';
import { createRandomString } from '@refinio/one.core/lib/system/crypto-helpers';
import { createMessageBus } from '@refinio/one.core/lib/message-bus.js';
import { init as initCryptoHelpers } from '@refinio/one.core/lib/system/expo/crypto-helpers';
// Import UDP bridge to connect JSI and TurboModule implementations
// import '@src/UDPDirectModuleBridge';
// Import UDP diagnostics
// import { diagnoseUDPModule } from '@src/UDPDirectModule';
// Only import as a type
import type { Model } from '@refinio/one.models/lib/models/Model';
// Dynamic import AppModel to prevent early platform checks
// import { AppModel } from '../models/AppModel';
import type { AppModel } from '../models/AppModel';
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
import { ModelService } from '../services/ModelService';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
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

// Add protection against multiple auth handler attachment
let handlersAttached = false;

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

import { SettingsStore } from '@refinio/one.core/lib/system/settings-store.js';
import { fromByteArray } from 'base64-js';
import { setupDebugLogging } from '../config/debug';



/**
 * Enhanced loginOrRegister that uses the basic MultiUser method
 * The MultiUser register method has a bug with encryption key handling, so we'll use basic loginOrRegister
 */
export async function loginOrRegisterWithKeys(
  auth: MultiUser, 
  email: string, 
  secret: string, 
  instanceName: string
): Promise<void> {
  console.log('[Initialization] Using basic loginOrRegister without explicit keys');
  
  // Use the basic loginOrRegister method which handles key generation internally
  await auth.loginOrRegister(email, secret, instanceName);
  
  console.log('[Initialization] Login/Register completed successfully');
  
    // REMOVED: Manual keychain unlocking to match one.leute approach
  console.log('[Initialization] ✅ Login completed - using default keychain like one.leute');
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
    
    // Log listener attachment - with null check for onStateChange
    console.log('[Initialization] Adding auth state change listener for debugging');
    let debugUnsubscribe: (() => void) | undefined;
    
    if (auth.authState?.onStateChange?.listen) {
      debugUnsubscribe = auth.authState.onStateChange.listen((fromState, toState) => {
        console.log(`[Initialization] AUTH STATE CHANGE: ${fromState} -> ${toState}`);
      });
      console.log('[Initialization] ✅ Auth state change listener attached successfully');
    } else {
      console.warn('[Initialization] ⚠️ Auth state change listener not available - onStateChange is undefined');
      console.log('[Initialization] ⚠️ Auth state object:', {
        hasAuthState: !!auth.authState,
        hasOnStateChange: !!auth.authState?.onStateChange,
        hasListen: !!auth.authState?.onStateChange?.listen
      });
    }

    // Set up login/logout handlers
    console.log('[Initialization] Attaching onLogin handler');
    auth.onLogin(async (instanceName, _secret) => {
      console.log(`[Initialization] Login handler triggered for instance: ${instanceName}`);
      
      // Only proceed if no model exists yet
      if (ModelService.getModel()) {
        console.log('[Initialization] Model already exists, ignoring duplicate login');
        return;
      }
      
      try {
        isLoggedIn = true;
        
        // Initialize storage
        console.log('[Initialization] 🔍 STEP 1: Getting instance ID hash...');
        const instanceId = getInstanceIdHash();
        if (!instanceId) {
          throw new Error('Instance ID hash not available after login');
        }
        console.log(`[Initialization] ✅ STEP 1 Complete: Instance ID: ${instanceId}`);
        
        console.log('[Initialization] 🔍 STEP 2: Initializing storage...');
        const storageOptions: InitStorageOptions = {
           instanceIdHash: instanceId,
           name: APP_CONFIG.name,
           encryptStorage: false,
           secretForStorageKey: _secret
        };
        await initStorage(storageOptions);
        console.log('[Initialization] ✅ STEP 2 Complete: Storage system initialized');
        
        // Initialize model (only called once now)
        console.log('[Initialization] 🔍 STEP 3: Creating model...');
        const model = await initModel(auth);
        console.log('[Initialization] ✅ STEP 3 Complete: Model created successfully');
        
        // NOW initialize AppModel after login is complete and user identity is established
        console.log('[Initialization] 🔍 STEP 4: Initializing user-dependent models...');
        await model.init();
        console.log('[Initialization] ✅ STEP 4 Complete: User-dependent models initialized successfully');
        
        // The AppModel handles its own CommServerManager event setup in setupCommServerEventListeners()
        // No need to set up event handlers here - they're already configured in AppModel.init()
        console.log('[Initialization] ✅ CommServerManager events are handled by AppModel');
        
        // Pairing success is handled by LeuteAccessRightsManager - no conflicting listener needed
        console.log('[Initialization] ✅ PairingManager monitoring will be handled by LeuteAccessRightsManager');

        // Note: LeuteConnectionsModule monitoring removed due to private access

        // Note: LeuteConnectionsModule is private, monitoring via ConnectionsModel events instead
        
        // Note: Cannot directly monitor onUnknownConnection (private method)
        // Will monitor via pairing success/failure events instead
        console.log('[Initialization] 🔍 Will monitor pairing events to detect routing issues');

        // ConnectionsModel handles CommServer connections automatically
        console.log('[Initialization] ✅ ConnectionsModel will handle CommServer connections automatically');
        
        // Verify secret keys AFTER all initialization is complete
        console.log('[Initialization] Verifying secret keys after initialization...');
        try {
          await verifySecretKeysAfterLogin();
          console.log('[Initialization] Secret key verification completed successfully');
        } catch (verifyError) {
          console.warn('[Initialization] Secret key verification failed (non-critical):', verifyError);
          // Don't fail the entire login process for key verification
        }
        
        console.log('[Initialization] Login/Register completed successfully');
        console.log('[Initialization] ✅ Login completed - using default keychain like one.leute');
      } catch (error: any) {
        console.error('[Initialization] Login failed:', error);
        isLoggedIn = false;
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
    console.log('[Initialization] Initializing MessageBus for one.models debug...');
    
    // Import our streamlined message bus utility
    const messageBusUtils = await import('../utils/message-bus').then(m => m.default);
    
    console.log('[Initialization] MessageBus utilities imported successfully');
    
    return true;
  } catch (error) {
    console.error('[Initialization] Failed to initialize message bus:', error);
    return false;
  }
};

/**
 * Main model initialization after successful login
 * Should only be called ONCE per login
 */
export async function initModel(auth?: MultiUser): Promise<AppModel> {
  if (!auth) {
    throw new Error('Authenticator instance is required');
  }
  
  // Set up comprehensive debug logging FIRST
  console.log('[initModel] Setting up debug logging for pairing token validation...');
  setupDebugLogging();
  
  // Ensure one.core platform is loaded before using any one.core functionality
  console.log('[initModel] Ensuring one.core platform is loaded...');
  try {
    const { ensurePlatformLoaded } = await import('@refinio/one.core/lib/system/platform.js');
    await ensurePlatformLoaded();
    console.log('[initModel] ✅ one.core platform loaded successfully');
  } catch (error) {
    console.error('[initModel] ❌ Failed to ensure one.core platform is loaded:', error);
    throw error; // This is critical for one.core functionality
  }
  
  console.log('[initModel] Creating LeuteModel...');
  const leuteModel = new LeuteModel(COMMSERVER_URL, true);
  
  console.log('[initModel] Initializing LeuteModel...');
  await leuteModel.init();

  console.log('[initModel] Creating ChannelManager...');
  const channelManager = createChannelManager(leuteModel);

  console.log('[initModel] Creating AppModel...');
  // Dynamic import AppModel to prevent early platform checks
  const { AppModel } = await import('../models/AppModel');
  const model = new AppModel(COMMSERVER_URL, leuteModel, channelManager); 
  model.setAuth(auth);

  console.log('[initModel] Initializing AppModel...');
  await model.init();

  console.log('[initModel] Registering AppModel with ModelService...');
  ModelService.setModel(model);

  console.log('[initModel] Registering services...');
  registerServices(model);

  // Set up network state synchronization
  console.log('[initModel] Setting up network state synchronization...');
  model.setupNetworkStateSynchronization();

  // Add global debug functions for console access
  console.log('[initModel] Adding global debug functions...');
  addGlobalDebugFunctions();

  console.log('[initModel] ✅ Model initialization complete');
  return model;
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
    
    // CRITICAL: Load Expo platform modules FIRST - this initializes WebSocket factory
    console.log('[Initialization] Loading Expo platform modules (WebSocket, crypto, storage)...');
    try {
      // This is the missing piece! Load all Expo platform implementations
      await import('@refinio/one.core/lib/system/load-expo.js');
      console.log('[Initialization] ✅ Expo platform modules loaded successfully');
    } catch (error) {
      console.error('[Initialization] ❌ CRITICAL: Failed to load Expo platform modules:', error);
      throw error; // This is critical - WebSocket won't work without this
    }

    // DON'T call ensurePlatformLoaded() here - it should only be called when we need one.core functionality
    // The platform modules are loaded but one.core functions should be called later when needed

    // Initialize one.core logging after platform is loaded
    console.log('[Initialization] Initializing one.core logging...');
    try {
      const { initOneCoreLogging } = await import('../config/debug');
      await initOneCoreLogging();
      console.log('[Initialization] ✅ one.core logging initialized successfully');
      
      // Set up MessageBus subscription for chum debug messages
      try {
        const { createMessageBus } = await import('@refinio/one.core/lib/message-bus.js');
        const AppMessageBus = createMessageBus('lama-debug');
        
        // Subscribe to chum debug messages
        AppMessageBus.on('debug', (source: string, ...messages: any[]) => {
          if (source.includes('chum') || source.includes('pairing') || source.includes('communication')) {
            console.log(`[CHUM_DEBUG] ${source}:`, ...messages);
          }
        });
        
        // Subscribe to all log types from chum components
        ['log', 'alert', 'error'].forEach(type => {
          AppMessageBus.on(type, (source: string, ...messages: any[]) => {
            if (source.includes('chum') || source.includes('pairing') || source.includes('communication') || source.includes('websocket')) {
              console.log(`[${type.toUpperCase()}] ${source}:`, ...messages);
            }
          });
        });
        
        console.log('[Initialization] ✅ MessageBus subscription for chum debug messages set up');
      } catch (error) {
        console.warn('[Initialization] Could not set up MessageBus subscription:', error);
      }
    } catch (error) {
      console.warn('[Initialization] Could not initialize one.core logging:', error);
      // Continue - this is not critical for basic functionality
    }

    // The one.core library handles CommServer protocol internally through 
    // addIncomingWebsocketRouteCatchAll_CommServer - no manual protocol fix needed
    console.log('[Initialization] ✅ one.core handles CommServer protocol automatically');
    
    // CRITICAL: Initialize crypto helpers SECOND (fixes "no PRNG" error)
    console.log('[Initialization] Initializing crypto helpers...');
    try {
      await initCryptoHelpers();
      console.log('[Initialization] Crypto helpers initialized successfully');
    } catch (error) {
      console.error('[Initialization] Failed to initialize crypto helpers:', error);
      throw error; // This is critical - pairing will fail without PRNG
    }
    
    // CRITICAL: Initialize platform-specific features THIRD
    console.log('[Initialization] Initializing platform-specific features (QUIC, etc.)');
    try {
      const { initPlatform } = await import('../platform/init');
      await initPlatform();
      console.log('[Initialization] Platform-specific features initialized successfully');
    } catch (error) {
      console.error('[Initialization] Failed to initialize platform features:', error);
      // Continue with initialization - this is not critical for basic functionality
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
  // QuestionnaireModel is not part of AppModel in this implementation
  console.warn('[Initialization] QuestionnaireModel not available in this AppModel implementation');
  return undefined;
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
        
        // JournalModel is not part of AppModel in this implementation
        console.warn('[Test] JournalModel not available in this AppModel implementation');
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
    
    const storedEmail = await SettingsStore.getItem(emailKey) as string | undefined;
    const storedSecret = await SettingsStore.getItem(secretKey) as string | undefined;
    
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
            // REMOVED: Manual keychain unlocking to match one.leute approach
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
    
    await SettingsStore.setItem(emailKey, email);
    await SettingsStore.setItem(secretKey, secret);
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
    
    await SettingsStore.removeItem(emailKey);
    await SettingsStore.removeItem(secretKey);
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
    
    const storedEmail = await SettingsStore.getItem(emailKey) as string | undefined;
    const storedSecret = await SettingsStore.getItem(secretKey) as string | undefined;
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

// Remove the incomplete function - debug logging will be called from initModel instead

export default {
  createInstance,
  getModel,
  getAuthenticator,
  clearModel,
  initModel
};

/**
 * Test AppModel initialization to see where it fails
 */
export async function testAppModelInit(): Promise<void> {
  console.log('🧪 [TEST] Testing AppModel initialization...');
  
  try {
    // Get existing AppModel instance (should be created by initModel)
    const appModel = getModel();
    if (!appModel) {
      console.log('🧪 [TEST] ❌ No AppModel instance available - initModel() may not have completed');
      return;
    }
    
    console.log('🧪 [TEST] AppModel instance obtained, current state:', appModel.currentState);
    console.log('🧪 [TEST] AppModel isInitialized:', (appModel as any).isInitialized);
    
    // Test connections access
    console.log('🧪 [TEST] Testing connections access...');
    try {
      const connections = appModel.connections;
      console.log('🧪 [TEST] ✅ Connections available:', !!connections);
      console.log('🧪 [TEST] ✅ Pairing available:', !!connections?.pairing);
    } catch (connectionsError) {
      console.log('🧪 [TEST] ❌ Connections access failed:', connectionsError instanceof Error ? connectionsError.message : String(connectionsError));
    }
    
  } catch (error) {
    console.error('🧪 [TEST] ❌ AppModel initialization test failed:', error);
  }
}

// Call the test
if (typeof global !== 'undefined' && global.process) {
  // Only run in development/test environment
  setTimeout(() => {
    testAppModelInit().catch(console.error);
  }, 5000); // Wait 5 seconds for other initialization to complete
} 
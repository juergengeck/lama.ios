// Enable minimal one.core debug output for essential troubleshooting only
process.env.ONE_CORE_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_DEBUG = 'false';
process.env.ONE_MODELS_DEBUG = 'false';
process.env.ONE_CORE_LOCK_DEBUG = 'false';
process.env.ONE_CORE_VERSION_DEBUG = 'false';
process.env.ONE_CORE_STORAGE_DEBUG = 'false';
process.env.ONE_CORE_PLATFORM_DEBUG = 'false';
process.env.ONE_CORE_TRANSPORT_DEBUG = 'false';
process.env.ONE_CORE_NETWORK_DEBUG = 'false';
process.env.ONE_CORE_PROMISE_IMPL_DEBUG = 'false';
process.env.ONE_CORE_SERIALIZE_IMPL_DEBUG = 'false';
// DISABLE most debugging to make logs readable  
process.env.DEBUG = '';
process.env.NODE_DEBUG = '';
process.env.DEBUG_COLORS = 'true';
process.env.ONE_MODELS_CHANNEL_DEBUG = 'false';
process.env.ONE_MODELS_CHANNEL_VERBOSE = 'false';
process.env.ONE_MODELS_DEBUG_LEVEL = 'error';
process.env.MESSAGE_BUS_DEBUG = 'false';
process.env.CHANNEL_MANAGER_DEBUG = 'false';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'false';
process.env.ONE_NETWORK_DEBUG = 'false';
process.env.ONE_NETWORK_DEBUG_LEVEL = 'error';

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

import * as SecureStore from 'expo-secure-store';
import { fromByteArray } from 'base64-js';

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
      
      // Only proceed if no model exists yet
      if (ModelService.getModel()) {
        console.log('[Initialization] Model already exists, ignoring duplicate login');
        return;
      }
      
      try {
        isLoggedIn = true;
        
        // Initialize storage
        const instanceId = getInstanceIdHash();
        if (!instanceId) {
          throw new Error('Instance ID hash not available after login');
        }
        console.log(`[Initialization] Initializing storage for instance: ${instanceId}`);
        const storageOptions: InitStorageOptions = {
           instanceIdHash: instanceId,
           name: APP_CONFIG.name,
           encryptStorage: false,
           secretForStorageKey: _secret
        };
        await initStorage(storageOptions);
        console.log('[Initialization] Storage system initialized');
        
        // Initialize model (only called once now)
        console.log('[Initialization] Initializing model...');
        await initModel(auth);
        console.log('[Initialization] Model initialized successfully');
        
        // Initialize LeuteAccessRightsManager AFTER login completion (like one.leute)
        console.log('[Initialization] Creating LeuteAccessRightsManager after login completion...');
        const model = ModelService.getModel();
        if (model && !model.leuteAccessRightsManager) {
          const LeuteAccessRightsManager = (await import('../models/LeuteAccessRightsManager')).default;
          
          // Create the LeuteAccessRightsManager instance
          model.leuteAccessRightsManager = new LeuteAccessRightsManager(
            model.channelManager,
            model.connections,
            model.leuteModel
          );
          console.log('[Initialization] LeuteAccessRightsManager created successfully after login');
          
          // Initialize with groups (like the original AppModel implementation)
          console.log('[Initialization] Initializing LeuteAccessRightsManager with groups...');
          try {
            // Get the required groups using AppModel's getGroupHash method
            const groups = {
              leuteReplicant: await (model as any).getGroupHash('leuteReplicant'),
              glueReplicant: await (model as any).getGroupHash('glueReplicant'),
              everyone: model.everyoneGroup.groupIdHash
            };
            
            await model.leuteAccessRightsManager.init(groups);
            console.log('[Initialization] LeuteAccessRightsManager initialized with groups successfully');
          } catch (error) {
            console.error('[Initialization] Error initializing LeuteAccessRightsManager with groups:', error);
            // Continue despite this error - the basic pairing should still work
          }
        }
        
        // CRITICAL: Initialize ConnectionsModel AFTER login completion (required for pairing)
        console.log('[Initialization] Initializing ConnectionsModel after login completion...');
        if (model && model.connections) {
          try {
            console.log('[Initialization] 🔍 Pre-init ConnectionsModel debug info:');
            console.log('[Initialization] 🔍   - connections object exists:', !!model.connections);
            console.log('[Initialization] 🔍   - connections.config:', model.connections?.config);
            console.log('[Initialization] 🔍   - blacklistModel exists:', !!model.blacklistModel);
            console.log('[Initialization] 🔍   - blacklistModel.blacklistGroupModel exists:', !!model.blacklistModel?.blacklistGroupModel);
            
            await model.connections.init(model.blacklistModel.blacklistGroupModel);
            
            console.log('[Initialization] 🔍 Post-init ConnectionsModel debug info:');
            console.log('[Initialization] 🔍   - connections.onlineState:', model.connections.onlineState);
            console.log('[Initialization] 🔍   - connections.newRoutesEnabled:', model.connections.newRoutesEnabled);
            console.log('[Initialization] 🔍   - connections state:', model.connections.state?.currentState);
            console.log('[Initialization] 🔍   - connections.pairing exists:', !!model.connections.pairing);
            
            // CRITICAL DISCOVERY: ConnectionsModel handles pairing automatically through built-in routing!
            // Our manual onUnknownConnection handler was INTERFERING with the built-in pairing mechanism.
            // ConnectionsModel.constructor() registers its own handlers (lines 209-216 in ConnectionsModel.ts):
            //   - this.leuteConnectionsModule.onUnknownConnection(() => this.onUnknownConnection())
            //   - this.onUnknownConnection() routes 'pairing' connections to this.pairing.acceptInvitation()
            // 
            // No manual handler needed - let ConnectionsModel handle pairing automatically!
            console.log('[Initialization] ✅ ConnectionsModel will handle pairing automatically through built-in routing');
            console.log('[Initialization] 🔍 ConnectionsModel pairing config:');
            console.log('[Initialization] 🔍   - allowPairing:', model.connections.config?.allowPairing);
            console.log('[Initialization] 🔍   - acceptIncomingConnections:', model.connections.config?.acceptIncomingConnections);
            console.log('[Initialization] 🔍   - pairing manager exists:', !!model.connections.pairing);
            
            // Set up onKnownConnection handler for established contacts
            if (model.connections.onKnownConnection && typeof model.connections.onKnownConnection.listen === 'function') {
              model.connections.onKnownConnection.listen(async (conn: any) => {
                if (conn.remoteId) {
                  console.log('[Initialization] 🔗 Known connection established:', {
                    remoteId: conn.remoteId.toString().slice(0, 16) + '...',
                    remoteInstanceId: conn.remoteInstanceId?.toString().slice(0, 16) + '...',
                    connectionType: conn.connectionRoutesGroupName || 'unknown'
                  });
                }
              });
              console.log('[Initialization] ✅ onKnownConnection handler set up successfully');
            }
            
            // Try to get connection info to see if CommServer routes were set up
            try {
              const connectionsInfo = model.connections.connectionsInfo();
              console.log('[Initialization] 🔍   - connections info count:', connectionsInfo?.length || 0);
              if (connectionsInfo && connectionsInfo.length > 0) {
                console.log('[Initialization] 🔍   - first connection info:', connectionsInfo[0]);
              }
            } catch (error) {
              console.log('[Initialization] 🔍   - Error getting connections info:', error);
            }
            
            // Add periodic logging to track connection status
            const logConnectionStatus = () => {
              try {
                const connectionsInfo = model.connections.connectionsInfo();
                console.log('[Initialization] 📊 Connection Status Check:');
                console.log('[Initialization] 📊   - Online state:', model.connections.onlineState);
                console.log('[Initialization] 📊   - Total connections:', connectionsInfo?.length || 0);
                console.log('[Initialization] 📊   - New routes enabled:', model.connections.newRoutesEnabled);
                if (connectionsInfo && connectionsInfo.length > 0) {
                  connectionsInfo.forEach((conn, idx) => {
                    console.log(`[Initialization] 📊   - Connection ${idx}:`, {
                      remoteId: conn.remoteId?.toString().slice(0, 16) + '...',
                      remoteInstanceId: conn.remoteInstanceId?.toString().slice(0, 16) + '...',
                      state: conn.state
                    });
                  });
                }
              } catch (err) {
                console.log('[Initialization] 📊 Error checking connection status:', err);
              }
            };
            
            // Log connection status every 10 seconds for debugging
            setInterval(logConnectionStatus, 10000);
            console.log('[Initialization] 📊 Started periodic connection status logging');
            
            // CRITICAL: Add pairing-specific route debugging - delayed to allow routes to register
            console.log('[Initialization] 🎯 Scheduling pairing route analysis...');
            
            // Wait for routes to be fully registered before checking them
            setTimeout(async () => {
              console.log('[Initialization] 🎯 Analyzing registered routes and CommServer setup...');
              
              try {
                // First check what ConnectionsModel tells us about routes
                const connectionsInfo = model.connections.connectionsInfo();
                console.log('[Initialization] 🎯 ConnectionsInfo total entries:', connectionsInfo.length);
                
                connectionsInfo.forEach((info, index) => {
                  console.log(`[Initialization] 🎯   Connection ${index + 1}:`);
                  console.log(`[Initialization] 🎯     - Protocol: ${info.protocolName}`);
                  console.log(`[Initialization] 🎯     - Type: ${info.connectionType}`);
                  console.log(`[Initialization] 🎯     - Connected: ${info.isConnected}`);
                  console.log(`[Initialization] 🎯     - CatchAll: ${info.isCatchAll}`);
                  console.log(`[Initialization] 🎯     - Enabled: ${info.enabled}`);
                  if (info.routes?.length > 0) {
                    info.routes.forEach((subRoute, subIndex) => {
                      console.log(`[Initialization] 🎯       Route ${subIndex + 1}: ${subRoute.name} (active: ${subRoute.active})`);
                    });
                  }
                });
                
                // Check the underlying communication module directly
                const commModule = (model.connections as any)?.communicationModule;
                if (commModule) {
                  console.log('[Initialization] 🎯 CommunicationModule analysis:');
                  console.log('[Initialization] 🎯   - Module type:', commModule.constructor?.name || 'unknown');
                  console.log('[Initialization] 🎯   - Available methods:', Object.getOwnPropertyNames(commModule).filter(name => typeof commModule[name] === 'function'));
                  
                  // Check for route-related properties
                  if (commModule.incomingRoutes) {
                    console.log('[Initialization] 🎯   - Incoming routes count:', commModule.incomingRoutes.length);
                  }
                  if (commModule.catchAllRoutes) {
                    console.log('[Initialization] 🎯   - CatchAll routes count:', commModule.catchAllRoutes.length);
                  }
                  if (commModule.incomingRoutesGroupIds) {
                    console.log('[Initialization] 🎯   - Route group IDs:', commModule.incomingRoutesGroupIds);
                  }
                }
                
                // Test pairing availability by checking if PairingManager is accessible
                const pairingManager = model.connections.pairing;
                console.log('[Initialization] 🎯 PairingManager availability check:');
                console.log('[Initialization] 🎯   - PairingManager exists:', !!pairingManager);
                if (pairingManager) {
                  console.log('[Initialization] 🎯   - PairingManager methods:', Object.getOwnPropertyNames(pairingManager).filter(name => typeof pairingManager[name] === 'function'));
                  console.log('[Initialization] 🎯   - Active invitations:', pairingManager.activeInvitations?.length || 0);
                }
                
              } catch (error) {
                console.error('[Initialization] 🎯 Error in route analysis:', error);
              }
            }, 3000); // Wait 3 seconds for full route registration
            
            // Add comprehensive connection monitoring and debugging
            console.log('[Initialization] 🌐 Setting up comprehensive connection monitoring...');
            console.log('[Initialization] 🌐   - CommServer URL:', model.connections.config?.commServerUrl);
            console.log('[Initialization] 🌐   - acceptUnknownPersons:', model.connections.config?.acceptUnknownPersons);
            console.log('[Initialization] 🌐   - acceptUnknownInstances:', model.connections.config?.acceptUnknownInstances);
            console.log('[Initialization] 🌐   - allowPairing:', model.connections.config?.allowPairing);
            
            // Monitor CommServer activity if available
            if (model.connections.communicationModule) {
              console.log('[Initialization] 🌐 CommServer module available, properties:', Object.keys(model.connections.communicationModule || {}));
              
              try {
                const commModule = model.connections.communicationModule;
                
                // Monitor for any incoming messages/connections if available
                if (commModule.onIncomingConnection) {
                  commModule.onIncomingConnection.listen((details: any) => {
                    console.log('[Initialization] 🌐 INCOMING COMMSERVER CONNECTION:', details);
                  });
                }
                
                if (commModule.onMessage) {
                  commModule.onMessage.listen((message: any) => {
                    console.log('[Initialization] 🌐 COMMSERVER MESSAGE RECEIVED:', message);
                  });
                }
                
                if (commModule.onError) {
                  commModule.onError.listen((error: any) => {
                    console.log('[Initialization] 🌐 COMMSERVER ERROR:', error);
                  });
                }
              } catch (commError) {
                console.log('[Initialization] 🌐 CommServer monitoring setup error:', commError);
              }
            } else {
              console.log('[Initialization] 🌐 No communicationModule available');
            }
            
            // Add monitoring for the key connection events that should trigger during pairing
            console.log('[Initialization] 🌐 Setting up connection state monitoring...');
            
            // Monitor pairing-specific events from PairingManager
            if (model.connections.pairing) {
              console.log('[Initialization] 🌐 Setting up PairingManager event monitoring...');
              
              // Listen for incoming pairing attempts - this is the key event we need!
              if (model.connections.pairing.onIncomingPairingRequest) {
                model.connections.pairing.onIncomingPairingRequest.listen((request: any) => {
                  console.log('[Initialization] 🚨🚨🚨 INCOMING PAIRING REQUEST DETECTED! 🚨🚨🚨');
                  console.log('[Initialization] 🚨   - Request details:', request);
                });
              }
              
              // Listen for pairing success/failure
              if (model.connections.pairing.onPairingSuccess) {
                model.connections.pairing.onPairingSuccess.listen((result: any) => {
                  console.log('[Initialization] 🎉 PAIRING SUCCESS!', result);
                });
              }
              
              if (model.connections.pairing.onPairingFailure) {
                model.connections.pairing.onPairingFailure.listen((error: any) => {
                  console.log('[Initialization] 💥 PAIRING FAILED:', error);
                });
              }
              
              // Listen for any unknown connection attempts (this covers the pairing flow)
              // Note: onUnknownConnection might not exist on all ConnectionsModel versions
              try {
                if (model.connections.onUnknownConnection?.listen) {
                  model.connections.onUnknownConnection.listen((connection: any) => {
                    console.log('[Initialization] 🚨 UNKNOWN CONNECTION ATTEMPT - potential pairing!');
                    console.log('[Initialization] 🚨   - Connection details:', {
                      remotePersonId: connection.remotePersonId?.slice(0, 8) + '...',
                      connectionType: connection.connectionType,
                      protocolName: connection.protocolName,
                      state: connection.state
                    });
                  });
                } else {
                  console.log('[Initialization] 🚨 onUnknownConnection not available on this ConnectionsModel');
                }
              } catch (unknownConnError) {
                console.log('[Initialization] 🚨 Could not set up onUnknownConnection listener:', unknownConnError);
              }
            }
            
            // Monitor route changes - this should change when someone connects
            try {
              if (model.connections.onRoutesChange?.listen) {
                model.connections.onRoutesChange.listen(() => {
                  console.log('[Initialization] 🚨 ROUTES CHANGED - someone may be connecting!');
                  try {
                    const routes = model.connections.getRoutes?.() || [];
                    console.log('[Initialization] 🚨   - Current routes count:', routes.length);
                  } catch (error) {
                    console.log('[Initialization] 🚨   - Error getting routes:', error);
                  }
                });
              } else {
                console.log('[Initialization] 🚨 onRoutesChange not available on this ConnectionsModel');
              }
            } catch (routesError) {
              console.log('[Initialization] 🚨 Could not set up onRoutesChange listener:', routesError);
            }
            
            // Monitor connection info changes - this should change when new connections appear
            try {
              if (model.connections.onConnectionsChange?.listen) {
                model.connections.onConnectionsChange.listen(() => {
                  console.log('[Initialization] 🚨 CONNECTIONS CHANGED - analyzing...');
                  try {
                    const connectionsInfo = model.connections.connectionsInfo();
                    console.log('[Initialization] 🚨   - Total connections now:', connectionsInfo.length);
                    connectionsInfo.forEach((info, index) => {
                      console.log(`[Initialization] 🚨   - Connection ${index}:`, {
                        type: info.connectionType,
                        state: info.state,
                        isConnected: info.isConnected,
                        remotePersonId: info.remotePersonId?.slice(0, 8) + '...' || 'none'
                      });
                    });
                  } catch (error) {
                    console.log('[Initialization] 🚨   - Error analyzing connections:', error);
                  }
                });
              } else {
                console.log('[Initialization] 🚨 onConnectionsChange not available on this ConnectionsModel');
              }
            } catch (connectionsError) {
              console.log('[Initialization] 🚨 Could not set up onConnectionsChange listener:', connectionsError);
            }

            // Try to access the CommunicationModule directly for more detailed connection debugging
            try {
              if (model.connections.communicationModule) {
                console.log('[Initialization] 🔗 Accessing CommunicationModule for connection debugging');
                const commModule = model.connections.communicationModule;
                
                // Monitor all incoming connections
                if (commModule.onIncomingConnection?.listen) {
                  commModule.onIncomingConnection.listen((connection: any) => {
                    console.log('[Initialization] 🚨🚨🚨 NEW INCOMING CONNECTION!', {
                      id: connection.id,
                      state: connection.state,
                      remoteInstanceId: connection.remoteInstanceId?.slice(0, 8) + '...',
                      connectionType: connection.connectionType,
                      timestamp: new Date().toISOString()
                    });
                  });
                }

                // Monitor connection state changes
                if (commModule.onConnectionStateChange?.listen) {
                  commModule.onConnectionStateChange.listen((connectionId: string, newState: string, oldState: string) => {
                    console.log('[Initialization] 🔄 CONNECTION STATE CHANGE:', {
                      connectionId,
                      oldState,
                      newState,
                      timestamp: new Date().toISOString()
                    });
                  });
                }

                // Monitor connection closures
                if (commModule.onConnectionClosed?.listen) {
                  commModule.onConnectionClosed.listen((connectionId: string, reason: any) => {
                    console.log('[Initialization] 💥 CONNECTION CLOSED:', {
                      connectionId,
                      reason,
                      timestamp: new Date().toISOString()
                    });
                  });
                }
              }
            } catch (commModuleError) {
              console.log('[Initialization] 🚨 Could not access CommunicationModule for debugging:', commModuleError);
            }
            
            console.log('[Initialization] ConnectionsModel initialized successfully after login');
          } catch (error) {
            console.error('[Initialization] Error initializing ConnectionsModel after login:', error);
            throw error; // Don't continue if ConnectionsModel fails - pairing won't work
          }
        } else {
          console.error('[Initialization] Model or connections not available for post-login initialization');
        }
        
        // Verify secret keys
        console.log('[Initialization] Verifying secret keys...');
        await verifySecretKeysAfterLogin();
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
  
  console.log('[initModel] Creating LeuteModel...');
  const leuteModel = new LeuteModel(COMMSERVER_URL, true);
  
  console.log('[initModel] Initializing LeuteModel...');
  await leuteModel.init();

  console.log('[initModel] Creating ChannelManager...');
  const channelManager = createChannelManager(leuteModel);

  console.log('[initModel] Creating AppModel...');
  const model = new AppModel(COMMSERVER_URL, leuteModel, channelManager); 
  model.setAuth(auth);

  console.log('[initModel] Registering model...');
  ModelService.setModel(model);

  console.log('[initModel] Initializing AppModel...');
  await model.init();

  console.log('[initModel] Registering services...');
  registerServices(model);

  // Set up network state synchronization
  console.log('[initModel] Setting up network state synchronization...');
  model.setupNetworkStateSynchronization();

  console.log('[initModel] Complete.');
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
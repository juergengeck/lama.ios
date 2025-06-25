/**
 * Debug Configuration
 * 
 * This file centralizes debug logging configuration for the application.
 * It enables debug output for core components including the message bus system.
 * 
 * See debug.md for full documentation of the debug system.
 */

// Import debug first
import Debug from 'debug';

// Configure debug namespaces - expanded for pairing protocol
const DEBUG_NAMESPACES: string[] = [
  'one:*',
  'chum:*',
  'pairing:*',
  'communication:*',
  'commserver:*',
  'CommunicationServerListener*',
  'CommunicationServerConnection_Client*', 
  'IncomingConnectionManager*',
  'ConnectionRouteManager*',
  'LeuteConnectionsModule*'
];

// Enable debug for configured namespaces
process.env.DEBUG = DEBUG_NAMESPACES.join(',');

// Enable debug for all configured namespaces
Debug.enabled = () => true;  // Force enable all debug
Debug.enable(DEBUG_NAMESPACES.join(','));

// Enable one.models message bus debugging
process.env.ONE_MODELS_MESSAGE_BUS_DEBUG = 'true';
process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'true';

// Enhanced pairing-specific debug environment variables
process.env.ONE_CHUM_DEBUG = 'true';
process.env.ONE_PAIRING_DEBUG = 'true';
process.env.ONE_COMMUNICATION_DEBUG = 'true';
process.env.ONE_COMMSERVER_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG = 'true';
process.env.ONE_NETWORK_DEBUG_LEVEL = 'debug';

/**
 * Initialize one.core logging configuration (lazy loaded to avoid platform mismatch)
 * CRITICAL: Uses the correct approach from debug.md to enable MessageBus output
 */
export async function initOneCoreLogging(): Promise<void> {
  try {
    // Import the correct logging functions from debug.md documentation
    const { setLogLevel, enableLogging } = await import('@refinio/one.core/lib/system/expo/logging-config.js');
    const { startLogger } = await import('@refinio/one.core/lib/logger.js');
    
    // STEP 1: Enable logging first (REQUIRED to unblock MessageBus)
    setLogLevel('debug');
    enableLogging();
    console.log('[Debug] one.core logging system enabled (debug level)');
    
    // STEP 2: Start the logger with comprehensive configuration
    startLogger({
      includeInstanceName: true,
      includeTimestamp: true,
      types: ['debug', 'log', 'alert', 'error']
    });
    console.log('[Debug] one.core logger started with comprehensive output');
    
  } catch (error) {
    console.warn('[Debug] Could not initialize one.core logging:', error);
  }
}

/**
 * Configure debug environment for enhanced debugging
 */
export function configureDebugEnvironment(): void {
  console.log('[Debug] Enhanced debugging enabled for CommServer registration');
}

/**
 * Configure debug for development builds
 */
export function configureDevelopmentDebug(): void {
  // Enable comprehensive debugging for development
  const devNamespaces = [
    'one:*',
    'chum:*',
    'pairing:*',
    'communication:*',
    'commserver:*',
    'CommunicationServerListener*',
    'CommunicationServerConnection_Client*'
  ];
  
  process.env.DEBUG = devNamespaces.join(',');
  Debug.enable(devNamespaces.join(','));
}

// Apply appropriate configuration based on environment
if (__DEV__) {
  configureDebugEnvironment();
} else {
  configureDevelopmentDebug();
}

export default Debug('one');

// Enhanced debug configuration for one.models and one.core
// This file configures debug logging for the pairing protocol and connection management

export function setupDebugLogging() {
  console.log('[DEBUG] Setting up comprehensive debug logging...');
  
  // Enable one.core logging system (required by debug.md documentation)
  try {
    // Dynamic import to avoid Metro bundler issues
    import('@refinio/one.core/lib/system/expo/logging-config.js').then(loggingConfig => {
      const { setLogLevel, enableLogging } = loggingConfig;
      if (setLogLevel && enableLogging) {
        setLogLevel('debug');
        enableLogging();
        console.log('[DEBUG] ✅ one.core logging system enabled (debug level)');
      }
    }).catch(e => {
      console.warn('[DEBUG] Could not enable one.core logging system:', e instanceof Error ? e.message : String(e));
    });
  } catch (e) {
    console.warn('[DEBUG] Error setting up one.core logging:', e instanceof Error ? e.message : String(e));
  }

  // Set comprehensive debug environment variables
  process.env.DEBUG = [
    'one:*',                    // All one.core debug messages
    'ConnectionsModel*',        // ConnectionsModel debug messages  
    'LeuteConnectionsModule*',  // LeuteConnectionsModule messages
    'CommunicationServer*',     // CommServer protocol messages
    'CommServer*',              // CommServer related messages
    'IncomingConnection*',      // Incoming connection handling
    'WebSocket*',               // WebSocket debug messages
    'chum*',                    // Chum protocol messages
    'NetworkPlugin*',           // NetworkPlugin messages
    'connection*',              // General connection messages
    'pairing*',                 // Pairing protocol messages
    'PairingManager*',          // PairingManager debug messages
    'register*',                // Registration messages
    'communication*',           // Communication protocol messages
    'authentication*',          // Authentication token messages
    'invitation*',              // Invitation creation/validation
    'token*'                    // Token generation/validation
  ].join(',');

  // Enhanced pairing-specific environment variables
  process.env.ONE_MODELS_DEBUG = 'true';
  process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';
  process.env.ONE_CORE_DEBUG = 'true';
  process.env.ONE_CORE_MESSAGE_BUS_DEBUG = 'true';
  process.env.MESSAGE_BUS_DEBUG = 'true';
  process.env.ONE_PAIRING_DEBUG = 'true';
  process.env.ONE_CHUM_DEBUG = 'true';
  process.env.PAIRING_TOKEN_DEBUG = 'true';
  process.env.AUTHENTICATION_DEBUG = 'true';

  console.log('[DEBUG] Environment variables set:', {
    DEBUG: process.env.DEBUG,
    ONE_MODELS_DEBUG: process.env.ONE_MODELS_DEBUG,
    ONE_PAIRING_DEBUG: process.env.ONE_PAIRING_DEBUG,
    PAIRING_TOKEN_DEBUG: process.env.PAIRING_TOKEN_DEBUG
  });

  // Override console to capture pairing token messages
  const originalLog = console.log;
  const originalWarn = console.warn;
  const originalError = console.error;

  console.log = (...args) => {
    const message = args.join(' ');
    
    // 🔍 CRITICAL: Capture connectionRoutesGroupName and pairing flow
    if (message.includes('onUnknownConnection') || message.includes('onKnownConnection')) {
      originalLog('🔍 [CONNECTION_ROUTING]', ...args);
    } else if (message.includes('connectionRoutesGroupName') || 
               message.includes('ConnectionRoutesGroupName') ||
               message.includes('catchAll') ||
               message.includes('PAIRING ROUTE FIX') ||
             message.includes('APPLYING PAIRING ROUTE FIX') ||
             message.includes('Original incomingRoutesGroupIds') ||
             message.includes('FIXED incomingRoutesGroupIds') ||
               message.includes('incomingRoutesGroupIds') ||
               message.includes('Unable to start chum because you are unknown')) {
      originalLog('🔍 [ROUTING_DEBUG]', ...args);
    }
    // 🔍 CRITICAL: Capture ConnectionsModel MessageBus logs 
    else if (message.includes('Known connection established:') ||
             message.includes('Unknown connection attempt:') ||
             message.includes('Setting up LeuteConnectionsModule') ||
             message.includes('Setting up event handlers') ||
             message.includes('Setting up PairingManager') ||
             message.includes('startPairingProtocol') ||
             message.includes('acceptInvitation:') ||
             message.includes('connectUsingInvitation:')) {
      originalLog('🔍 [CONNECTIONS_MODEL]', ...args);
    }
    // 🔍 CRITICAL: Capture LeuteConnectionsModule events
    else if (message.includes('acceptConnection') ||
             message.includes('acceptConnectionViaCatchAll') ||
             message.includes('onConnection') ||
             message.includes('onConnectionViaCatchAll') ||
             message.includes('ConnectionRouteManager')) {
      originalLog('🔍 [LEUTECONNECTIONS_DEBUG]', ...args);
    }
    // Highlight pairing token messages
    else if (message.includes('authentication_token') || 
        message.includes('createInvitation') ||
        message.includes('acceptInvitation') ||
        message.includes('connectUsingInvitation') ||
        message.includes('activeInvitations') ||
        message.includes('token') && (message.includes('pairing') || message.includes('auth'))) {
      originalLog('🔑 [PAIRING_TOKEN]', ...args);
    } else if (message.includes('communication_request') || 
               message.includes('communication_ready') ||
               message.includes('connection_handover') ||
               message.includes('register') ||
               message.includes('pairing') ||
               message.includes('CommServer') ||
               message.includes('ConnectionsModel')) {
      originalLog('📡 [PROTOCOL]', ...args);
    } else {
      originalLog(...args);
    }
  };

  // Add token validation monitoring
  console.log('[DEBUG] Setting up token validation monitoring...');
  
  // 🔑 CRITICAL: Monitor WebSocket messages for authentication_token
  // This will help us see what token edda.one sends vs what we generated
  try {
    // Override WebSocket constructor to monitor messages
    const OriginalWebSocket = global.WebSocket;
    if (OriginalWebSocket) {
      global.WebSocket = class extends OriginalWebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          
          // Monitor incoming messages for authentication tokens
          const messageHandler = (event) => {
            try {
              if (typeof event.data === 'string') {
                // Skip ping/pong messages
                if (event.data === 'ping' || event.data === 'pong') {
                  return;
                }
                
                // Try to parse as JSON
                const message = JSON.parse(event.data);
                
                // Look for authentication_token messages
                if (message && message.command === 'authentication_token') {
                  console.log('🔑 [PAIRING_TOKEN] INCOMING AUTHENTICATION TOKEN:');
                  console.log(`🔑 [PAIRING_TOKEN] - Received token: "${message.token}"`);
                  console.log(`🔑 [PAIRING_TOKEN] - Token length: ${message.token?.length || 0}`);
                  console.log(`🔑 [PAIRING_TOKEN] - Token type: ${typeof message.token}`);
                  console.log(`🔑 [PAIRING_TOKEN] - Full message:`, message);
                }
                
                // Also log ALL incoming messages to see the full protocol flow
                if (message && message.command) {
                  console.log(`📡 [PROTOCOL] 📥 INCOMING: ${message.command}`, message);
                }
              }
            } catch (parseError) {
              // Not JSON or not relevant - ignore
            }
          };
          
          // Add our debug handler but don't interfere with others
          this.addEventListener('message', messageHandler);
          
          // CRITICAL: Don't override addEventListener - let other handlers register normally
          // Our handler is added first and won't interfere with the protocol
          
          // Monitor outgoing messages too
          const originalSend = this.send;
          this.send = function(data: string | ArrayBuffer | Blob | ArrayBufferView) {
            try {
              if (typeof data === 'string') {
                // Skip ping/pong messages
                if (data === 'ping' || data === 'pong') {
                  return originalSend.call(this, data);
                }
                
                // Try to parse as JSON
                const message = JSON.parse(data);
                
                // Look for authentication_token messages
                if (message && message.command === 'authentication_token') {
                  console.log('🔑 [PAIRING_TOKEN] OUTGOING AUTHENTICATION TOKEN:');
                  console.log(`🔑 [PAIRING_TOKEN] - Sending token: "${message.token}"`);
                  console.log(`🔑 [PAIRING_TOKEN] - Token length: ${message.token?.length || 0}`);
                  console.log(`🔑 [PAIRING_TOKEN] - Token type: ${typeof message.token}`);
                  console.log(`🔑 [PAIRING_TOKEN] - Full message:`, message);
                }
                
                // Also log ALL outgoing messages to see the full protocol flow
                if (message && message.command) {
                  console.log(`📡 [PROTOCOL] 📤 OUTGOING: ${message.command}`, message);
                }
              }
            } catch (parseError) {
              // Not JSON or not relevant - ignore
            }
            
            return originalSend.call(this, data);
          };
        }
      };
      console.log('[DEBUG] ✅ WebSocket message monitoring enabled for authentication tokens');
    } else {
      console.log('[DEBUG] WebSocket not available for monitoring');
    }
  } catch (wsError) {
    console.warn('[DEBUG] Could not set up WebSocket monitoring:', wsError instanceof Error ? wsError.message : String(wsError));
  }
  
  // Monitor global MessageBus for pairing messages (if available)
  try {
    // Check if MessageBus is available globally
    if (typeof global !== 'undefined' && global.MessageBus) {
      const MessageBus = global.MessageBus;
      
      // Listen for pairing-related messages
      MessageBus.listen('log', (message: string) => {
        if (message.includes('authentication_token') || 
            message.includes('pairing') ||
            message.includes('invitation')) {
          console.log('🔑 [MESSAGEBUS_PAIRING]', message);
        }
      });
      
      console.log('[DEBUG] ✅ MessageBus monitoring enabled');
    } else {
      console.log('[DEBUG] MessageBus not available globally, skipping monitoring');
    }
  } catch (e) {
    console.warn('[DEBUG] Could not set up MessageBus monitoring:', e instanceof Error ? e.message : String(e));
  }

  console.log('[DEBUG] ✅ Debug logging setup complete');
}

// Add global debug functions for testing
export function addGlobalDebugFunctions() {
  try {
    // Add direct pairing inspection function
    (global as any).inspectPairing = () => {
      console.log('🔍 [PAIRING_INSPECTION] Inspecting ConnectionsModel configuration...');
      
      try {
        // Get the app model using the correct method
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        
        if (!appModel) {
          console.log('❌ [PAIRING_INSPECTION] AppModel not available');
          return;
        }
        
        if (!appModel.transportManager) {
          console.log('❌ [PAIRING_INSPECTION] TransportManager not available');
          return;
        }
        
        // Get the ConnectionsModelTransport
        const transport = appModel.transportManager.connectionsModelTransport;
        if (!transport) {
          console.log('❌ [PAIRING_INSPECTION] ConnectionsModelTransport not found');
          return;
        }
        
        // Access the ConnectionsModel
        const connectionsModel = transport.connectionsModel;
        if (!connectionsModel) {
          console.log('❌ [PAIRING_INSPECTION] ConnectionsModel not available');
          return;
        }
        
        // Check LeuteConnectionsModule configuration
        const leuteConnectionsModule = connectionsModel.leuteConnectionsModule;
        if (!leuteConnectionsModule) {
          console.log('❌ [PAIRING_INSPECTION] LeuteConnectionsModule not available');
          return;
        }
        
        console.log('✅ [PAIRING_INSPECTION] All components available');
        
        // Check the routing configuration
        const config = leuteConnectionsModule.config;
        console.log('🔍 [PAIRING_INSPECTION] LeuteConnectionsModule config:', {
          incomingRoutesGroupIds: config.incomingRoutesGroupIds,
          outgoingRoutesGroupIds: config.outgoingRoutesGroupIds,
          incomingConnectionConfigurations: config.incomingConnectionConfigurations?.map(c => ({
            type: c.type,
            url: c.url,
            catchAll: c.catchAll
          }))
        });
        
        // Verify pairing route is present
        const hasPairingRoute = config.incomingRoutesGroupIds?.includes('pairing');
        console.log(`🔍 [PAIRING_INSPECTION] Pairing route present: ${hasPairingRoute ? '✅ YES' : '❌ NO'}`);
        
        // Check ConnectionsModel configuration
        console.log('🔍 [PAIRING_INSPECTION] ConnectionsModel config:', {
          allowPairing: connectionsModel.config.allowPairing,
          acceptIncomingConnections: connectionsModel.config.acceptIncomingConnections,
          acceptUnknownInstances: connectionsModel.config.acceptUnknownInstances,
          acceptUnknownPersons: connectionsModel.config.acceptUnknownPersons
        });
        
        // Check if pairing manager exists
        const hasPairingManager = !!connectionsModel.pairing;
        console.log(`🔍 [PAIRING_INSPECTION] Pairing manager available: ${hasPairingManager ? '✅ YES' : '❌ NO'}`);
        
        if (hasPairingManager) {
          console.log('🔍 [PAIRING_INSPECTION] Pairing manager methods:', Object.getOwnPropertyNames(connectionsModel.pairing));
        }
        
        console.log('✅ [PAIRING_INSPECTION] Inspection completed successfully');
        
      } catch (error) {
        console.log('❌ [PAIRING_INSPECTION] Inspection failed:', error);
      }
    };

    // Add invitation creation function for testing
    (global as any).createTestInvitation = async () => {
      console.log('🔗 [TEST_INVITATION] Creating test invitation...');
      
      try {
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        
        if (!appModel?.transportManager?.connectionsModelTransport?.connectionsModel?.pairing) {
          console.log('❌ [TEST_INVITATION] Pairing manager not available');
          return;
        }
        
        const invitation = await appModel.transportManager.connectionsModelTransport.connectionsModel.pairing.createInvitation();
        console.log('✅ [TEST_INVITATION] Invitation created:', invitation);
        console.log('🔗 [TEST_INVITATION] Invitation URL:', invitation.url);
        console.log('🔑 [TEST_INVITATION] Invitation token:', invitation.token);
        return invitation;
        
      } catch (error) {
        console.log('❌ [TEST_INVITATION] Failed to create invitation:', error);
      }
    };

    // Add function to test the actual pairing protocol
    (global as any).testPairingProtocol = async (invitationUrl) => {
      console.log('🔧 [PAIRING_TEST] Testing pairing protocol with URL:', invitationUrl);
      
      try {
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        
        if (!appModel?.transportManager?.connectionsModelTransport?.connectionsModel?.pairing) {
          console.log('❌ [PAIRING_TEST] Pairing manager not available');
          return;
        }
        
        // Test connectUsingInvitation (this is what edda.one calls)
        console.log('🔧 [PAIRING_TEST] Calling connectUsingInvitation...');
        await appModel.transportManager.connectionsModelTransport.connectionsModel.pairing.connectUsingInvitation(invitationUrl);
        console.log('✅ [PAIRING_TEST] connectUsingInvitation completed');
        
      } catch (error) {
        console.log('❌ [PAIRING_TEST] Pairing test failed:', error);
      }
    };

    console.log('[DEBUG] ✅ Global debug functions added:');
    console.log('  - inspectPairing() - inspect ConnectionsModel configuration');
    console.log('  - await createTestInvitation() - create a test pairing invitation');
    console.log('  - await testPairingProtocol(url) - test pairing with invitation URL');
    
  } catch (e) {
    console.warn('[DEBUG] Could not add global debug functions:', e);
  }
} 
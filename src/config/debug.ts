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

// Configure debug namespaces - targeted for pairing protocol (no verbose internals)
const DEBUG_NAMESPACES: string[] = [
  'chum:*',
  'pairing:*',
  'communication:*',
  'commserver:*',
  'CommunicationServerListener*',
  'CommunicationServerConnection_Client*', 
  'IncomingConnectionManager*',
  'ConnectionRouteManager*',
  'LeuteConnectionsModule*',
  'EncryptedConnectionHandshake*',  // Add encrypted handshake debugging
  'IncomingWebsocketRouteCommServer*', // Add route server debugging
  'ConnectionsModel*',
  'NetworkPlugin*',
  'connection*',
  'pairing*',
  'PairingManager*',
  'register*',
  'communication*',
  'authentication*',
  'invitation*',
  'token*'
];

// Enable debug namespaces
Debug.enabled = (namespace: string) => {
  return DEBUG_NAMESPACES.some(pattern => {
    if (pattern.endsWith('*')) {
      return namespace.startsWith(pattern.slice(0, -1));
    }
    return namespace === pattern;
  });
};

// Set environment variables for one.models message bus debugging
process.env.DEBUG = DEBUG_NAMESPACES.join(',');
process.env.ONE_MODELS_DEBUG = 'true';
process.env.ONE_PAIRING_DEBUG = 'true';
process.env.PAIRING_TOKEN_DEBUG = 'true';

// Enable message bus logging for one.models components
process.env.ONE_MODELS_MESSAGE_BUS_DEBUG = 'true';
process.env.MESSAGE_BUS_DEBUG = 'IncomingConnectionManager,IncomingWebsocketRouteCommServer,ConnectionsModel,PairingManager,CommunicationServerListener';

// ENHANCED: Add handover-specific debugging
process.env.ONE_MODELS_HANDOVER_DEBUG = 'true';
process.env.COMMUNICATION_SERVER_DEBUG = 'true';
process.env.CONNECTION_ROUTE_MANAGER_DEBUG = 'true';
process.env.INCOMING_CONNECTION_MANAGER_DEBUG = 'true';
process.env.LEUTE_CONNECTIONS_MODULE_DEBUG = 'true';

// NEW: Add comprehensive one.models message bus debugging
process.env.ONE_MODELS_MESSAGE_BUS_ALL = 'true';
process.env.ONE_MODELS_MESSAGE_BUS_VERBOSE = 'true';
process.env.ONE_MODELS_MESSAGE_BUS_ROUTING = 'true';
process.env.ONE_MODELS_MESSAGE_BUS_CONNECTIONS = 'true';
process.env.ONE_MODELS_MESSAGE_BUS_HANDOVER = 'true';
process.env.ONE_MODELS_MESSAGE_BUS_SPARE = 'true';

// NEW: Add specific component debugging for handover flow
process.env.COMMUNICATION_SERVER_LISTENER_DEBUG = 'true';
process.env.INCOMING_WEBSOCKET_ROUTE_DEBUG = 'true';
process.env.LEUTE_CONNECTIONS_MODULE_ROUTING_DEBUG = 'true';
process.env.CONNECTION_ESTABLISHMENT_DEBUG = 'true';
process.env.WEBSOCKET_ROUTE_COMM_SERVER_DEBUG = 'true';

// ENHANCED: Turn on all one.models internal message bus debugging
process.env.ONE_MODELS_INTERNAL_DEBUG = 'true';
process.env.ONE_MODELS_CONNECTION_ROUTE_DEBUG = 'true';
process.env.ONE_MODELS_INCOMING_CONNECTION_DEBUG = 'true';
process.env.ONE_MODELS_SPARE_CONNECTION_DEBUG = 'true';
process.env.ONE_MODELS_HANDOVER_PROTOCOL_DEBUG = 'true';

// CRITICAL: Enable debugging for the specific components we identified
process.env.DEBUG_COMMUNICATION_SERVER_LISTENER = 'true';
process.env.DEBUG_INCOMING_CONNECTION_MANAGER = 'true';
process.env.DEBUG_CONNECTION_ROUTE_MANAGER = 'true';
process.env.DEBUG_LEUTE_CONNECTIONS_MODULE = 'true';

console.log('[DEBUG] Enhanced debugging enabled for CommServer registration');
console.log('[DEBUG] Message bus debugging enabled for one.models components');
console.log('[DEBUG] ENHANCED: Added comprehensive handover flow debugging');
console.log('[DEBUG] Environment variables set:', {
  DEBUG: process.env.DEBUG,
  ONE_MODELS_DEBUG: process.env.ONE_MODELS_DEBUG,
  ONE_PAIRING_DEBUG: process.env.ONE_PAIRING_DEBUG,
  PAIRING_TOKEN_DEBUG: process.env.PAIRING_TOKEN_DEBUG,
  ONE_MODELS_MESSAGE_BUS_DEBUG: process.env.ONE_MODELS_MESSAGE_BUS_DEBUG,
  MESSAGE_BUS_DEBUG: process.env.MESSAGE_BUS_DEBUG,
  ONE_MODELS_HANDOVER_DEBUG: process.env.ONE_MODELS_HANDOVER_DEBUG,
  COMMUNICATION_SERVER_DEBUG: process.env.COMMUNICATION_SERVER_DEBUG,
  CONNECTION_ROUTE_MANAGER_DEBUG: process.env.CONNECTION_ROUTE_MANAGER_DEBUG,
  INCOMING_CONNECTION_MANAGER_DEBUG: process.env.INCOMING_CONNECTION_MANAGER_DEBUG,
  LEUTE_CONNECTIONS_MODULE_DEBUG: process.env.LEUTE_CONNECTIONS_MODULE_DEBUG,
  // NEW variables
  ONE_MODELS_MESSAGE_BUS_ALL: process.env.ONE_MODELS_MESSAGE_BUS_ALL,
  ONE_MODELS_MESSAGE_BUS_VERBOSE: process.env.ONE_MODELS_MESSAGE_BUS_VERBOSE,
  ONE_MODELS_MESSAGE_BUS_ROUTING: process.env.ONE_MODELS_MESSAGE_BUS_ROUTING,
  ONE_MODELS_MESSAGE_BUS_CONNECTIONS: process.env.ONE_MODELS_MESSAGE_BUS_CONNECTIONS,
  ONE_MODELS_MESSAGE_BUS_HANDOVER: process.env.ONE_MODELS_MESSAGE_BUS_HANDOVER,
  ONE_MODELS_MESSAGE_BUS_SPARE: process.env.ONE_MODELS_MESSAGE_BUS_SPARE,
  COMMUNICATION_SERVER_LISTENER_DEBUG: process.env.COMMUNICATION_SERVER_LISTENER_DEBUG,
  INCOMING_WEBSOCKET_ROUTE_DEBUG: process.env.INCOMING_WEBSOCKET_ROUTE_DEBUG,
  LEUTE_CONNECTIONS_MODULE_ROUTING_DEBUG: process.env.LEUTE_CONNECTIONS_MODULE_ROUTING_DEBUG,
  CONNECTION_ESTABLISHMENT_DEBUG: process.env.CONNECTION_ESTABLISHMENT_DEBUG,
  WEBSOCKET_ROUTE_COMM_SERVER_DEBUG: process.env.WEBSOCKET_ROUTE_COMM_SERVER_DEBUG,
  // ENHANCED variables
  ONE_MODELS_INTERNAL_DEBUG: process.env.ONE_MODELS_INTERNAL_DEBUG,
  ONE_MODELS_CONNECTION_ROUTE_DEBUG: process.env.ONE_MODELS_CONNECTION_ROUTE_DEBUG,
  ONE_MODELS_INCOMING_CONNECTION_DEBUG: process.env.ONE_MODELS_INCOMING_CONNECTION_DEBUG,
  ONE_MODELS_SPARE_CONNECTION_DEBUG: process.env.ONE_MODELS_SPARE_CONNECTION_DEBUG,
  ONE_MODELS_HANDOVER_PROTOCOL_DEBUG: process.env.ONE_MODELS_HANDOVER_PROTOCOL_DEBUG,
  DEBUG_COMMUNICATION_SERVER_LISTENER: process.env.DEBUG_COMMUNICATION_SERVER_LISTENER,
  DEBUG_INCOMING_CONNECTION_MANAGER: process.env.DEBUG_INCOMING_CONNECTION_MANAGER,
  DEBUG_CONNECTION_ROUTE_MANAGER: process.env.DEBUG_CONNECTION_ROUTE_MANAGER,
  DEBUG_LEUTE_CONNECTIONS_MODULE: process.env.DEBUG_LEUTE_CONNECTIONS_MODULE
});

export default Debug;

// Enhanced debug configuration for one.models and one.core
// This file configures debug logging for the pairing protocol and connection management

export function setupDebugLogging(): void {
  console.log('[DEBUG] Enhanced debugging enabled for CommServer registration');
  console.log('[DEBUG] Message bus debugging enabled for one.models components');
  console.log('[DEBUG] ENHANCED: Added comprehensive handover flow debugging');
  
  // CRITICAL: Force one.models internal logging to be visible
  forceOneModelsLogging();
  
  // Subscribe to one.models MessageBus for enhanced debug
  subscribeToMessageBus();
  
  // Set environment variables for debugging
  process.env.DEBUG = [
    'chum:*',
    'pairing:*',
    'communication:*',
    'commserver:*',
    'CommunicationServerListener*',
    'CommunicationServerConnection_Client*',
    'IncomingConnectionManager*',
    'ConnectionRouteManager*',
    'LeuteConnectionsModule*',
    'EncryptedConnectionHandshake*',
    'IncomingWebsocketRouteCommServer*',
    'ConnectionsModel*',
    'NetworkPlugin*',
    'connection*',
    'pairing*',
    'PairingManager*',
    'register*',
    'communication*',
    'authentication*',
    'invitation*',
    'token*'
  ].join(',');

  // Enhanced pairing-specific environment variables
  process.env.ONE_MODELS_DEBUG = 'true';
  process.env.ONE_MODELS_BUS_DEBUG = 'true';
  process.env.ONE_MODELS_BUS_VERBOSE = 'true';
  process.env.ONE_MODELS_CONNECTIONS_DEBUG = 'true';
  process.env.ONE_MODELS_EVENTS_DEBUG = 'true';
  process.env.ONE_MODELS_MESSAGE_BUS_DEBUG = 'true';
  process.env.ONE_PAIRING_DEBUG = 'true';
  process.env.PAIRING_TOKEN_DEBUG = 'true';

  // Component-specific debugging
  process.env.LEUTE_CONNECTIONS_MODULE_DEBUG = 'true';
  process.env.CONNECTION_ROUTE_MANAGER_DEBUG = 'true';
  process.env.INCOMING_CONNECTION_MANAGER_DEBUG = 'true';
  process.env.COMMUNICATION_SERVER_DEBUG = 'true';

  console.log('[DEBUG] Environment variables set:', {
    DEBUG: process.env.DEBUG,
    ONE_MODELS_DEBUG: process.env.ONE_MODELS_DEBUG,
    ONE_MODELS_BUS_DEBUG: process.env.ONE_MODELS_BUS_DEBUG,
    ONE_PAIRING_DEBUG: process.env.ONE_PAIRING_DEBUG,
    PAIRING_TOKEN_DEBUG: process.env.PAIRING_TOKEN_DEBUG
  });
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

    // Add connection state debugging function
    (global as any).debugConnectionStates = () => {
      console.log('🔍 [CONNECTION_DEBUG] Checking all connection states...');
      
      try {
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        
        if (!appModel?.transportManager?.connectionsModelTransport?.connectionsModel) {
          console.log('❌ [CONNECTION_DEBUG] ConnectionsModel not available');
          return;
        }
        
        const connectionsModel = appModel.transportManager.connectionsModelTransport.connectionsModel;
        
        // Get all connection info
        const connectionsInfo = connectionsModel.connectionsInfo();
        console.log(`🔍 [CONNECTION_DEBUG] Total connections: ${connectionsInfo.length}`);
        
        connectionsInfo.forEach((conn, index) => {
          console.log(`🔍 [CONNECTION_DEBUG] Connection ${index + 1}:`);
          console.log(`  - ID: ${conn.id}`);
          console.log(`  - State: ${conn.state}`);
          console.log(`  - Protocol: ${conn.protocolName}`);
          console.log(`  - Type: ${conn.connectionType}`);
          console.log(`  - Connected: ${conn.isConnected}`);
          console.log(`  - Has chum: ${!!conn.chum}`);
          console.log(`  - Chum state: ${conn.chum?.state || 'N/A'}`);
          console.log(`  - Enabled: ${conn.enabled}`);
          console.log(`  - CatchAll: ${conn.isCatchAll}`);
          
          if (conn.routes?.length > 0) {
            console.log(`  - Routes: ${conn.routes.length}`);
            conn.routes.forEach((route, routeIndex) => {
              console.log(`    Route ${routeIndex + 1}: ${route.name} (active: ${route.active}, enabled: ${route.enabled})`);
            });
          } else {
            console.log(`  - Routes: none`);
          }
        });
        
        // Check online state
        console.log(`🔍 [CONNECTION_DEBUG] Online state: ${connectionsModel.onlineState}`);
        
        // Check pairing manager state
        if (connectionsModel.pairing) {
          console.log('🔍 [CONNECTION_DEBUG] Pairing manager available');
          try {
            const activeInvitations = connectionsModel.pairing.activeInvitations;
            console.log(`🔍 [CONNECTION_DEBUG] Active invitations: ${activeInvitations?.size || 0}`);
                     } catch (error) {
             console.log('🔍 [CONNECTION_DEBUG] Could not check active invitations:', error instanceof Error ? error.message : String(error));
          }
        } else {
          console.log('❌ [CONNECTION_DEBUG] Pairing manager not available');
        }
        
      } catch (error) {
        console.log('❌ [CONNECTION_DEBUG] Debug failed:', error);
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

    // Add function to test lama → edda pairing (invitation creation)
    (global as any).testLamaToEddaPairing = async () => {
      console.log('🧪 [LAMA_TO_EDDA] Testing lama → edda pairing (invitation creation)...');
      
      try {
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        
        if (!appModel) {
          console.log('❌ [LAMA_TO_EDDA] AppModel not available');
          return;
        }

        const currentState = appModel.currentState;
        if (!currentState || currentState !== 'Initialised') {
          console.log('❌ [LAMA_TO_EDDA] AppModel not ready, current state:', currentState);
          return;
        }

        console.log('🔍 [LAMA_TO_EDDA] Checking invitation creation capabilities...');
        
        // Check if ConnectionsModel pairing is available
        const connectionsModel = appModel.connections;
        if (!connectionsModel?.pairing) {
          console.log('❌ [LAMA_TO_EDDA] ConnectionsModel pairing not available');
          return;
        }
        
        console.log('✅ [LAMA_TO_EDDA] ConnectionsModel pairing available');
        
        // Check if createInvitation method exists
        if (typeof connectionsModel.pairing.createInvitation !== 'function') {
          console.log('❌ [LAMA_TO_EDDA] createInvitation method not available');
          console.log('Available methods:', Object.keys(connectionsModel.pairing));
          return;
        }
        
        console.log('✅ [LAMA_TO_EDDA] createInvitation method available');
        
        // Test invitation creation
        console.log('🔗 [LAMA_TO_EDDA] Creating invitation...');
        try {
          const invitation = await connectionsModel.pairing.createInvitation();
          console.log('✅ [LAMA_TO_EDDA] Invitation created successfully:', {
            hasToken: !!invitation.token,
            hasPublicKey: !!invitation.publicKey,
            hasUrl: !!invitation.url,
            tokenLength: invitation.token?.length || 0,
            publicKeyLength: invitation.publicKey?.length || 0,
            url: invitation.url
          });
          
          // Test InviteManager URL generation
          console.log('🔗 [LAMA_TO_EDDA] Testing InviteManager URL generation...');
          try {
            const inviteManager = appModel.inviteManager;
            if (!inviteManager) {
              console.log('❌ [LAMA_TO_EDDA] InviteManager not available');
              return;
            }
            
            const invitationUrl = await inviteManager.generateInvitationUrl();
            console.log('✅ [LAMA_TO_EDDA] Invitation URL generated successfully');
            console.log('🔗 [LAMA_TO_EDDA] URL:', invitationUrl);
            console.log('🔗 [LAMA_TO_EDDA] URL length:', invitationUrl.length);
            console.log('🔗 [LAMA_TO_EDDA] Contains configured edda domain:', invitationUrl.includes('edda.dev.refinio.one') || invitationUrl.includes('edda.one'));
            
            // Test URL parsing
            console.log('🔍 [LAMA_TO_EDDA] Testing URL parsing...');
            const { InviteManager } = require('../models/contacts/InviteManager');
            const extractedData = InviteManager.extractInvitationFromUrl(invitationUrl);
            if (extractedData) {
              console.log('✅ [LAMA_TO_EDDA] URL parsing successful');
              console.log('🔍 [LAMA_TO_EDDA] Extracted data matches:', {
                tokenMatches: extractedData.token === invitation.token,
                publicKeyMatches: extractedData.publicKey === invitation.publicKey,
                urlMatches: extractedData.url === invitation.url
              });
            } else {
              console.log('❌ [LAMA_TO_EDDA] URL parsing failed');
            }
            
            return invitationUrl;
            
          } catch (urlError) {
            console.log('❌ [LAMA_TO_EDDA] InviteManager error:', urlError instanceof Error ? urlError.message : String(urlError));
          }
          
        } catch (inviteError) {
          console.log('❌ [LAMA_TO_EDDA] Invitation creation failed:', inviteError instanceof Error ? inviteError.message : String(inviteError));
        }
        
      } catch (error) {
        console.log('❌ [LAMA_TO_EDDA] Test failed:', error instanceof Error ? error.message : String(error));
      }
    };

    // Add function to test the actual pairing protocol
    (global as any).testPairingProtocol = async (invitationUrl) => {
      console.log('🧪 [PAIRING_TEST] Testing pairing protocol...');
      
      try {
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        
        if (!appModel) {
          console.log('❌ [PAIRING_TEST] AppModel not available');
          return;
        }

        // Use the currentState getter instead of accessing state property
        const currentState = appModel.currentState;
        if (!currentState || currentState !== 'Initialised') {
          console.log('❌ [PAIRING_TEST] AppModel not ready, current state:', currentState);
          return;
        }

        const connectionsModel = appModel.connections;
        if (!connectionsModel) {
          console.log('❌ [PAIRING_TEST] No ConnectionsModel found');
          return;
        }

        console.log('📡 [PAIRING_TEST] ConnectionsModel found, testing pairing...');
        
        // Check pairing system availability using CORRECT API
        console.log('🔍 [PAIRING_TEST] Pairing system check:');
        console.log('  - ConnectionsModel available:', !!connectionsModel);
        console.log('  - Pairing available:', !!connectionsModel.pairing);
        console.log('  - connectUsingInvitation available:', typeof connectionsModel.pairing?.connectUsingInvitation);
        
        // Check active invitations using CORRECT API (property, not method)
        try {
          const activeInvitations = connectionsModel.pairing.activeInvitations;
          console.log('  - Active invitations:', activeInvitations?.size || 0);
          
          if (activeInvitations && activeInvitations.size > 0) {
            console.log('  - Invitation details:');
            let count = 0;
            for (const [token, invitation] of activeInvitations) {
              count++;
              console.log(`    ${count}. Token: ${token.substring(0, 8)}...`);
              console.log(`       URL: ${invitation.url}`);
              console.log(`       Expires: ${invitation.expiresAt}`);
            }
          }
        } catch (e: any) {
          console.log('  - Could not get active invitations:', e.message);
        }
        
        if (!invitationUrl) {
          console.log('🔍 [PAIRING_TEST] No invitation URL provided - showing API structure only');
          console.log('🔍 [PAIRING_TEST] To test pairing: testPairingProtocol("your_invitation_url")');
          return;
        }
        
        // Parse invitation URL to extract invitation object
        console.log('🔗 [PAIRING_TEST] Parsing invitation URL...');
        let invitation;
        try {
          const url = new URL(invitationUrl);
          
          // Extract JSON from hash fragment (after #)
          const hashFragment = url.hash.substring(1); // Remove the #
          if (!hashFragment) {
            console.log('❌ [PAIRING_TEST] No hash fragment found in URL');
            return;
          }
          
          // Decode the URL-encoded JSON
          const decodedFragment = decodeURIComponent(hashFragment);
          console.log('🔗 [PAIRING_TEST] Decoded hash fragment:', decodedFragment.substring(0, 100) + '...');
          
          // Parse the JSON
          invitation = JSON.parse(decodedFragment);
          
          if (!invitation.token || !invitation.publicKey) {
            console.log('❌ [PAIRING_TEST] Invalid invitation data - missing token or publicKey');
            return;
          }
          
          console.log('✅ [PAIRING_TEST] Invitation parsed:', {
            token: invitation.token.substring(0, 8) + '...',
            publicKey: invitation.publicKey.substring(0, 8) + '...',
            url: invitation.url
          });
        } catch (e: any) {
          console.log('❌ [PAIRING_TEST] Failed to parse invitation URL:', e.message);
          return;
        }
        
        // Test connectUsingInvitation with CORRECT API
        console.log('🔑 [PAIRING_TEST] Calling connectUsingInvitation...');
        try {
          const result = await connectionsModel.pairing.connectUsingInvitation(invitation);
          console.log('✅ [PAIRING_TEST] connectUsingInvitation succeeded:', result);
        } catch (e: any) {
          console.log('❌ [PAIRING_TEST] connectUsingInvitation failed:', e.message);
        }
        
        console.log('✅ [PAIRING_TEST] Pairing protocol test completed');
        
      } catch (error: any) {
        console.log('❌ [PAIRING_TEST] Test failed:', error.message);
      }
    };

    // Add comprehensive ConnectionsModel inspection
    (global as any).inspectAllConnectionsModels = () => {
      console.log('🔍 [CONNECTIONS_AUDIT] Checking ALL ConnectionsModel instances...');
      
      try {
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        
        if (!appModel) {
          console.log('❌ [CONNECTIONS_AUDIT] AppModel not available');
          return;
        }
        
        console.log('🔍 [CONNECTIONS_AUDIT] AppModel state:', appModel.currentState);
        
        // Check 1: TransportManager's ConnectionsModel
        console.log('\n--- 1. TransportManager ConnectionsModel ---');
        try {
          if (appModel.transportManager?.connectionsModelTransport?.connectionsModel) {
            const cm1 = appModel.transportManager.connectionsModelTransport.connectionsModel;
            console.log('✅ TransportManager ConnectionsModel found');
            console.log('  - Online state:', cm1.onlineState);
            console.log('  - Connections count:', cm1.connectionsInfo().length);
            console.log('  - Config URL:', cm1.config?.commServerUrl);
            console.log('  - Has pairing:', !!cm1.pairing);
            if (cm1.pairing) {
              console.log('  - Active invitations:', cm1.pairing.activeInvitations?.size || 0);
            }
          } else {
            console.log('❌ TransportManager ConnectionsModel not found');
          }
        } catch (error) {
          console.log('❌ Error checking TransportManager ConnectionsModel:', error);
        }
        
        // Check 2: AppModel.connections property
        console.log('\n--- 2. AppModel.connections Property ---');
        try {
          const cm2 = appModel.connections;
          if (cm2) {
            console.log('✅ AppModel.connections found');
            console.log('  - Online state:', cm2.onlineState);
            console.log('  - Connections count:', cm2.connectionsInfo().length);
            console.log('  - Config URL:', cm2.config?.commServerUrl);
            console.log('  - Has pairing:', !!cm2.pairing);
            if (cm2.pairing) {
              console.log('  - Active invitations:', cm2.pairing.activeInvitations?.size || 0);
            }
            
            // Check if they're the same instance
            const cm1 = appModel.transportManager?.connectionsModelTransport?.connectionsModel;
            console.log('  - Same as TransportManager instance:', cm1 === cm2);
          } else {
            console.log('❌ AppModel.connections not found');
          }
        } catch (error) {
          console.log('❌ Error checking AppModel.connections:', error);
        }
        
        // Check 3: Look for any other ConnectionsModel instances
        console.log('\n--- 3. Global ConnectionsModel Search ---');
        try {
          // Check if there are any other references
          if ((appModel as any)._connectionsModel) {
            console.log('⚠️ Found _connectionsModel property on AppModel');
          }
          
          // Check LeuteAccessRightsManager
          if (appModel.leuteAccessRightsManager?.connectionsModel) {
            console.log('⚠️ Found ConnectionsModel in LeuteAccessRightsManager');
          }
          
        } catch (error) {
          console.log('❌ Error in global search:', error);
        }
        
        // Check 4: CommServer URL consistency
        console.log('\n--- 4. CommServer URL Consistency ---');
        try {
          const networkService = require('../services/NetworkSettingsService').NetworkSettingsService.getInstance();
          const configUrl = networkService.getCommServerUrl();
          console.log('  - NetworkSettings URL:', configUrl);
          
          const transportUrl = appModel.transportManager?.connectionsModelTransport?.config?.options?.commServerUrl;
          console.log('  - TransportManager URL:', transportUrl);
          
          console.log('  - URLs match:', configUrl === transportUrl);
          
        } catch (error) {
          console.log('❌ Error checking URL consistency:', error);
        }
        
        console.log('\n✅ [CONNECTIONS_AUDIT] Audit completed');
        
      } catch (error) {
        console.log('❌ [CONNECTIONS_AUDIT] Audit failed:', error);
      }
    };

    // Add comprehensive pairing test function
    (global as any).testBothPairingDirections = async () => {
      console.log('🧪 [PAIRING_COMPREHENSIVE] Testing both pairing directions...');
      
      try {
        console.log('\n=== 1. Testing lama → edda (invitation creation) ===');
        const lamaInvitation = await (global as any).testLamaToEddaPairing();
        
        if (lamaInvitation) {
          console.log('✅ [PAIRING_COMPREHENSIVE] lama → edda invitation creation: SUCCESS');
          console.log('🔗 [PAIRING_COMPREHENSIVE] Generated URL:', lamaInvitation);
        } else {
          console.log('❌ [PAIRING_COMPREHENSIVE] lama → edda invitation creation: FAILED');
        }
        
        console.log('\n=== 2. Testing edda → lama (invitation acceptance) ===');
        console.log('🔍 [PAIRING_COMPREHENSIVE] Checking if app can accept invitations...');
        
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        
        if (appModel?.connections?.pairing?.connectUsingInvitation) {
          console.log('✅ [PAIRING_COMPREHENSIVE] edda → lama invitation acceptance: READY');
          console.log('📝 [PAIRING_COMPREHENSIVE] To test: testPairingProtocol("your_edda_invitation_url")');
        } else {
          console.log('❌ [PAIRING_COMPREHENSIVE] edda → lama invitation acceptance: NOT READY');
        }
        
        console.log('\n=== 3. Summary ===');
        console.log('🔍 [PAIRING_COMPREHENSIVE] lama → edda:', lamaInvitation ? '✅ WORKING' : '❌ BROKEN');
        console.log('🔍 [PAIRING_COMPREHENSIVE] edda → lama: ✅ READY (needs manual test)');
        
        return {
          lamaToEdda: !!lamaInvitation,
          eddaToLama: !!appModel?.connections?.pairing?.connectUsingInvitation,
          generatedInvitation: lamaInvitation
        };
        
      } catch (error) {
        console.log('❌ [PAIRING_COMPREHENSIVE] Test failed:', error instanceof Error ? error.message : String(error));
      }
    };

    // Add the new API inspection function
    (global as any).inspectConnectionsModelAPI = inspectConnectionsModelAPI;
    (global as any).tracePairingFlow = tracePairingFlow;

    // Add comprehensive clipboard and invitation debugging
    (global as any).debugInviteClipboard = async () => {
        console.log('🚀 [DEBUG_INVITE_CLIPBOARD] Starting comprehensive invitation clipboard debug...');
        
        try {
            // Step 1: Test basic clipboard functionality
            console.log('📋 [DEBUG_INVITE_CLIPBOARD] Step 1: Testing basic clipboard...');
            const Clipboard = await import('expo-clipboard');
            
            await Clipboard.setStringAsync('test123');
            const clipboardTest = await Clipboard.getStringAsync();
            console.log('📋 [DEBUG_INVITE_CLIPBOARD] Basic clipboard test:', clipboardTest === 'test123' ? '✅ PASS' : '❌ FAIL');
            
            if (clipboardTest !== 'test123') {
                console.error('❌ [DEBUG_INVITE_CLIPBOARD] Basic clipboard functionality is broken!');
                return;
            }
            
            // Step 2: Check AppModel availability
            console.log('🏗️ [DEBUG_INVITE_CLIPBOARD] Step 2: Checking AppModel...');
            const { ModelService } = await import('../services/ModelService');
            const appModel = ModelService.getModel();
            
            if (!appModel) {
                console.error('❌ [DEBUG_INVITE_CLIPBOARD] AppModel not available');
                return;
            }
            
            console.log('🏗️ [DEBUG_INVITE_CLIPBOARD] AppModel state:', appModel.currentState);
            
            if (appModel.currentState !== 'Initialised') {
                console.error(`❌ [DEBUG_INVITE_CLIPBOARD] AppModel not initialized (state: ${appModel.currentState})`);
                return;
            }
            
            // Step 3: Check InviteManager
            console.log('📨 [DEBUG_INVITE_CLIPBOARD] Step 3: Checking InviteManager...');
            if (!appModel.inviteManager) {
                console.error('❌ [DEBUG_INVITE_CLIPBOARD] InviteManager not available');
                return;
            }
            
            console.log('📨 [DEBUG_INVITE_CLIPBOARD] InviteManager state:', appModel.inviteManager.currentState);
            
            // Step 4: Try generating invitation
            console.log('🎫 [DEBUG_INVITE_CLIPBOARD] Step 4: Generating invitation...');
            let inviteUrl;
            try {
                inviteUrl = await appModel.inviteManager.generateInvitationUrl();
                console.log('🎫 [DEBUG_INVITE_CLIPBOARD] Invitation generated successfully!');
                console.log('🎫 [DEBUG_INVITE_CLIPBOARD] URL length:', inviteUrl.length);
                console.log('🎫 [DEBUG_INVITE_CLIPBOARD] URL preview:', inviteUrl.substring(0, 100) + '...');
            } catch (inviteError) {
                console.error('❌ [DEBUG_INVITE_CLIPBOARD] Invitation generation failed:', inviteError);
                console.error('❌ [DEBUG_INVITE_CLIPBOARD] Error details:', {
                    name: inviteError instanceof Error ? inviteError.name : 'Unknown',
                    message: inviteError instanceof Error ? inviteError.message : String(inviteError),
                    stack: inviteError instanceof Error ? inviteError.stack : undefined
                });
                return;
            }
            
            // Step 5: Test copying to clipboard
            console.log('📋 [DEBUG_INVITE_CLIPBOARD] Step 5: Copying to clipboard...');
            try {
                await Clipboard.setStringAsync(inviteUrl);
                console.log('📋 [DEBUG_INVITE_CLIPBOARD] Copy operation completed');
                
                // Step 6: Verify clipboard contents
                console.log('📋 [DEBUG_INVITE_CLIPBOARD] Step 6: Verifying clipboard...');
                const copiedContent = await Clipboard.getStringAsync();
                
                console.log('📋 [DEBUG_INVITE_CLIPBOARD] Verification results:');
                console.log('  - Original length:', inviteUrl.length);
                console.log('  - Copied length:', copiedContent.length);
                console.log('  - Lengths match:', inviteUrl.length === copiedContent.length ? '✅ YES' : '❌ NO');
                console.log('  - Content matches:', inviteUrl === copiedContent ? '✅ YES' : '❌ NO');
                console.log('  - Copied content preview:', copiedContent.substring(0, 100) + '...');
                
                if (inviteUrl === copiedContent) {
                    console.log('✅ [DEBUG_INVITE_CLIPBOARD] SUCCESS! Invitation copied to clipboard correctly');
                } else {
                    console.error('❌ [DEBUG_INVITE_CLIPBOARD] CLIPBOARD CORRUPTION DETECTED!');
                    console.error('  - Original:', inviteUrl);
                    console.error('  - Copied:', copiedContent);
                }
                
            } catch (clipboardError) {
                console.error('❌ [DEBUG_INVITE_CLIPBOARD] Clipboard copy failed:', clipboardError);
            }
            
        } catch (error) {
            console.error('❌ [DEBUG_INVITE_CLIPBOARD] Overall test failed:', error);
            console.error('❌ [DEBUG_INVITE_CLIPBOARD] Error details:', {
                name: error instanceof Error ? error.name : 'Unknown',
                message: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined
            });
        }
    };

    // Test raw invitation data
    (global as any).testRawInvitation = async () => {
        console.log('🧪 [RAW_INVITATION_TEST] Testing raw invitation data...');
        
        try {
            const { ModelService } = await import('../services/ModelService');
            const appModel = ModelService.getModel();
            
            if (!appModel) {
                console.log('❌ [RAW_INVITATION_TEST] AppModel not available');
                return;
            }
            
            const transportManager = appModel.getTransportManager();
            if (!transportManager) {
                console.log('❌ [RAW_INVITATION_TEST] TransportManager not available');
                return;
            }
            
            const { TransportType } = await import('../types/transport');
            const commServerTransport = transportManager.getTransport(TransportType.COMM_SERVER);
            if (!commServerTransport) {
                console.log('❌ [RAW_INVITATION_TEST] CommServer transport not available');
                return;
            }
            
            console.log('🧪 [RAW_INVITATION_TEST] Getting raw invitation data...');
            const rawInvitation = await commServerTransport.createInvitation();
            
            console.log('🧪 [RAW_INVITATION_TEST] Raw invitation data:');
            console.log('  - Token:', rawInvitation.token);
            console.log('  - PublicKey:', rawInvitation.publicKey);
            console.log('  - URL:', rawInvitation.url);
            console.log('  - Token length:', rawInvitation.token?.length || 0);
            console.log('  - PublicKey length:', rawInvitation.publicKey?.length || 0);
            
            // Log raw data components separately (no combined format)
            console.log('🧪 [RAW_INVITATION_TEST] Raw components available for analysis');
            
            // Test InviteManager URL generation
            console.log('🧪 [RAW_INVITATION_TEST] Testing InviteManager URL generation...');
            const inviteUrl = await appModel.inviteManager.generateInvitationUrl();
            console.log('🧪 [RAW_INVITATION_TEST] InviteManager URL:', inviteUrl);
            
        } catch (error) {
            console.error('❌ [RAW_INVITATION_TEST] Test failed:', error);
        }
    };

    // Add initialization state diagnostic
    (global as any).checkInitState = () => {
        console.log('🔍 [INIT_CHECK] Checking initialization state...');
        
        try {
            const { ModelService } = require('../services/ModelService');
            const appModel = ModelService.getModel();
            
            console.log('📊 [INIT_CHECK] AppModel Status:');
            console.log('  - AppModel exists:', !!appModel);
            console.log('  - AppModel state:', appModel?.currentState || 'unknown');
            console.log('  - AppModel initialized:', appModel?.isInitialized || false);
            
            if (appModel) {
                console.log('📊 [INIT_CHECK] Component Status:');
                console.log('  - LeuteModel:', !!appModel.leuteModel);
                console.log('  - ChannelManager:', !!appModel.channelManager);
                console.log('  - TransportManager:', !!appModel.getTransportManager());
                console.log('  - InviteManager:', !!appModel.inviteManager);
                console.log('  - EveryoneGroup:', !!appModel.everyoneGroup);
                
                const transportManager = appModel.getTransportManager();
                if (transportManager) {
                    console.log('📊 [INIT_CHECK] TransportManager Status:');
                    const { TransportType } = require('../types/transport');
                    const commServerTransport = transportManager.getTransport(TransportType.COMM_SERVER);
                    console.log('  - CommServer transport:', !!commServerTransport);
                    
                    if (commServerTransport) {
                        console.log('  - CommServer transport type:', typeof commServerTransport);
                        console.log('  - CommServer createInvitation method:', typeof commServerTransport.createInvitation);
                    }
                }
                
                if (appModel.inviteManager) {
                    console.log('📊 [INIT_CHECK] InviteManager Status:');
                    console.log('  - InviteManager state:', appModel.inviteManager.currentState || 'unknown');
                    console.log('  - generateInvitationUrl method:', typeof appModel.inviteManager.generateInvitationUrl);
                }
            }
            
        } catch (error) {
            console.error('❌ [INIT_CHECK] Check failed:', error);
        }
    };

    // Add quick invitation test
    (global as any).quickInviteTest = async () => {
        console.log('🚀 [QUICK_INVITE] Testing invitation generation...');
        
        try {
            const { ModelService } = await import('../services/ModelService');
            const appModel = ModelService.getModel();
            
            if (!appModel) {
                console.log('❌ [QUICK_INVITE] AppModel not available');
                return;
            }
            
            if (appModel.currentState !== 'Initialised') {
                console.log(`❌ [QUICK_INVITE] AppModel not initialized (state: ${appModel.currentState})`);
                return;
            }
            
            if (!appModel.inviteManager) {
                console.log('❌ [QUICK_INVITE] InviteManager not available');
                return;
            }
            
            console.log('🚀 [QUICK_INVITE] Generating invitation URL...');
            const inviteUrl = await appModel.inviteManager.generateInvitationUrl();
            
            console.log('✅ [QUICK_INVITE] Success!');
            console.log('  - URL length:', inviteUrl.length);
            console.log('  - URL preview:', inviteUrl.substring(0, 100) + '...');
            console.log('  - Contains edda.one:', inviteUrl.includes('edda.one'));
            console.log('  - Full URL:', inviteUrl);
            
            // Test clipboard
            const Clipboard = await import('expo-clipboard');
            await Clipboard.setStringAsync(inviteUrl);
            console.log('✅ [QUICK_INVITE] URL copied to clipboard');
            
        } catch (error) {
            console.error('❌ [QUICK_INVITE] Test failed:', error);
            console.error('❌ [QUICK_INVITE] Error details:', {
                name: error instanceof Error ? error.name : 'Unknown',
                message: error instanceof Error ? error.message : String(error),
                stack: error instanceof Error ? error.stack : undefined
            });
        }
    };

    // Add simple expo-clipboard test
    (global as any).testExpoClipboard = async () => {
        console.log('🧪 [EXPO_CLIPBOARD_TEST] Testing expo-clipboard functionality...');
        
        try {
            const Clipboard = await import('expo-clipboard');
            
            // Test 1: Simple string
            console.log('🧪 [EXPO_CLIPBOARD_TEST] Test 1: Writing simple string...');
            await Clipboard.setStringAsync('test123');
            
            const result1 = await Clipboard.getStringAsync();
            console.log('🧪 [EXPO_CLIPBOARD_TEST] Test 1 result:', result1);
            console.log('🧪 [EXPO_CLIPBOARD_TEST] Test 1 success:', result1 === 'test123');
            
            // Test 2: URL-like string
            console.log('🧪 [EXPO_CLIPBOARD_TEST] Test 2: Writing URL...');
            const testUrl = 'https://example.com/test?param=value';
            await Clipboard.setStringAsync(testUrl);
            
            const result2 = await Clipboard.getStringAsync();
            console.log('🧪 [EXPO_CLIPBOARD_TEST] Test 2 result:', result2);
            console.log('🧪 [EXPO_CLIPBOARD_TEST] Test 2 success:', result2 === testUrl);
            
            // Test 3: Empty string
            console.log('🧪 [EXPO_CLIPBOARD_TEST] Test 3: Writing empty string...');
            await Clipboard.setStringAsync('');
            
            const result3 = await Clipboard.getStringAsync();
            console.log('🧪 [EXPO_CLIPBOARD_TEST] Test 3 result:', result3);
            console.log('🧪 [EXPO_CLIPBOARD_TEST] Test 3 success:', result3 === '');
            
            console.log('🧪 [EXPO_CLIPBOARD_TEST] ✅ All tests completed');
            
        } catch (error) {
            console.error('🧪 [EXPO_CLIPBOARD_TEST] ❌ Error:', error);
        }
    };

    console.log('[DEBUG] ✅ Global debug functions added:');
    console.log('📡 [PROTOCOL] [ONE_MODELS_PROTOCOL]   - inspectPairing() - inspect ConnectionsModel configuration');
    console.log('📡 [PROTOCOL] [ONE_MODELS_PROTOCOL]   - await createTestInvitation() - create a test pairing invitation');
    console.log('📡 [PROTOCOL] [ONE_MODELS_PROTOCOL]   - await testPairingProtocol(url) - test pairing with invitation URL');
    console.log('📡 [PROTOCOL] [ONE_MODELS_PROTOCOL]   - await testLamaToEddaPairing() - test lama → edda invitation creation');
    console.log('📡 [PROTOCOL] [ONE_MODELS_PROTOCOL]   - await testBothPairingDirections() - comprehensive pairing test');
    console.log('📡 [PROTOCOL] [ONE_MODELS_PROTOCOL]   - inspectConnectionsModelAPI() - inspect actual ConnectionsModel API methods');
    console.log('📡 [PROTOCOL] [ONE_MODELS_PROTOCOL]   - tracePairingFlow() - detailed trace of pairing routing and state');
    console.log('🔍 [DIAGNOSTICS]                      - checkInitState() - check component initialization status');
    console.log('🚀 [QUICK_TEST]                       - await quickInviteTest() - quick invitation generation test');
    console.log('🧪 [RAW_TEST]                         - await testRawInvitation() - test raw invitation data');
    console.log('🧪 [CLIPBOARD_TEST]                     - await testClipboard() - test basic clipboard functionality');
    console.log('🧪 [EXPO_CLIPBOARD_TEST]                 - await testExpoClipboard() - test expo-clipboard functionality');
    
    // Add crypto diagnostic function
    (global as any).cryptoDiagnostic = async () => {
      console.log('🔬 [CRYPTO_DIAGNOSTIC] Starting comprehensive crypto system analysis...');
      
      try {
        const { getInstanceOwnerIdHash } = await import('@refinio/one.core/lib/instance');
        
        const personId = getInstanceOwnerIdHash();
        if (!personId) {
          console.log('❌ [CRYPTO_DIAGNOSTIC] No person ID available - not logged in');
          return;
        }
        
        // Import and call the diagnostic function directly from initialization module
        const initModule = await import('../initialization');
        if ('diagnosticCryptoKeyCreation' in initModule) {
          await (initModule as any).diagnosticCryptoKeyCreation(personId);
        } else {
          console.log('❌ [CRYPTO_DIAGNOSTIC] Diagnostic function not available in initialization module');
        }
        
      } catch (error) {
        console.error('❌ [CRYPTO_DIAGNOSTIC] Failed to run crypto diagnostic:', error);
      }
    };
    
  } catch (e) {
    console.warn('[DEBUG] Could not add global debug functions:', e);
  }
}

/**
 * Subscribe to one.models MessageBus to capture internal debug messages
 */
export async function subscribeToMessageBus(): Promise<void> {
  try {
    // Import the MessageBus creation function
    const { createMessageBus } = await import('@refinio/one.core/lib/message-bus.js');
    
    // Create a MessageBus instance to listen to messages
    const MessageBus = createMessageBus('lama-debug-subscriber');
    
    // Subscribe to all relevant message types that one.models sends
    const messageTypes = ['log', 'debug', 'info', 'warn', 'error', 'alert'];
    
    messageTypes.forEach(type => {
      MessageBus.on(type, (source: string, ...messages: any[]) => {
        const messageText = messages.join(' ');
        
        // Filter for connection, pairing, and protocol-related messages
        if (source.includes('chum') || 
            source.includes('pairing') || 
            source.includes('communication') ||
            source.includes('ConnectionsModel') ||
            source.includes('LeuteConnectionsModule') ||
            source.includes('CommunicationServer') ||
            source.includes('NetworkPlugin') ||
            // ENHANCED: Add more specific handover and spare connection patterns
            source.includes('CommunicationServerListener') ||
            source.includes('IncomingWebsocketRouteCommServer') ||
            source.includes('ConnectionRouteManager') ||
            source.includes('IncomingConnectionManager') ||
            source.includes('WebSocketRoute') ||
            messageText.includes('communication_request') ||
            messageText.includes('communication_ready') ||
            messageText.includes('connection_handover') ||
            messageText.includes('pairing') ||
            messageText.includes('authentication_token') ||
            messageText.includes('onUnknownConnection') ||
            messageText.includes('onKnownConnection') ||
            // ENHANCED: Add spare connection and routing patterns
            messageText.includes('spareConnection') ||
            messageText.includes('spare connection') ||
            messageText.includes('addSpareConnection') ||
            messageText.includes('removeSpareConnection') ||
            messageText.includes('acceptConnection') ||
            messageText.includes('acceptConnectionViaCatchAll') ||
            messageText.includes('onConnectionViaCatchAll') ||
            messageText.includes('routing') ||
            messageText.includes('route') ||
            messageText.includes('emitting connection') ||
            messageText.includes('connection available') ||
            messageText.includes('connection ready')) {
          
          console.log(`🔥 [ONE_MODELS_BUS_${type.toUpperCase()}] ${source}:`, ...messages);
        }
      });
    });
    
    console.log('🔥 [MESSAGE_BUS] Enhanced subscription active - listening for handover and spare connection events');
    
  } catch (error) {
    console.warn('[MESSAGE_BUS] Could not subscribe to one.models MessageBus:', error);
  }
}

/**
 * Deep inspection of ConnectionsModel internal state
 */
export function inspectConnectionsModelInternals() {
    console.log('🔍 [CONNECTIONS_INTERNAL] Deep inspection of ConnectionsModel internals...');
    
    try {
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        if (!appModel || appModel.state.currentState !== 'Initialised') {
            console.log('❌ [CONNECTIONS_INTERNAL] AppModel not ready');
            return;
        }

        const connectionsModel = appModel.connections;
        if (!connectionsModel) {
            console.log('❌ [CONNECTIONS_INTERNAL] No ConnectionsModel found');
            return;
        }

        console.log('📡 [CONNECTIONS_INTERNAL] ConnectionsModel found, inspecting...');
        
        // 1. Check basic state
        console.log('\n--- ConnectionsModel Basic State ---');
        console.log('  - Type:', typeof connectionsModel);
        console.log('  - Constructor:', connectionsModel.constructor?.name);
        console.log('  - Online state:', connectionsModel.isOnline?.());
        
        // 2. Check connections
        console.log('\n--- ConnectionsModel Connections ---');
        const connections = connectionsModel.connectionsInfo?.();
        console.log('  - Connections count:', connections?.length || 0);
        
        if (connections && connections.length > 0) {
            connections.forEach((conn: any, index: number) => {
                console.log(`  - Connection ${index + 1}:`);
                console.log(`    - ID: ${conn.id}`);
                console.log(`    - State: ${conn.state}`);
                console.log(`    - Chum state: ${conn.chum?.state || 'no chum'}`);
                console.log(`    - Person ID: ${conn.personId || 'none'}`);
                console.log(`    - Instance ID: ${conn.instanceId || 'none'}`);
            });
        }
        
        // 3. Check pairing system
        console.log('\n--- ConnectionsModel Pairing System ---');
        console.log('  - Has pairing:', !!connectionsModel.pairing);
        
        if (connectionsModel.pairing) {
            console.log('  - Pairing type:', typeof connectionsModel.pairing);
            console.log('  - Pairing methods:', Object.keys(connectionsModel.pairing));
            
            // Check pairing manager
            if (connectionsModel.pairing.pairingManager) {
                console.log('  - Has pairingManager:', true);
                console.log('  - PairingManager type:', typeof connectionsModel.pairing.pairingManager);
                
                // Check active invitations
                try {
                    const invitations = connectionsModel.pairing.pairingManager.getActiveInvitations?.();
                    console.log('  - Active invitations:', invitations?.length || 0);
                    
                    if (invitations && invitations.length > 0) {
                        invitations.forEach((inv: any, index: number) => {
                            console.log(`    - Invitation ${index + 1}:`);
                            console.log(`      - Token: ${inv.token?.substring(0, 8)}...`);
                            console.log(`      - Expires: ${inv.expiresAt}`);
                            console.log(`      - State: ${inv.state}`);
                        });
                    }
                } catch (e: any) {
                    console.log('  - Could not get active invitations:', e.message);
                }
            }
        }
        
        // 4. Check internal network plugin
        console.log('\n--- ConnectionsModel NetworkPlugin ---');
        if (connectionsModel.networkPlugin) {
            console.log('  - Has networkPlugin:', true);
            console.log('  - Plugin type:', typeof connectionsModel.networkPlugin);
            console.log('  - Plugin methods:', Object.keys(connectionsModel.networkPlugin));
            
            // Check if it has connections
            if (connectionsModel.networkPlugin.connections) {
                console.log('  - NetworkPlugin connections:', connectionsModel.networkPlugin.connections.size || 0);
            }
        } else {
            console.log('  - No networkPlugin found');
        }
        
        // 5. Check CommServer connections (ConnectionsModel IS the CommServer implementation)
        console.log('\n--- CommServer Connections (via ConnectionsModel) ---');
        try {
            // ConnectionsModel IS the CommServer implementation
            const connections = connectionsModel.connectionsInfo();
            console.log('  - CommServer connections (via ConnectionsModel):', connections?.length || 0);
            
            if (connections && Array.isArray(connections) && connections.length > 0) {
                connections.forEach((conn: any, index: number) => {
                    console.log(`    - CommServer Connection ${index + 1}:`);
                    console.log(`      - ID: ${conn.connection?.id || conn.id}`);
                    console.log(`      - State: ${conn.connection?.state?.currentState || conn.state}`);
                    console.log(`      - Protocol: ${conn.protocol || 'unknown'}`);
                    console.log(`      - Role: ${conn.role || 'unknown'}`);
                });
            }
        } catch (e: any) {
            console.log('  - Could not get CommServer connections:', e.message);
        }
        
        // 6. Check transport architecture
        console.log('\n--- Transport Architecture ---');
        try {
            const { getAppModelInstance } = require('../models/AppModel');
            const appModel = getAppModelInstance();
            if (appModel && appModel.transportManager) {
                console.log('  - TransportManager status:', appModel.transportManager.status);
                
                const transports = appModel.transportManager.getRegisteredTransports();
                console.log('  - Registered transports:', transports.map((t: any) => t.type));
                
                // Check CommServerTransport specifically
                const commServerTransport = transports.find((t: any) => t.type === 'comm_server');
                if (commServerTransport) {
                    console.log('  - CommServerTransport found:');
                    console.log(`    - Status: ${commServerTransport.status}`);
                    console.log(`    - Online: ${commServerTransport.isOnline}`);
                    console.log(`    - Has ConnectionsModel: ${!!commServerTransport.getConnectionsModel()}`);
                }
            } else {
                console.log('  - No TransportManager found');
            }
        } catch (e: any) {
            console.log('  - Could not access Transport architecture:', e.message);
        }
        
        // 6. Check event listeners
        console.log('\n--- ConnectionsModel Event Listeners ---');
        const eventProps = ['onConnectionsChange', 'onOnlineStateChanged', 'onConnectionClosed'];
        eventProps.forEach(prop => {
            if (connectionsModel[prop]) {
                console.log(`  - Has ${prop}:`, true);
                console.log(`  - ${prop} listeners:`, connectionsModel[prop].listeners?.length || 'unknown');
            } else {
                console.log(`  - Has ${prop}:`, false);
            }
        });
        
        console.log('\n✅ [CONNECTIONS_INTERNAL] Deep inspection completed');
        
    } catch (error) {
        console.error('❌ [CONNECTIONS_INTERNAL] Error during inspection:', error);
    }
}

/**
 * Inspect the actual ConnectionsModel API to see what methods are available
 */
export function inspectConnectionsModelAPI() {
    console.log('🔍 [API_INSPECT] Inspecting ConnectionsModel API...');
    
    try {
        const { getAppModelInstance } = require('../models/AppModel');
        const appModel = getAppModelInstance();
        if (!appModel) {
            console.log('❌ [API_INSPECT] AppModel not available');
            return;
        }

        const connectionsModel = appModel.connections;
        if (!connectionsModel) {
            console.log('❌ [API_INSPECT] No ConnectionsModel found');
            return;
        }

        console.log('📡 [API_INSPECT] ConnectionsModel found, inspecting API...');
        
        // Inspect top-level ConnectionsModel methods
        console.log('🔍 [API_INSPECT] ConnectionsModel methods:');
        const connectionsMethods = Object.getOwnPropertyNames(connectionsModel).filter(name => 
            typeof connectionsModel[name] === 'function'
        );
        console.log('  - Methods:', connectionsMethods);
        
        // Inspect ConnectionsModel properties
        console.log('🔍 [API_INSPECT] ConnectionsModel properties:');
        const connectionsProps = Object.getOwnPropertyNames(connectionsModel).filter(name => 
            typeof connectionsModel[name] !== 'function'
        );
        console.log('  - Properties:', connectionsProps);
        
        // Inspect pairing object if it exists
        if (connectionsModel.pairing) {
            console.log('🔍 [API_INSPECT] ConnectionsModel.pairing methods:');
            const pairingMethods = Object.getOwnPropertyNames(connectionsModel.pairing).filter(name => 
                typeof connectionsModel.pairing[name] === 'function'
            );
            console.log('  - Pairing methods:', pairingMethods);
            
            console.log('🔍 [API_INSPECT] ConnectionsModel.pairing properties:');
            const pairingProps = Object.getOwnPropertyNames(connectionsModel.pairing).filter(name => 
                typeof connectionsModel.pairing[name] !== 'function'
            );
            console.log('  - Pairing properties:', pairingProps);
            
            // Check if pairing has pairingManager
            if (connectionsModel.pairing.pairingManager) {
                console.log('🔍 [API_INSPECT] PairingManager methods:');
                const pairingManagerMethods = Object.getOwnPropertyNames(connectionsModel.pairing.pairingManager).filter(name => 
                    typeof connectionsModel.pairing.pairingManager[name] === 'function'
                );
                console.log('  - PairingManager methods:', pairingManagerMethods);
                
                console.log('🔍 [API_INSPECT] PairingManager properties:');
                const pairingManagerProps = Object.getOwnPropertyNames(connectionsModel.pairing.pairingManager).filter(name => 
                    typeof connectionsModel.pairing.pairingManager[name] !== 'function'
                );
                console.log('  - PairingManager properties:', pairingManagerProps);
                
                // Check activeInvitations
                if (connectionsModel.pairing.pairingManager.activeInvitations) {
                    console.log('🔍 [API_INSPECT] ActiveInvitations:');
                    console.log('  - Type:', typeof connectionsModel.pairing.pairingManager.activeInvitations);
                    console.log('  - Size:', connectionsModel.pairing.pairingManager.activeInvitations.size);
                }
            }
        }
        
        // Check prototype methods
        console.log('🔍 [API_INSPECT] ConnectionsModel prototype methods:');
        const prototypeMethods = Object.getOwnPropertyNames(Object.getPrototypeOf(connectionsModel)).filter(name => 
            typeof connectionsModel[name] === 'function' && name !== 'constructor'
        );
        console.log('  - Prototype methods:', prototypeMethods);
        
        console.log('✅ [API_INSPECT] API inspection completed');
        
    } catch (error: any) {
        console.log('❌ [API_INSPECT] Inspection failed:', error.message);
    }
}

// Global flag to prevent double-interception
let messageBusInterceptionSetup = false;

/**
 * CRITICAL: Force one.models MessageBus logs to be visible
 * The issue is that one.models uses MessageBus.send('log', ...) internally
 * but these logs are not appearing in our console
 */
export function forceOneModelsLogging(): void {
  if (messageBusInterceptionSetup) {
    console.log('🔧 [ONE_MODELS_LOGGING] MessageBus interception already set up, skipping...');
    return;
  }
  
  console.log('🔧 [ONE_MODELS_LOGGING] Forcing one.models internal logging to be visible...');
  
  try {
    // Try to access the createMessageBus from one.core
    const { createMessageBus } = require('@refinio/one.core/lib/message-bus.js');
    
    if (createMessageBus && typeof createMessageBus === 'function') {
      console.log('✅ [ONE_MODELS_LOGGING] createMessageBus found, setting up global interception...');
      
      // Create a global message bus interceptor
      const originalCreateMessageBus = createMessageBus;
      
      // Override createMessageBus to intercept all message buses
      require('@refinio/one.core/lib/message-bus.js').createMessageBus = function(name) {
        const messageBus = originalCreateMessageBus(name);
        
        // Intercept the send method
        const originalSend = messageBus.send;
        messageBus.send = function(type, ...args) {
          // Log all one.models internal messages with enhanced routing debug
            if (type === 'log') {
            // Enhanced routing debug for critical routing decisions
            if (name === 'LeuteConnectionsModule' || name === 'IncomingConnectionManager' || name === 'ConnectionRouteManager') {
              console.log(`🔥 [ONE_MODELS_ROUTING] [${name}]`, ...args);
            } else {
              console.log(`🔥 [ONE_MODELS_INTERNAL] [${name}]`, ...args);
            }
            } else if (type === 'debug') {
            // Enhanced routing debug for critical routing decisions
            if (name === 'LeuteConnectionsModule' || name === 'IncomingConnectionManager' || name === 'ConnectionRouteManager') {
              console.log(`🐛 [ONE_MODELS_ROUTING_DEBUG] [${name}]`, ...args);
            } else {
              console.log(`🐛 [ONE_MODELS_DEBUG] [${name}]`, ...args);
            }
          }
          
          // Call the original method
          return originalSend.call(this, type, ...args);
        };
        
        return messageBus;
      };
      
      messageBusInterceptionSetup = true;
      console.log('✅ [ONE_MODELS_LOGGING] Global MessageBus interception set up successfully');
    } else {
      console.log('❌ [ONE_MODELS_LOGGING] createMessageBus not found or not a function');
    }
  } catch (error) {
    console.log('❌ [ONE_MODELS_LOGGING] Error setting up MessageBus interception:', error);
  }
}

/**
 * Enhanced debug function to trace pairing flow in detail
 */
export function tracePairingFlow() {
  console.log('🔍 [PAIRING_TRACE] Starting detailed pairing flow trace...');
  
  try {
    const { getAppModelInstance } = require('../models/AppModel');
    const appModel = getAppModelInstance();
    if (!appModel) {
      console.log('❌ [PAIRING_TRACE] AppModel not available');
      return;
    }

    const connectionsModel = appModel.connections;
    if (!connectionsModel) {
      console.log('❌ [PAIRING_TRACE] No ConnectionsModel found');
      return;
    }

    // Check current routing configuration
    console.log('🔍 [PAIRING_TRACE] Checking routing configuration...');
    if (connectionsModel.leuteConnectionsModule) {
      console.log('  - LeuteConnectionsModule exists:', !!connectionsModel.leuteConnectionsModule);
      
      if (connectionsModel.leuteConnectionsModule.connectionRouteManager) {
        console.log('  - ConnectionRouteManager exists:', !!connectionsModel.leuteConnectionsModule.connectionRouteManager);
        
        // Check route groups
        if (connectionsModel.leuteConnectionsModule.connectionRouteManager.incomingRoutes) {
          console.log('  - Incoming routes:', Object.keys(connectionsModel.leuteConnectionsModule.connectionRouteManager.incomingRoutes));
        }
        
        if (connectionsModel.leuteConnectionsModule.connectionRouteManager.outgoingRoutes) {
          console.log('  - Outgoing routes:', Object.keys(connectionsModel.leuteConnectionsModule.connectionRouteManager.outgoingRoutes));
        }
      }
    }
    
    // Check pairing manager state
    console.log('🔍 [PAIRING_TRACE] Checking pairing manager state...');
    if (connectionsModel.pairing) {
      console.log('  - Pairing manager exists:', !!connectionsModel.pairing);
      
      if (connectionsModel.pairing.activeInvitations) {
        console.log('  - Active invitations count:', connectionsModel.pairing.activeInvitations.size);
        
        // Log active invitations
        for (const [token, invitation] of connectionsModel.pairing.activeInvitations) {
          console.log(`    - Token: ${token.substring(0, 10)}...`);
          console.log(`    - Public Key: ${invitation.publicKey?.substring(0, 10)}...`);
          console.log(`    - Expires: ${invitation.expirationTime}`);
        }
      }
    }
    
    // Check connection info
    console.log('🔍 [PAIRING_TRACE] Checking current connections...');
    const connections = connectionsModel.connectionsInfo();
    console.log('  - Total connections:', connections.length);
    
    connections.forEach((conn, index) => {
      console.log(`    Connection ${index + 1}:`);
      console.log(`      - ID: ${conn.id}`);
      console.log(`      - Connected: ${conn.isConnected}`);
      console.log(`      - Protocol: ${conn.protocolName}`);
      console.log(`      - Remote Person: ${conn.remotePersonId?.substring(0, 10)}...`);
    });
    
    console.log('✅ [PAIRING_TRACE] Pairing flow trace completed');
    
  } catch (error: any) {
    console.log('❌ [PAIRING_TRACE] Trace failed:', error.message);
  }
}

// Note: forceOneModelsLogging() is called from setupDebugLogging() - no need to call it here 
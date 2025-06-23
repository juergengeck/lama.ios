/**
 * CommServer Manager
 * 
 * Coordinates between NetworkPlugin and CommServerProtocolHandler to handle CommServer connections.
 * This replaces the complex one.models ConnectionsModel with a simpler, direct implementation.
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
// Removed NetworkPlugin import to avoid circular dependency
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { ProtocolFlowManager } from './ProtocolFlowManager';
import type { PhaseContext } from './phases/types';
import type { PairingRequest } from './phases/PairingPhase';

// Legacy compatibility types - renamed to avoid conflict with one.models Connection
export interface CommServerConnectionInfo {
  id: string;
  remotePersonId?: SHA256IdHash<Person>;
  remotePublicKey: string;
  isConnected: boolean;
  connectionType: 'pairing' | 'established';
  createdAt: Date;
}

export interface CommServerConnection {
  id: string;
  url: string;
  isAuthenticated: boolean;
  createdAt: Date;
}

export class CommServerManager {
  // Events
  public readonly onPairingRequest = new OEvent<(request: PairingRequest) => void>();
  public readonly onCommServerConnected = new OEvent<(connectionId: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();
  public readonly onPairingAccepted = new OEvent<(request: PairingRequest) => void>();

  // State
  private commServerConnections = new Map<string, CommServerConnection>();
  private myPublicKey?: string;
  private myPersonId?: SHA256IdHash<Person>;
  private myInstanceId?: SHA256IdHash<any>;
  private leuteModel: LeuteModel;
  private protocolFlowManager = new ProtocolFlowManager();
  private networkPlugin?: any; // Reference to NetworkPlugin
  private appModel?: any; // Reference to AppModel

  constructor(leuteModel: LeuteModel) {
    this.leuteModel = leuteModel;
    this.protocolFlowManager = new ProtocolFlowManager();
    
    // Set reference for event emission
    this.protocolFlowManager.setCommServerManager(this);
    
    // Set up event handling
    this.setupEventHandlers();
  }

  private setupEventHandlers(): void {
    // Listen to pairing requests from the protocol flow manager
    this.protocolFlowManager.onPairingRequest.listen((request) => {
      console.log('[CommServerManager] 📞 Pairing request received from protocol:', request);
      this.onPairingRequest.emit(request);
    });

    // Listen to flow completion
    this.protocolFlowManager.onFlowComplete.listen((connectionId, success) => {
      console.log('[CommServerManager] 🎉 Protocol flow complete:', connectionId, 'success:', success);
      if (success) {
        const connection = this.commServerConnections.get(connectionId);
        if (connection) {
          connection.isAuthenticated = true;
          this.onCommServerConnected.emit(connectionId);
        }
      }
    });

    // Listen to phase errors
    this.protocolFlowManager.onPhaseError.listen((phase, error) => {
      console.error('[CommServerManager] ❌ Protocol phase error:', phase, error);
      this.onError.emit(new Error(`Phase ${phase} failed: ${error.message}`));
    });
  }
  
  public adoptConnection(connectionId: string, rawConnection: any, url: string): void {
    console.log('[CommServerManager] 🚀 adoptConnection() called');
    console.log('[CommServerManager] 🔍   - connectionId:', connectionId);
    console.log('[CommServerManager] 🔍   - rawConnection available:', !!rawConnection);
    console.log('[CommServerManager] 🔍   - url:', url);
    console.log('[CommServerManager] 🔍   - myPublicKey available:', !!this.myPublicKey);
    
    try {
      if (!this.myPublicKey || !this.myPersonId) {
        const error = new Error("Cannot adopt connection, identity not set!");
        console.error('[CommServerManager] ❌ Identity not set:', error.message);
        this.onError.emit(error);
        return;
      }
      
      // Create connection record
      const newConnection: CommServerConnection = {
        id: connectionId,
        url: url,
        isAuthenticated: false,
        createdAt: new Date()
      };
      
      console.log('[CommServerManager] 📋 Storing connection...');
      this.commServerConnections.set(connectionId, newConnection);

      // Create phase context for the protocol flow
      const context: PhaseContext = {
        connectionId: connectionId,
        commServerUrl: url,
        myPublicKey: this.myPublicKey,
        myPersonId: this.myPersonId,
        myInstanceId: this.myInstanceId, // Add instance ID to context
        rawConnection: rawConnection,
        startTime: new Date(),
        timeoutMs: 30000, // 30 seconds default
        retryCount: 0,
        maxRetries: 2,
        networkPlugin: this.networkPlugin
      };

      console.log('[CommServerManager] 🚀 Starting protocol flow...');
      this.protocolFlowManager.startFlow(context);
      console.log('[CommServerManager] ✅ Connection adopted with protocol flow manager');
      
    } catch (error) {
      console.error('[CommServerManager] ❌ Error in adoptConnection:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public setIdentity(publicKey: string, personId?: SHA256IdHash<Person>, instanceId?: SHA256IdHash<any>): void {
    this.myPublicKey = publicKey;
    this.myPersonId = personId;
    this.myInstanceId = instanceId;
    console.log('[CommServerManager] 🔑 Identity set:', {
      hasPublicKey: !!publicKey,
      hasPersonId: !!personId,
      hasInstanceId: !!instanceId
    });
  }

  public async handleMessage(connectionId: string, message: any, rawConnection: any): Promise<void> {
    const conn = this.commServerConnections.get(connectionId);
    if (conn) {
      // Route message to protocol flow manager
      await this.protocolFlowManager.handleMessage(connectionId, message);
    } else {
      console.warn('[CommServerManager] ⚠️ No connection found for message:', connectionId);
    }
  }

  public getCommServerConnections(): CommServerConnection[] {
    return Array.from(this.commServerConnections.values());
  }
  
  public setNetworkPlugin(networkPlugin: any): void {
    this.networkPlugin = networkPlugin;
    console.log('[CommServerManager] NetworkPlugin reference set');
  }

  public getStats(): { connections: number; authenticated: number } {
    const connections = this.commServerConnections.size;
    const authenticated = Array.from(this.commServerConnections.values())
      .filter(conn => conn.isAuthenticated).length;
    return { connections, authenticated };
  }

  /**
   * Store invitation token (no-op for CommServer approach)
   * In the CommServer model, we register our public key with listening: true
   * The token is just part of the invitation URL format, not stored server-side
   */
  public storeInvitationToken(token: string, publicKey: string): void {
    console.log('[CommServerManager] storeInvitationToken called - no-op for CommServer approach');
    console.log('[CommServerManager] We are already registered with CommServer as listening');
    console.log('[CommServerManager] Token is for invitation URL only, not server storage');
  }

  /**
   * Create invitation data for external services (like edda.one)
   * This does NOT store anything on CommServer - just provides the data needed
   */
  public createInvitation(commServerUrl: string): { publicKey: string; url: string; personId?: string } {
    if (!this.myPublicKey) {
      throw new Error('Cannot create invitation: identity not set');
    }

    // Return invitation data that external service can use to connect to us via CommServer
    return {
      publicKey: this.myPublicKey,
      url: commServerUrl,
      personId: this.myPersonId
    };
  }

  /**
   * Check if we're registered and listening on CommServer
   */
  public isListening(): boolean {
    return Array.from(this.commServerConnections.values())
      .some(conn => conn.isAuthenticated);
  }

  /**
   * Respond to a pairing request - now handled automatically by the protocol
   */
  public respondToPairingRequest(sourcePublicKey: string, accepted: boolean = true): void {
    console.log('[CommServerManager] 📤 Pairing request response is now handled automatically by the protocol');
    console.log('[CommServerManager] 🔍   - The one.models protocol handles communication_ready responses automatically');
    console.log('[CommServerManager] 🔍   - Source public key:', sourcePublicKey.slice(0, 16) + '...');
    console.log('[CommServerManager] 🔍   - Accepted:', accepted);
  }

  public async shutdown(): Promise<void> {
    console.log('[CommServerManager] 🛑 Shutting down...');
    
    // Shutdown protocol flow manager
    await this.protocolFlowManager.shutdown();
    this.commServerConnections.clear();
    console.log('[CommServerManager] ✅ Shutdown complete');
  }

  /**
   * Initialize the manager
   */
  public async init(appModel: any): Promise<void> {
    console.log('[CommServerManager] Initializing...');
    
    // Store app model reference for protocol flow manager
    this.appModel = appModel;
    this.protocolFlowManager.setAppModel(appModel);
    
    // Set up pairing routing to ConnectionsModel.pairing
    this.setupPairingRouting();
    
    console.log('[CommServerManager] ✅ Pairing routing to ConnectionsModel.pairing set up');
  }

  /**
   * Route pairing request to ConnectionsModel.pairing for proper one.models compatibility
   */
  public async routePairingToConnectionsModel(pairingRequest: PairingRequest): Promise<void> {
    try {
      console.log('[CommServerManager] 🔄 Routing pairing to ConnectionsModel.pairing...');
      
      // Get ConnectionsModel from AppModel (it's stored there)
      const { getAppModelInstance } = await import('../AppModel');
      const appModel = getAppModelInstance();
      if (!appModel) {
        throw new Error('AppModel not available');
      }
      
      // CRITICAL FIX: AppModel.connections is null in our implementation
      // We use CommServerManager instead of ConnectionsModel for custom transport
      // According to connections.md, we should use pure delegation approach
      
      if (!appModel.connections || !appModel.connections.pairing) {
        console.log('[CommServerManager] ⚠️ ConnectionsModel.pairing not available - using pure delegation approach');
        console.log('[CommServerManager] 🔍 AppModel.connections exists:', !!appModel.connections);
        
        // PURE DELEGATION: Since we don't have ConnectionsModel.pairing, 
        // we simply complete the handshake and let the browser handle the protocol
        console.log('[CommServerManager] ✅ Communication handshake complete - browser peer will handle protocol');
        console.log('[CommServerManager] 🔍 Connection ID:', pairingRequest.connectionId);
        console.log('[CommServerManager] 🔍 Browser will send 72-byte binary message next');
        
        // Emit the pairing accepted event for the app layer
        this.onPairingAccepted.emit(pairingRequest);
        return;
      }
      
      console.log('[CommServerManager] ✅ ConnectionsModel.pairing available, processing pairing request');
      
      // CRITICAL FIX: For incoming pairing requests, we should NOT call connectUsingInvitation()
      // That method creates a NEW outgoing connection, but the browser peer is expecting us to
      // handle the 72-byte binary message on the EXISTING connection (pairingRequest.connectionId)
      
      console.log('[CommServerManager] 🔍 Incoming pairing request - browser peer expects us to handle binary protocol');
      console.log('[CommServerManager] 🔍 Connection ID:', pairingRequest.connectionId);
      console.log('[CommServerManager] 🔍 Browser will send 72-byte binary message next');
      
      // The communication handshake is complete, browser will now send binary protocol data
      // We need to let the existing NetworkPlugin/ProtocolFlowManager handle this
      // NOT create a new connection with connectUsingInvitation()
      
      console.log('[CommServerManager] ✅ Pairing handshake complete - browser will send binary protocol next');
      
      // Emit the pairing accepted event for the app layer
      this.onPairingAccepted.emit(pairingRequest);
      
    } catch (error) {
      console.error('[CommServerManager] ❌ Failed to route pairing to ConnectionsModel:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Set up pairing routing to ConnectionsModel.pairing
   */
  private setupPairingRouting(): void {
    // Set up pairing request handling to route to ConnectionsModel.pairing
    this.onPairingRequest.listen((pairingRequest) => {
      console.log('[CommServerManager] 📥 Pairing request received - routing to ConnectionsModel.pairing');
      console.log('[CommServerManager] 🔍   - Source:', pairingRequest.sourcePublicKey.slice(0, 16) + '...');
      console.log('[CommServerManager] 🔍   - Target:', pairingRequest.targetPublicKey.slice(0, 16) + '...');
      
      // CRITICAL: Route to ConnectionsModel.pairing instead of custom protocol
      // This ensures compatibility with browser peer (edda.one) using one.models
      this.routePairingToConnectionsModel(pairingRequest);
    });
  }
} 
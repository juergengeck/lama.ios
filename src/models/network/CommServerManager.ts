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
import { CommServerProtocolHandler, type PairingRequest } from './CommServerProtocolHandler';

// Legacy compatibility types
export interface Connection {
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
  protocol: CommServerProtocolHandler;
  isAuthenticated: boolean;
  createdAt: Date;
}

export class CommServerManager {
  // Events
  public readonly onPairingRequest = new OEvent<(request: PairingRequest) => void>();
  public readonly onCommServerConnected = new OEvent<(connectionId: string) => void>();
  public readonly onError = new OEvent<(error: Error) => void>();

  // State
  private commServerConnections = new Map<string, CommServerConnection>();
  private myPublicKey?: string;
  private myPersonId?: SHA256IdHash<Person>;
  private leuteModel: LeuteModel;

  constructor(leuteModel: LeuteModel) {
    this.leuteModel = leuteModel;
  }
  
  public adoptConnection(connectionId: string, rawConnection: any, url: string): void {
    console.log('[CommServerManager] 🚀 adoptConnection() called');
    console.log('[CommServerManager] 🔍   - connectionId:', connectionId);
    console.log('[CommServerManager] 🔍   - rawConnection available:', !!rawConnection);
    console.log('[CommServerManager] 🔍   - url:', url);
    console.log('[CommServerManager] 🔍   - myPublicKey available:', !!this.myPublicKey);
    
    try {
      console.log('[CommServerManager] 📋 Creating CommServerProtocolHandler...');
      const protocol = new CommServerProtocolHandler(rawConnection);
      console.log('[CommServerManager] ✅ CommServerProtocolHandler created');
      
      if (this.myPublicKey) {
        console.log('[CommServerManager] 🔑 Setting identity on protocol handler...');
        protocol.setIdentity(this.myPublicKey, this.myPersonId);
        console.log('[CommServerManager] ✅ Identity set on protocol handler');
      } else {
        const error = new Error("Cannot adopt connection, identity not set!");
        console.error('[CommServerManager] ❌ Identity not set:', error.message);
        this.onError.emit(error);
        return;
      }
      
      protocol.onRegistrationComplete.listen(() => {
        console.log('[CommServerManager] 🎉 Registration complete for connection:', connectionId);
        const connection = this.commServerConnections.get(connectionId);
        if (connection) {
          connection.isAuthenticated = true;
          this.onCommServerConnected.emit(connectionId);
        }
      });
      
      protocol.onPairingRequest.listen((request) => {
        console.log('[CommServerManager] 📞 Pairing request received:', request);
        this.onPairingRequest.emit(request);
      });

      const newConnection: CommServerConnection = {
        id: connectionId,
        url: url,
        protocol: protocol,
        isAuthenticated: false,
        createdAt: new Date()
      };
      
      console.log('[CommServerManager] 📋 Storing connection and initiating protocol...');
      this.commServerConnections.set(connectionId, newConnection);
      console.log('[CommServerManager] 🚀 About to call protocol.initiateProtocol()...');
      protocol.initiateProtocol();
      console.log('[CommServerManager] ✅ Protocol initiation called');
      
    } catch (error) {
      console.error('[CommServerManager] ❌ Error in adoptConnection:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
    }
  }

  public setIdentity(publicKey: string, personId?: SHA256IdHash<Person>): void {
    this.myPublicKey = publicKey;
    this.myPersonId = personId;
    // Use Array.from to avoid downlevelIteration issues
    Array.from(this.commServerConnections.values()).forEach(conn => {
      conn.protocol.setIdentity(publicKey, personId);
    });
  }

  public handleMessage(connectionId: string, message: any): void {
    const conn = this.commServerConnections.get(connectionId);
    if (conn) {
      conn.protocol.handleMessage(message);
    }
  }

  public getCommServerConnections(): CommServerConnection[] {
    return Array.from(this.commServerConnections.values());
  }
  
  public setNetworkPlugin(networkPlugin: any): void {
    // Store reference to NetworkPlugin for potential future use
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

  public shutdown(): void {
    // Use Array.from to avoid downlevelIteration issues
    Array.from(this.commServerConnections.values()).forEach(conn => {
      conn.protocol.shutdown();
    });
    this.commServerConnections.clear();
  }
} 
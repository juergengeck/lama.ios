/**
 * LeuteConnectService
 * 
 * Service to handle connections to leute.one server
 * This implementation follows the patterns used in one.leute
 */

import { ModelService } from './ModelService';
import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person, Instance } from '@refinio/one.core/lib/recipes.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import type { ConnectionInfo } from '@refinio/one.models/lib/misc/ConnectionEstablishment/LeuteConnectionsModule.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { getPairingService } from './PairingService';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import type { AppModel } from '../models/AppModel';
import { getInstanceIdHash, getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';
import { createAccess } from '@refinio/one.core/lib/access.js';
import { SET_ACCESS_MODE } from '@refinio/one.core/lib/storage-base-common.js';

// Default server URLs
const DEFAULT_PROD_SERVER = 'wss://comm10.dev.refinio.one';
const DEFAULT_DEV_SERVER = 'ws://localhost:8080';

export class LeuteConnectService {
  private static _instance: LeuteConnectService | null = null;
  private _appModel: AppModel;
  private _connectionState: boolean = false;
  private _connectionTimestamp: number = 0;
  private _reconnecting: boolean = false;
  private _connectionToken: string | null = null;
  private _connectionsEnabled: boolean = true;
  private _commServerUrl: string = DEFAULT_PROD_SERVER;
  
  // Events
  public readonly onConnectionStateChanged = new OEvent<(isConnected: boolean) => void>();
  public readonly onConnectionError = new OEvent<(error: Error) => void>();
  public readonly onConnectionsChanged = new OEvent<(connections: ConnectionInfo[]) => void>();
  public readonly onPairingSuccess = new OEvent<(remotePersonId: SHA256IdHash<Person>) => void>();
  
  // Cleanup functions
  private _cleanupListeners: Array<() => void> = [];
  
  /**
   * Private constructor - use getInstance() instead
   */
  private constructor() {
    this._appModel = ModelService.getModel()!;
    
    // Set up event listeners for ConnectionsModel
    this._setupConnectionListeners();
  }
  
  /**
   * Get the singleton instance
   */
  public static getInstance(): LeuteConnectService {
    if (!LeuteConnectService._instance) {
      LeuteConnectService._instance = new LeuteConnectService();
    }
    return LeuteConnectService._instance;
  }
  
  /**
   * Get the server URL
   */
  public get serverUrl(): string {
    return this._commServerUrl;
  }
  
  /**
   * Set the server URL
   */
  public set serverUrl(url: string) {
    if (url !== this._commServerUrl) {
      this._commServerUrl = url;
      console.log(`[LeuteConnectService] Server URL updated to: ${this._commServerUrl}`);
    }
  }
  
  /**
   * Verify connection state and correct inconsistencies
   */
  private _verifyConnectionState(): void {
    try {
      const modelState = this._appModel.connections.onlineState;
      
      // Check if states are inconsistent
      if (modelState !== this._connectionState) {
        console.log(`[LeuteConnectService] Correcting state inconsistency: internal=${this._connectionState}, model=${modelState}`);
        
        // Update internal state
        this._connectionState = modelState;
        
        // Emit event for state change
        this.onConnectionStateChanged.emit(modelState);
      }
      
      // Check active connections to validate online state
      const connections = this._appModel.connections.connectionsInfo();
      const activeConnections = connections.filter(conn => {
        return conn && typeof conn === 'object' && (conn as any).isConnected === true;
      }).length;
      
      console.log(`[LeuteConnectService] Connection verification: model=${modelState}, internal=${this._connectionState}, active=${activeConnections}`);
      
      // If we're online but have no active connections, this is a potential inconsistency
      // But don't correct it immediately as connections might be establishing
    } catch (error) {
      console.error('[LeuteConnectService] Error verifying connection state:', error);
    }
  }
  
  /**
   * Disconnect from leute.one service
   */
  public async disconnect(): Promise<void> {
    try {
      console.log('[LeuteConnectService] Disconnecting from leute.one service...');
      
      // Disconnect by disabling all connections
      await this._appModel.connections.disableAllConnections();
      
      // Reset connection state
      this._connectionState = false;
      this._connectionTimestamp = 0;
      this._connectionToken = null;
      
      // Emit event for others to react to the state change
      this.onConnectionStateChanged.emit(false);
      
      console.log('[LeuteConnectService] Disconnected from leute.one service');
    } catch (error) {
      console.error('[LeuteConnectService] Error disconnecting from leute.one service:', error);
      
      // Force reset connection state even if disconnect failed
      this._connectionState = false;
      this.onConnectionStateChanged.emit(false);
    }
  }
  
  /**
   * Enable connections (allow new routes)
   */
  public enableConnections(): void {
    const connectionsModel = ModelService.getModel()?.connections;
    if (connectionsModel) {
      connectionsModel.newRoutesEnabled = true;
      this._connectionsEnabled = true;
      console.log('[LeuteConnectService] Connections enabled');
    }
  }
  
  /**
   * Disable connections (block new routes)
   */
  public disableConnections(): void {
    const connectionsModel = ModelService.getModel()?.connections;
    if (connectionsModel) {
      connectionsModel.newRoutesEnabled = false;
      this._connectionsEnabled = false;
      console.log('[LeuteConnectService] Connections disabled');
    }
  }
  
  /**
   * Create an invitation for another device/person to connect to this device
   * @param expirationMs Optional expiration time in milliseconds (default 15 minutes)
   * @returns Promise resolving to invitation object
   */
  public async createInvitation(expirationMs?: number): Promise<Invitation> {
    console.log('[LeuteConnectService] Creating invitation');
    const pairingService = getPairingService();
    return await pairingService.createInvitation(expirationMs);
  }
  
  /**
   * Accept an invitation from another device/person to establish a connection
   * @param invitation The invitation object to accept
   * @returns Promise resolving to boolean indicating success
   */
  public async acceptInvitation(invitation: Invitation): Promise<boolean> {
    console.log('[LeuteConnectService] Accepting invitation');
    const pairingService = getPairingService();
    return await pairingService.acceptInvitation(invitation);
  }
  
  /**
   * Accept a connection invitation from a URL
   * @param url URL containing the invitation
   * @returns Promise resolving to boolean indicating success
   */
  public async acceptInvitationFromUrl(url: string): Promise<boolean> {
    console.log('[LeuteConnectService] Accepting invitation from URL');
    const pairingService = getPairingService();
    
    // Parse the URL to extract invitation data
    let invitation = null;
    
    // First try extracting from URL using PairingService
    try {
      invitation = pairingService.extractInvitationFromUrl(url);
    } catch (extractError) {
      console.error('[LeuteConnectService] Error extracting invitation with standard method:', extractError);
    }
    
    // If that fails, try manual parsing
    if (!invitation) {
      try {
        console.log('[LeuteConnectService] Standard extraction failed, trying manual extraction');
        
        // Handle different URL formats
        let hashPart = '';
        
        // Check if URL has a hash
        if (url.includes('#')) {
          hashPart = url.substring(url.indexOf('#') + 1);
        } else if (url.includes('/?invited=true')) {
          // Try to find JSON data after the invited=true parameter
          const parts = url.split('/?invited=true');
          if (parts.length > 1 && parts[1].startsWith('/')) {
            hashPart = parts[1].substring(1); // Skip the slash
          }
        }
        
        if (hashPart) {
          // Try to decode if needed
          try {
            hashPart = decodeURIComponent(hashPart);
          } catch (decodeError) {
            console.log('[LeuteConnectService] Decoding not needed or failed');
          }
          
          // Try to parse as JSON
          try {
            const data = JSON.parse(hashPart);
            console.log('[LeuteConnectService] Successfully parsed invitation data:', {
              url: data.url,
              token: data.token ? `${data.token.substring(0, 8)}...` : 'missing',
              publicKey: data.publicKey ? `${data.publicKey.substring(0, 8)}...` : 'missing'
            });
            
            // Validate required fields
            if (data.url && data.token && data.publicKey) {
              invitation = data;
            }
          } catch (jsonError) {
            console.error('[LeuteConnectService] Error parsing JSON data:', jsonError);
          }
        }
      } catch (manualError) {
        console.error('[LeuteConnectService] Error in manual extraction:', manualError);
      }
    }
    
    if (!invitation) {
      console.error('[LeuteConnectService] Invalid invitation URL - could not extract data');
      throw new Error('Invalid invitation URL');
    }
    
    console.log('[LeuteConnectService] Successfully extracted invitation, attempting connection');
    
    // Connect using the invitation
    try {
      // Verify we have the commServer URL
      if (invitation.url && invitation.url !== this._commServerUrl) {
        console.log(`[LeuteConnectService] Updating commServer URL to ${invitation.url}`);
        this._commServerUrl = invitation.url;
      }
      
      // Accept the invitation
      return await pairingService.acceptInvitation(invitation);
    } catch (error) {
      console.error('[LeuteConnectService] Error accepting invitation:', error);
      throw new Error(`Failed to accept invitation: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Get a map of all person-to-connections associations
   */
  public getConnectionsMap(): Map<SHA256IdHash<Person>, ConnectionInfo[]> {
    const connectionsModel = ModelService.getModel()?.connections;
    if (!connectionsModel) {
      console.error('[LeuteConnectService] ConnectionsModel not available');
      return new Map();
    }
    
    try {
      const connections = connectionsModel.connectionsInfo();
      return this._createPersonToConnectionsMap(connections);
    } catch (error) {
      console.error('[LeuteConnectService] Error getting connections:', error);
      return new Map();
    }
  }
  
  /**
   * Create a map of personId to connections
   * @param connections Array of connection info objects
   * @returns Map of personId to connection info arrays
   */
  private _createPersonToConnectionsMap(connections: ConnectionInfo[]): Map<SHA256IdHash<Person>, ConnectionInfo[]> {
    const personConnectionMap = new Map<SHA256IdHash<Person>, ConnectionInfo[]>();
    
    // Group connections by person ID
    for (const conn of connections) {
      if (conn.remotePersonId) {
        const personId = conn.remotePersonId as SHA256IdHash<Person>;
        
        if (!personConnectionMap.has(personId)) {
          personConnectionMap.set(personId, []);
        }
        
        personConnectionMap.get(personId)?.push(conn);
      }
    }
    
    return personConnectionMap;
  }
  
  /**
   * Get all connections
   */
  public getConnections(): ConnectionInfo[] {
    const connectionsModel = ModelService.getModel()?.connections;
    if (!connectionsModel) {
      console.error('[LeuteConnectService] ConnectionsModel not available');
      return [];
    }
    
    try {
      return connectionsModel.connectionsInfo();
    } catch (error) {
      console.error('[LeuteConnectService] Error getting connections:', error);
      return [];
    }
  }
  
  /**
   * Check if a connection to a specific person is established
   */
  public isConnectedToPerson(personId: SHA256IdHash<Person>): boolean {
    const connectionsMap = this.getConnectionsMap();
    return connectionsMap.has(personId);
  }
  
  /**
   * Enable connections to a specific person
   */
  public async enableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean> {
    const connectionsModel = ModelService.getModel()?.connections;
    if (!connectionsModel) {
      console.error('[LeuteConnectService] ConnectionsModel not available');
      return false;
    }
    
    try {
      await connectionsModel.enableConnectionsToPerson(personId);
      console.log(`[LeuteConnectService] Enabled connections to person: ${personId}`);
      return true;
    } catch (error) {
      console.error(`[LeuteConnectService] Error enabling connections to person ${personId}:`, error);
      return false;
    }
  }
  
  /**
   * Disable connections to a specific person
   */
  public async disableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean> {
    const connectionsModel = ModelService.getModel()?.connections;
    if (!connectionsModel) {
      console.error('[LeuteConnectService] ConnectionsModel not available');
      return false;
    }
    
    try {
      await connectionsModel.disableConnectionsToPerson(personId);
      console.log(`[LeuteConnectService] Disabled connections to person: ${personId}`);
      return true;
    } catch (error) {
      console.error(`[LeuteConnectService] Error disabling connections to person ${personId}:`, error);
      return false;
    }
  }
  
  /**
   * Get current connection state
   */
  public get isConnected(): boolean {
    const modelState = this._appModel.connections.onlineState || false;
    
    // If either internal state or model state is true, consider connected
    // This helps prevent false negatives during state transitions
    return this._connectionState || modelState;
  }
  
  /**
   * Get whether connections are enabled
   */
  public get connectionsEnabled(): boolean {
    return this._connectionsEnabled;
  }
  
  /**
   * Debug dump of all connections information
   */
  public debugDump(): void {
    const connectionsModel = ModelService.getModel()?.connections;
    if (!connectionsModel) {
      console.error('[LeuteConnectService] ConnectionsModel not available');
      return;
    }
    
    try {
      connectionsModel.debugDump('[LeuteConnectService] Connections Debug Info');
    } catch (error) {
      console.error('[LeuteConnectService] Error dumping connections:', error);
    }
  }
  
  /**
   * Clean up event listeners
   */
  private _cleanupEventListeners(): void {
    this._cleanupListeners.forEach(cleanup => cleanup());
    this._cleanupListeners = [];
  }
  
  /**
   * Set up event listeners for connection changes
   */
  private _setupConnectionListeners(): void {
    try {
      // Listen for online/offline state changes
      if (this._appModel.connections && this._appModel.connections.onOnlineStateChange) {
        const onlineListener = this._appModel.connections.onOnlineStateChange.listen((isOnline: boolean) => {
          console.log(`[LeuteConnectService] ConnectionsModel online state changed: ${isOnline}`);
          // Update internal state
          this._connectionState = isOnline;
          
          // Emit event for others to react to the state change
          this.onConnectionStateChanged.emit(isOnline);
        });
        
        // Store cleanup function
        this._cleanupListeners.push(() => {
          if (typeof onlineListener === 'object' && onlineListener && 'remove' in onlineListener) {
            (onlineListener as any).remove();
          }
        });
      }

      // Listen for connection changes
      if (this._appModel.connections && this._appModel.connections.onConnectionsChange) {
        const connectionsListener = this._appModel.connections.onConnectionsChange.listen(() => {
          console.log('[LeuteConnectService] 🔄 RAW ConnectionsModel.onConnectionsChange event received.');
          
          let connections: ConnectionInfo[] = [];
          try {
            connections = this._appModel.connections.connectionsInfo();
            
            // Enhanced logging for connection state analysis
            console.log(`[LeuteConnectService] 📊 Connection analysis: ${connections.length} total connections`);
            console.log(`[LeuteConnectService] 🌐 ConnectionsModel.onlineState: ${this._appModel.connections.onlineState}`);
            console.log(`[LeuteConnectService] 🔗 Internal connection state: ${this._connectionState}`);
            
            // Detailed analysis of each connection
            connections.forEach((conn, index) => {
              console.log(`[LeuteConnectService] Connection ${index + 1}:`, {
                id: conn.id,
                protocolName: conn.protocolName,
                isConnected: conn.isConnected,
                isInternetOfMe: conn.isInternetOfMe,
                enabled: conn.enabled,
                remotePersonId: conn.remotePersonId?.substring(0, 16) + '...',
                remoteInstanceId: conn.remoteInstanceId?.substring(0, 16) + '...',
                activeRoutes: conn.routes?.filter(r => r.active).length || 0,
                totalRoutes: conn.routes?.length || 0
              });
            });
            
            // Use conn.isConnected property based on linter suggestion
            const activeConnections = connections.filter(conn => {
              const isActive = conn && typeof conn === 'object' && (conn as any).isConnected === true;
              if (isActive) {
                console.log(`[LeuteConnectService] ✅ Active connection found: ${conn.id} (${conn.protocolName})`);
              }
              return isActive;
            });
            
            console.log(`[LeuteConnectService] 📈 Active connections count: ${activeConnections.length}`);
            
            // Update connection state based on active connections
            if (activeConnections.length > 0 && !this._connectionState) {
              console.log('[LeuteConnectService] 🔄 Correcting connection state to TRUE based on active connections');
              this._connectionState = true;
              this.onConnectionStateChanged.emit(true);
            } else if (activeConnections.length === 0 && this._connectionState) {
              console.log('[LeuteConnectService] 🔄 Correcting connection state to FALSE - no active connections');
              this._connectionState = false;
              this.onConnectionStateChanged.emit(false);
            }
            
            console.log('[LeuteConnectService] 📤 Emitting onConnectionsChanged with processed data.');
            this.onConnectionsChanged.emit(connections);
          } catch (error) {
            console.error('[LeuteConnectService] ❌ Error processing connection change:', error);
            console.log('[LeuteConnectService] 📤 Emitting onConnectionsChanged with EMPTY array due to error.');
            this.onConnectionsChanged.emit([]);
          }
        });
        
        // Store cleanup function
        this._cleanupListeners.push(() => {
          if (typeof connectionsListener === 'object' && connectionsListener && 'remove' in connectionsListener) {
            (connectionsListener as any).remove();
          }
        });
      }
    } catch (error) {
      console.error('[LeuteConnectService] Error setting up connection listeners:', error);
    }
  }
  
  /**
   * Reset connection data for a specific server URL
   * This is useful when encountering "Key does not match your previous visit" errors
   * @param serverUrl The server URL to reset connection data for
   */
  public async resetConnectionDataForUrl(serverUrl: string): Promise<void> {
    try {
      console.log(`[LeuteConnectService] Resetting connection data for URL: ${serverUrl}`);
      
      // First disconnect from any existing connections
      await this.disconnect();
      
      // Get the connections model
      const connectionsModel = this._appModel.connections;
      if (!connectionsModel) {
        throw new Error('ConnectionsModel not available');
      }
      
      // Clear the appropriate connection caches
      if (typeof (connectionsModel as any).clearConnectionCacheForUrl === 'function') {
        await (connectionsModel as any).clearConnectionCacheForUrl(serverUrl);
        console.log(`[LeuteConnectService] Successfully cleared connection cache for URL: ${serverUrl}`);
      } else {
        // Fallback: force an updated cache which should refresh all connection data
        console.log(`[LeuteConnectService] Forcing cache update to refresh connection data`);
        try {
          // Try directly using updateCache if available
          if (typeof (connectionsModel as any).updateCache === 'function') {
            await (connectionsModel as any).updateCache();
          } else {
            // Last resort: re-initialize the entire connections model
            console.log(`[LeuteConnectService] No cache update method available, reinitializing connections`);
            await connectionsModel.disableAllConnections();
            await connectionsModel.enableAllConnections();
          }
        } catch (cacheError) {
          console.warn(`[LeuteConnectService] Error updating connection cache:`, cacheError);
          // Continue despite error - connection might still work
        }
      }
      
      console.log(`[LeuteConnectService] Connection data reset completed for URL: ${serverUrl}`);
      return;
    } catch (error) {
      console.error(`[LeuteConnectService] Error resetting connection data:`, error);
      throw new Error(`Failed to reset connection data: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Connect to a server with invitation URL, handling potential key mismatches
   * @param invitationUrl The invitation URL to connect to
   * @returns Promise resolving to boolean indicating success
   */
  public async connectToServer(invitationUrl: string): Promise<boolean> {
    console.log(`[LeuteConnectService] Connecting to server with invitation: ${invitationUrl}`);
    
    try {
      // Try to accept invitation directly
      const success = await this.acceptInvitationFromUrl(invitationUrl);
      console.log(`[LeuteConnectService] Successfully connected to server`);
      return success;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      // Check if this is a key mismatch error
      if (errorMessage.includes('Key does not match') || 
          errorMessage.includes('Terminate called: Keepalive: No lifesign')) {
        
        console.log(`[LeuteConnectService] Connection failed with key mismatch, attempting recovery`);
        
        try {
          // Parse the URL to get the invitation
          const pairingService = getPairingService();
          const invitation = pairingService.extractInvitationFromUrl(invitationUrl);
          
          if (!invitation) {
            throw new Error('Failed to extract invitation from URL');
          }
          
          // Reset connection data for this server
          await this.resetConnectionDataForUrl(invitation.url);
          
          // Try connecting again after reset
          const retrySuccess = await this.acceptInvitationFromUrl(invitationUrl);
          console.log(`[LeuteConnectService] Connection successful after reset`);
          return retrySuccess;
        } catch (retryError) {
          console.error(`[LeuteConnectService] Failed to recover from connection error:`, retryError);
          throw new Error(`Unable to establish connection after reset: ${retryError instanceof Error ? retryError.message : String(retryError)}`);
        }
      }
      
      // Rethrow other errors
      throw error;
    }
  }
}

// Export singleton getter for use throughout the app
export const getLeuteConnectService = (): LeuteConnectService => {
  return LeuteConnectService.getInstance();
}; 
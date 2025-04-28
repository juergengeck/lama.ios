/**
 * LeuteConnectService
 * 
 * Service to handle connections to leute.one server
 * This implementation follows the patterns used in one.leute
 */

import { ModelService } from './ModelService';
import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import type { ConnectionInfo } from '@refinio/one.models/lib/misc/ConnectionEstablishment/LeuteConnectionsModule.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { getPairingService } from './PairingService';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';

// Default server URLs
const DEFAULT_PROD_SERVER = 'wss://comm10.dev.refinio.one';
const DEFAULT_DEV_SERVER = 'ws://localhost:8080';

export class LeuteConnectService {
  // Singleton instance
  private static _instance: LeuteConnectService | null = null;
  
  // Connection state events
  public readonly onConnectionStateChanged = new OEvent<(isConnected: boolean) => void>();
  public readonly onConnectionsChanged = new OEvent<(connections: ConnectionInfo[]) => void>();
  public readonly onPairingSuccess = new OEvent<(remotePersonId: SHA256IdHash<Person>) => void>();
  
  // Server URL
  private _serverUrl: string;
  private _isConnected: boolean = false;
  private _connectionsEnabled: boolean = true;

  // Cleanup functions
  private _cleanupListeners: Array<() => void> = [];
  
  /**
   * Private constructor for singleton pattern
   */
  private constructor(serverUrl?: string) {
    // Set server URL based on environment or provided value
    this._serverUrl = serverUrl || 
      (process.env.NODE_ENV === 'development' ? DEFAULT_DEV_SERVER : DEFAULT_PROD_SERVER);
    
    console.log(`[LeuteConnectService] Initialized with server URL: ${this._serverUrl}`);
    
    // Set up listener for pairing success
    const pairingService = getPairingService();
    const disconnectPairingListener = pairingService.onInvitationAccepted.listen((invitation: Invitation) => {
      console.log('[LeuteConnectService] Pairing invitation accepted:', invitation);
      // We don't have the person ID directly, but we log the event and emit success
      // In a real implementation, we would need to track this information
      this.onPairingSuccess.emit('unknown-person-id' as SHA256IdHash<Person>);
    });
    this._cleanupListeners.push(disconnectPairingListener);
  }
  
  /**
   * Get the singleton instance
   */
  public static getInstance(serverUrl?: string): LeuteConnectService {
    if (!LeuteConnectService._instance) {
      LeuteConnectService._instance = new LeuteConnectService(serverUrl);
    }
    return LeuteConnectService._instance;
  }
  
  /**
   * Get the server URL
   */
  public get serverUrl(): string {
    return this._serverUrl;
  }
  
  /**
   * Set the server URL
   */
  public set serverUrl(url: string) {
    if (url !== this._serverUrl) {
      this._serverUrl = url;
      console.log(`[LeuteConnectService] Server URL updated to: ${this._serverUrl}`);
    }
  }
  
  /**
   * Initialize the connection to leute.one
   */
  public async connect(): Promise<boolean> {
    console.log('[LeuteConnectService] Connecting to leute.one server...');
    
    // Get models from ModelService
    const appModel = ModelService.getModel();
    if (!appModel) {
      console.error('[LeuteConnectService] AppModel not available, cannot connect');
      return false;
    }
    
    const leuteModel = appModel.leuteModel;
    if (!leuteModel) {
      console.error('[LeuteConnectService] LeuteModel not available, cannot connect');
      return false;
    }
    
    const connectionsModel = appModel.connections;
    if (!connectionsModel) {
      console.error('[LeuteConnectService] ConnectionsModel not available, cannot connect');
      return false;
    }
    
    try {
      // Set up event listeners for connection state changes
      this._setupConnectionEventListeners(connectionsModel);
      
      // Enable all connections - critical step for connection establishment
      await connectionsModel.enableAllConnections();
      console.log('[LeuteConnectService] Enabled all connections');
      
      // Wait for connection to establish
      const isConnected = await this._waitForConnectionEstablishment(connectionsModel);
      if (isConnected) {
        console.log('[LeuteConnectService] Successfully connected to leute.one server');
        this._isConnected = true;
        this.onConnectionStateChanged.emit(true);
        return true;
      } else {
        console.error('[LeuteConnectService] Failed to connect to leute.one server');
        return false;
      }
    } catch (error) {
      console.error('[LeuteConnectService] Error connecting to leute.one server:', error);
      return false;
    }
  }
  
  /**
   * Disconnect from leute.one server
   */
  public async disconnect(): Promise<boolean> {
    console.log('[LeuteConnectService] Disconnecting from leute.one server...');
    
    const connectionsModel = ModelService.getModel()?.connections;
    if (!connectionsModel) {
      console.error('[LeuteConnectService] ConnectionsModel not available, cannot disconnect');
      return false;
    }
    
    try {
      // Disable all connections
      await connectionsModel.disableAllConnections();
      console.log('[LeuteConnectService] Disabled all connections');
      
      // Clean up event listeners
      this._cleanupEventListeners();
      
      this._isConnected = false;
      this.onConnectionStateChanged.emit(false);
      
      return true;
    } catch (error) {
      console.error('[LeuteConnectService] Error disconnecting from leute.one server:', error);
      return false;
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
    const invitation = pairingService.extractInvitationFromUrl(url);
    
    if (!invitation) {
      console.error('[LeuteConnectService] Invalid invitation URL');
      throw new Error('Invalid invitation URL');
    }
    
    return await pairingService.acceptInvitation(invitation);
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
   * Get connection status
   */
  public get isConnected(): boolean {
    return this._isConnected;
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
   * Set up event listeners for connection state changes
   */
  private _setupConnectionEventListeners(connectionsModel: ConnectionsModel): void {
    // Clean up any existing listeners first
    this._cleanupEventListeners();
    
    // Listen for online state changes
    const onlineStateListener = connectionsModel.onOnlineStateChange.listen((state: boolean) => {
      console.log(`[LeuteConnectService] Online state changed: ${state}`);
      this._isConnected = state;
      this.onConnectionStateChanged.emit(state);
    });
    this._cleanupListeners.push(onlineStateListener);
    
    // Listen for connections changes
    const connectionsChangeListener = connectionsModel.onConnectionsChange.listen(() => {
      console.log(`[LeuteConnectService] Connections changed`);
      const connections = connectionsModel.connectionsInfo();
      this.onConnectionsChanged.emit(connections);
    });
    this._cleanupListeners.push(connectionsChangeListener);
    
    // Listen for protocol start
    const protocolStartListener = connectionsModel.onProtocolStart.listen(() => {
      console.log(`[LeuteConnectService] Protocol started`);
    });
    this._cleanupListeners.push(protocolStartListener);
  }
  
  /**
   * Wait for connection establishment
   */
  private async _waitForConnectionEstablishment(connectionsModel: ConnectionsModel): Promise<boolean> {
    // First check if we're already online
    if (connectionsModel.onlineState) {
      return true;
    }
    
    // Otherwise wait for connection to establish
    return new Promise<boolean>((resolve) => {
      // Set timeout for connection establishment
      const timeout = setTimeout(() => {
        cleanup();
        resolve(false);
      }, 10000); // 10 second timeout
      
      // Listen for online state change
      const listener = connectionsModel.onOnlineStateChange.listen((state: boolean) => {
        if (state) {
          cleanup();
          resolve(true);
        }
      });
      
      // Cleanup function
      const cleanup = () => {
        clearTimeout(timeout);
        listener();
      };
    });
  }
  
  /**
   * Create a map of person ID to connections
   */
  private _createPersonToConnectionsMap(connections: ConnectionInfo[]): Map<SHA256IdHash<Person>, ConnectionInfo[]> {
    const connectionsMap = new Map<SHA256IdHash<Person>, ConnectionInfo[]>();
    
    for (const conn of connections) {
      if (connectionsMap.has(conn.remotePersonId)) {
        const existingConnections = connectionsMap.get(conn.remotePersonId);
        if (existingConnections) {
          existingConnections.push(conn);
        }
      } else {
        connectionsMap.set(conn.remotePersonId, [conn]);
      }
    }
    
    return connectionsMap;
  }
}

// Export singleton getter for use throughout the app
export const getLeuteConnectService = (serverUrl?: string): LeuteConnectService => {
  return LeuteConnectService.getInstance(serverUrl);
}; 
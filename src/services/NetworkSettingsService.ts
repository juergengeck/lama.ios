import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import { getLeuteConnectService, LeuteConnectService } from './LeuteConnectService';
import { getPairingService } from './PairingService';
import { DeviceSettingsService } from './DeviceSettingsService';
import { ModelService } from './ModelService';

/**
 * Network Settings Service
 * 
 * Centralizes management of all network-related settings:
 * - Device discovery settings
 * - Leute.one connection settings
 * - Pairing and invitations
 */
export class NetworkSettingsService {
  private _deviceSettingsService: DeviceSettingsService | null = null;
  private _leuteConnectService: LeuteConnectService;
  
  // Events
  public readonly onNetworkStateChanged = new OEvent<(isConnected: boolean) => void>();
  public readonly onConnectionsChanged = new OEvent<() => void>();
  public readonly onPairingSuccess = new OEvent<(remotePersonId: SHA256IdHash<Person>) => void>();
  
  // Singleton instance
  private static _instance: NetworkSettingsService | null = null;
  
  /**
   * Private constructor - use getInstance() instead
   */
  private constructor() {
    // Get device settings service from app model
    const appModel = ModelService.getModel();
    if (appModel && appModel.services instanceof Map) {
      this._deviceSettingsService = appModel.services.get('deviceSettings') || null;
    }
    
    // Create leute connect service
    this._leuteConnectService = getLeuteConnectService();
    
    // Set up event listeners
    this.setupEventListeners();
  }
  
  /**
   * Get the singleton instance
   */
  public static getInstance(): NetworkSettingsService {
    if (!NetworkSettingsService._instance) {
      NetworkSettingsService._instance = new NetworkSettingsService();
    }
    return NetworkSettingsService._instance;
  }
  
  /**
   * Set up event listeners
   */
  private setupEventListeners(): void {
    // Monitor connection state changes
    const connectionListener = this._leuteConnectService.onConnectionStateChanged.listen(
      (isConnected: boolean) => {
        this.onNetworkStateChanged.emit(isConnected);
      }
    );
    
    // Monitor connections changes
    const connectionsListener = this._leuteConnectService.onConnectionsChanged.listen(
      () => {
        this.onConnectionsChanged.emit();
      }
    );
    
    // Monitor pairing success
    const pairingListener = this._leuteConnectService.onPairingSuccess.listen(
      (remotePersonId: SHA256IdHash<Person>) => {
        this.onPairingSuccess.emit(remotePersonId);
      }
    );
  }
  
  /**
   * Get current leute.one connection state
   */
  public isLeuteConnected(): boolean {
    return this._leuteConnectService.isConnected;
  }
  
  /**
   * Get device discovery status
   */
  public isDeviceDiscoveryEnabled(): boolean {
    return this._deviceSettingsService?.getSettings()?.discoveryEnabled || false;
  }
  
  /**
   * Enable or disable device discovery
   */
  public async setDeviceDiscoveryEnabled(enabled: boolean): Promise<void> {
    if (this._deviceSettingsService) {
      await this._deviceSettingsService.setDiscoveryEnabled(enabled);
    }
  }
  
  /**
   * Get device auto-connect status
   */
  public isDeviceAutoConnectEnabled(): boolean {
    return this._deviceSettingsService?.getSettings()?.autoConnect || false;
  }
  
  /**
   * Enable or disable device auto-connect
   */
  public async setDeviceAutoConnectEnabled(enabled: boolean): Promise<void> {
    if (this._deviceSettingsService) {
      await this._deviceSettingsService.setAutoConnect(enabled);
    }
  }
  
  /**
   * Connect to leute.one service
   */
  public async connectToLeute(): Promise<boolean> {
    return await this._leuteConnectService.connect();
  }
  
  /**
   * Disconnect from leute.one service
   */
  public async disconnectFromLeute(): Promise<void> {
    await this._leuteConnectService.disconnect();
  }
  
  /**
   * Enable or disable leute.one connections
   */
  public setLeuteConnectionsEnabled(enabled: boolean): void {
    if (enabled) {
      this._leuteConnectService.enableConnections();
    } else {
      this._leuteConnectService.disableConnections();
    }
  }
  
  /**
   * Create a pairing invitation
   * @param expirationMs Optional expiration time in milliseconds
   * @returns The created invitation
   */
  public async createInvitation(expirationMs?: number): Promise<Invitation> {
    return await this._leuteConnectService.createInvitation(expirationMs);
  }
  
  /**
   * Accept a pairing invitation
   * @param invitation The invitation to accept
   * @returns Whether the invitation was accepted successfully
   */
  public async acceptInvitation(invitation: Invitation): Promise<boolean> {
    return await this._leuteConnectService.acceptInvitation(invitation);
  }
  
  /**
   * Accept a pairing invitation from a URL
   * @param url The URL containing the invitation
   * @returns Whether the invitation was accepted successfully
   */
  public async acceptInvitationFromUrl(url: string): Promise<boolean> {
    return await this._leuteConnectService.acceptInvitationFromUrl(url);
  }
  
  /**
   * Enable connections to a specific person
   * @param personId The ID of the person
   * @returns Whether the operation was successful
   */
  public async enableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean> {
    return await this._leuteConnectService.enableConnectionsToPerson(personId);
  }
  
  /**
   * Disable connections to a specific person
   * @param personId The ID of the person
   * @returns Whether the operation was successful
   */
  public async disableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean> {
    return await this._leuteConnectService.disableConnectionsToPerson(personId);
  }
  
  /**
   * Check if connected to a specific person
   * @param personId The ID of the person
   * @returns Whether connected to the person
   */
  public isConnectedToPerson(personId: SHA256IdHash<Person>): boolean {
    return this._leuteConnectService.isConnectedToPerson(personId);
  }
  
  /**
   * Get all connections
   * @returns Array of connection info objects
   */
  public getConnections(): any[] {
    return this._leuteConnectService.getConnections();
  }
  
  /**
   * Run network diagnostics
   */
  public runNetworkDiagnostics(): {
    leuteConnected: boolean;
    discoveryEnabled: boolean;
    discoveryPort: number;
    serverUrl: string;
    connectionCount: number;
    connectionsEnabled: boolean;
  } {
    return {
      leuteConnected: this.isLeuteConnected(),
      discoveryEnabled: this.isDeviceDiscoveryEnabled(),
      discoveryPort: this._deviceSettingsService?.getSettings()?.discoveryPort || 49497,
      serverUrl: this._leuteConnectService.serverUrl,
      connectionCount: this._leuteConnectService.getConnections().length,
      connectionsEnabled: this._leuteConnectService.connectionsEnabled
    };
  }
  
  /**
   * Debug dump network connections
   */
  public debugDumpConnections(): void {
    this._leuteConnectService.debugDump();
  }
}

/**
 * Get the network settings service instance
 */
export function getNetworkSettingsService(): NetworkSettingsService {
  return NetworkSettingsService.getInstance();
}

export default {
  getNetworkSettingsService
}; 
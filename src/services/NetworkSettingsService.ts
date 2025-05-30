import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import { getLeuteConnectService, LeuteConnectService } from './LeuteConnectService';
import { getPairingService, PairingService } from './PairingService';
import { DeviceSettingsService } from './DeviceSettingsService';
import { ModelService } from './ModelService';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import GroupModel from '@refinio/one.models/lib/models/Leute/GroupModel.js';

/**
 * Network Settings Service
 * 
 * Centralizes management of all network-related settings:
 * - Device discovery settings
 * - Leute.one connection settings
 * - Pairing and invitations
 * - GlueTopic access rights verification
 */
export class NetworkSettingsService {
  private _deviceSettingsService: DeviceSettingsService | null = null;
  private _leuteConnectService: LeuteConnectService;
  private _pairingService: PairingService;
  
  // Internal state tracking
  private _internalLeuteConnected: boolean = false;
  private _internalDiscoveryEnabled: boolean = false;
  private _internalAutoConnectEnabled: boolean = false;
  private _glueTopicAccessVerified: boolean = false;
  
  // Events
  public readonly onNetworkStateChanged = new OEvent<(isConnected: boolean) => void>();
  public readonly onConnectionsChanged = new OEvent<() => void>();
  public readonly onPairingSuccess = new OEvent<(remotePersonId: SHA256IdHash<Person>) => void>();
  public readonly onGlueTopicAccessVerified = new OEvent<(success: boolean) => void>();
  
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
    
    // Create leute connect service and pairing service
    this._leuteConnectService = getLeuteConnectService();
    this._pairingService = getPairingService();
    
    // Initial state sync
    this._syncWithDeviceSettings();
    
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
        this._internalLeuteConnected = isConnected;
        this.onNetworkStateChanged.emit(isConnected);
        
        // When connection is established, verify GlueTopic access rights
        if (isConnected) {
          this.verifyGlueTopicAccess();
        }
      }
    );
    
    // Monitor connections changes
    const connectionsListener = this._leuteConnectService.onConnectionsChanged.listen(
      () => {
        this.onConnectionsChanged.emit();
      }
    );
    
    console.log('[NetworkSettingsService] Relying on built-in automatic contact creation via one.models');
    
    // Monitor connection establishment from pairing service  
    const pairingConnectionListener = this._pairingService.onConnectionEstablished.listen(
      async (remotePersonId: SHA256IdHash<Person>) => {
        console.log(`[NetworkSettingsService] Connection established with person: ${remotePersonId}`);
        console.log(`[NetworkSettingsService] Contact creation is handled automatically by one.models PairingManager during pairing`);
        
        // Verify GlueTopic access rights when a new connection is established
        this.verifyGlueTopicAccess();
      }
    );
  }
  
  /**
   * Verify GlueTopic access rights to ensure data sharing works correctly
   */
  public async verifyGlueTopicAccess(): Promise<boolean> {
    try {
      console.log('[NetworkSettingsService] Verifying GlueTopic access rights');
      
      const appModel = ModelService.getModel();
      if (!appModel) {
        console.error('[NetworkSettingsService] Cannot verify GlueTopic access: AppModel not available');
        this._glueTopicAccessVerified = false;
        this.onGlueTopicAccessVerified.emit(false);
        return false;
      }
      
      // Check if topicModel is available
      if (!appModel.topicModel) {
        console.error('[NetworkSettingsService] Cannot verify GlueTopic access: TopicModel not available');
        this._glueTopicAccessVerified = false;
        this.onGlueTopicAccessVerified.emit(false);
        return false;
      }
      
      // Initialize topics if not already initialized
      if (!appModel.topicModel.topics) {
        console.warn('[NetworkSettingsService] TopicModel.topics not available yet, attempting to initialize');
        try {
          // Check if the topicModel is initialized (in the proper state)
          if (appModel.topicModel.state && 
              appModel.topicModel.state.currentState === 'Uninitialised') {
            console.log('[NetworkSettingsService] Initializing TopicModel');
            await appModel.topicModel.init();
            console.log('[NetworkSettingsService] TopicModel initialized successfully');
          } else {
            console.error('[NetworkSettingsService] TopicModel not in expected state for initialization');
            this._glueTopicAccessVerified = false;
            this.onGlueTopicAccessVerified.emit(false);
            return false;
          }
        } catch (initError) {
          console.error('[NetworkSettingsService] Error initializing TopicModel:', initError);
          this._glueTopicAccessVerified = false;
          this.onGlueTopicAccessVerified.emit(false);
          return false;
        }
      }
      
      // Create GlueTopic if not already created
      let glueTopic;
      try {
        console.log('[NetworkSettingsService] Checking for GlueTopic');
        glueTopic = await appModel.topicModel.topics.queryById('GlueTopic');
        
        // If not found with GlueTopic, try with GlueOneTopic
        if (!glueTopic) {
          console.log('[NetworkSettingsService] GlueTopic not found, trying GlueOneTopic');
          glueTopic = await appModel.topicModel.topics.queryById('GlueOneTopic');
        }
        
        // If still not found, create it
        if (!glueTopic) {
          console.log('[NetworkSettingsService] GlueTopic not found, attempting to create');
          if (appModel.createSystemTopics) {
            await appModel.createSystemTopics();
            
            // Check again after creation
            glueTopic = await appModel.topicModel.topics.queryById('GlueOneTopic');
            if (!glueTopic) {
              glueTopic = await appModel.topicModel.topics.queryById('GlueTopic');
            }
          } else {
            // Try direct creation through topicModel
            glueTopic = await appModel.topicModel.createGlueTopic();
          }
          
          if (!glueTopic) {
            console.error('[NetworkSettingsService] Failed to create GlueTopic');
            this._glueTopicAccessVerified = false;
            this.onGlueTopicAccessVerified.emit(false);
            return false;
          }
        }
      } catch (error) {
        console.error('[NetworkSettingsService] Error checking/creating GlueTopic:', error);
        this._glueTopicAccessVerified = false;
        this.onGlueTopicAccessVerified.emit(false);
        return false;
      }
      
      // Verify that the "Everyone" group exists
      try {
        // Use the GroupModel to get the Everyone group
        const everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName(
          LeuteModel.EVERYONE_GROUP_NAME
        );
        
        if (!everyoneGroup) {
          console.error('[NetworkSettingsService] "Everyone" group not found');
          this._glueTopicAccessVerified = false;
          this.onGlueTopicAccessVerified.emit(false);
          return false;
        }
      } catch (error) {
        console.error('[NetworkSettingsService] Error verifying Everyone group:', error);
        this._glueTopicAccessVerified = false;
        this.onGlueTopicAccessVerified.emit(false);
        return false;
      }
      
      console.log('[NetworkSettingsService] GlueTopic and Everyone group verification successful');
      this._glueTopicAccessVerified = true;
      this.onGlueTopicAccessVerified.emit(true);
      return true;
    } catch (error) {
      console.error('[NetworkSettingsService] Error verifying GlueTopic access:', error);
      this._glueTopicAccessVerified = false;
      this.onGlueTopicAccessVerified.emit(false);
      return false;
    }
  }
  
  /**
   * Synchronize internal state with device settings and LeuteConnectService
   * This helps ensure NetworkSettingsService stays in sync
   * with direct modifications to device settings
   */
  private _syncWithDeviceSettings(): void {
    try {
      // Check device settings service first
      const deviceSettingsAvailable = !!this._deviceSettingsService;
      console.log(`[NetworkSettingsService] Device settings service available: ${deviceSettingsAvailable}`);
      
      // Get current state from multiple sources for redundancy
      const leuteConnected = this._leuteConnectService.isConnected;
      
      // Get connection status directly from ConnectionsModel if possible
      let onlineState = false;
      const appModel = ModelService.getModel();
      if (appModel?.connections) {
        onlineState = !!appModel.connections.onlineState;
      }
      
      // Log current state
      console.log('[NetworkSettingsService] Current connection state:', {
        leuteServiceConnected: leuteConnected,
        connectionsModelOnline: onlineState
      });
      
      // Force consistent state by checking both sources
      if (leuteConnected || onlineState) {
        // If either source indicates we're connected, consider us connected
        console.log('[NetworkSettingsService] Detected connection, updating state to CONNECTED');
        this._internalLeuteConnected = true;
        this.onNetworkStateChanged.emit(true);
        
        // Verify GlueTopic access rights should be done manually or in explicit connection methods,
        // not automatically when syncing settings
        // REMOVED: this.verifyGlueTopicAccess();
      } else {
        this._internalLeuteConnected = false;
      }

      // Check device settings if available
      if (deviceSettingsAvailable && this._deviceSettingsService) {
        const settings = this._deviceSettingsService.getSettings();
        if (settings) {
          console.log('[NetworkSettingsService] Device settings values:', {
            discoveryEnabled: settings.discoveryEnabled,
            autoConnect: settings.autoConnect
          });
          
          // Update internal state variables to ensure getters return correct values
          this._internalDiscoveryEnabled = !!settings.discoveryEnabled;
          this._internalAutoConnectEnabled = !!settings.autoConnect;
        }
      }
    } catch (error) {
      console.error('[NetworkSettingsService] Error syncing with device settings:', error);
    }
  }
  
  /**
   * Get current leute.one connection state with double-check from ConnectionsModel
   */
  public isLeuteConnected(): boolean {
    // First check internal state
    if (this._internalLeuteConnected) {
      return true;
    }
    
    // Check LeuteConnectService state
    const leuteConnected = this._leuteConnectService.isConnected;
    
    // Double-check ConnectionsModel state as fallback
    let modelConnected = false;
    try {
      const appModel = ModelService.getModel();
      if (appModel?.connections) {
        modelConnected = !!appModel.connections.onlineState;
      }
    } catch (error) {
      console.error('[NetworkSettingsService] Error checking ConnectionsModel state:', error);
    }
    
    // Update internal state if either source indicates connected
    if (leuteConnected || modelConnected) {
      this._internalLeuteConnected = true;
    }
    
    // Return true if either source indicates connected
    return leuteConnected || modelConnected;
  }
  
  /**
   * Check if GlueTopic access has been verified
   */
  public isGlueTopicAccessVerified(): boolean {
    return this._glueTopicAccessVerified;
  }
  
  /**
   * Get device discovery status with double-check from settings
   */
  public isDeviceDiscoveryEnabled(): boolean {
    // First check internal state
    if (this._internalDiscoveryEnabled) {
      return true;
    }
    
    // Fallback to device settings
    const deviceSettings = this._deviceSettingsService?.getSettings();
    if (deviceSettings?.discoveryEnabled) {
      this._internalDiscoveryEnabled = true;
      return true;
    }
    
    return false;
  }
  
  /**
   * Get device auto-connect status with double-check from settings
   */
  public isDeviceAutoConnectEnabled(): boolean {
    // First check internal state
    if (this._internalAutoConnectEnabled) {
      return true;
    }
    
    // Fallback to device settings
    const deviceSettings = this._deviceSettingsService?.getSettings();
    if (deviceSettings?.autoConnect) {
      this._internalAutoConnectEnabled = true;
      return true;
    }
    
    return false;
  }
  
  /**
   * Enable or disable device discovery
   */
  public async setDeviceDiscoveryEnabled(enabled: boolean): Promise<void> {
    this._internalDiscoveryEnabled = enabled;
    if (this._deviceSettingsService) {
      await this._deviceSettingsService.setDiscoveryEnabled(enabled);
    }
  }
  
  /**
   * Enable or disable device auto-connect
   */
  public async setDeviceAutoConnectEnabled(enabled: boolean): Promise<void> {
    this._internalAutoConnectEnabled = enabled;
    if (this._deviceSettingsService) {
      await this._deviceSettingsService.setAutoConnect(enabled);
    }
  }
  
  /**
   * Connect to leute.one service
   */
  public async connectToLeute(): Promise<boolean> {
    try {
      console.log('[NetworkSettingsService] Connecting to leute.one service');
      
      // Enable connections to the leute.one server
      this._leuteConnectService.enableConnections();
      this._internalLeuteConnected = true;
      
      // Verify GlueTopic access rights after enabling connections
      await this.verifyGlueTopicAccess();
      
      // Note: Connecting doesn't affect device discovery settings
      console.log('[NetworkSettingsService] Successfully connected to leute.one service');
      console.log('[NetworkSettingsService] Note: Connection state is independent from device discovery settings');
      
      return true;
    } catch (error) {
      console.error('[NetworkSettingsService] Error connecting to leute.one:', error);
      return false;
    }
  }
  
  /**
   * Disconnect from leute.one service
   */
  public async disconnectFromLeute(): Promise<void> {
    await this._leuteConnectService.disconnect();
    this._internalLeuteConnected = false;
    this._glueTopicAccessVerified = false;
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
    // Verify GlueTopic access rights before creating invitation
    const accessVerified = await this.verifyGlueTopicAccess();
    if (!accessVerified) {
      console.warn('[NetworkSettingsService] Creating invitation with unverified GlueTopic access');
    }
    
    return await this._pairingService.createInvitation(expirationMs);
  }
  
  /**
   * Accept a pairing invitation
   * @param invitation The invitation to accept
   * @returns Whether the invitation was accepted successfully
   */
  public async acceptInvitation(invitation: Invitation): Promise<boolean> {
    // Verify GlueTopic access rights before accepting invitation
    const accessVerified = await this.verifyGlueTopicAccess();
    if (!accessVerified) {
      console.warn('[NetworkSettingsService] Accepting invitation with unverified GlueTopic access');
    }
    
    return await this._pairingService.acceptInvitation(invitation);
  }
  
  /**
   * Accept a pairing invitation from a URL
   * @param url The URL containing the invitation
   * @returns Whether the invitation was accepted successfully
   */
  public async acceptInvitationFromUrl(url: string): Promise<boolean> {
    const serviceAttemptId = `service_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    console.log(`⚙️ [${serviceAttemptId}] NetworkSettingsService.acceptInvitationFromUrl CALLED with URL:`, url);
    
    const invitation = this._pairingService.extractInvitationFromUrl(url);
    if (!invitation) {
      console.error(`⚙️ [${serviceAttemptId}] Failed to extract invitation from URL`);
      return false;
    }
    
    console.log(`⚙️ [${serviceAttemptId}] Extracted invitation, calling acceptInvitation`);
    const result = await this.acceptInvitation(invitation);
    console.log(`⚙️ [${serviceAttemptId}] acceptInvitation returned:`, result);
    return result;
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
    glueTopicAccessVerified: boolean;
  } {
    // First, make sure our state is in sync with the device settings
    this._syncWithDeviceSettings();
    
    // Now return the diagnostics data
    return {
      leuteConnected: this.isLeuteConnected(),
      discoveryEnabled: this.isDeviceDiscoveryEnabled(),
      discoveryPort: this._deviceSettingsService?.getSettings()?.discoveryPort || 49497,
      serverUrl: this._leuteConnectService.serverUrl,
      connectionCount: this._leuteConnectService.getConnections().length,
      connectionsEnabled: this._leuteConnectService.connectionsEnabled,
      glueTopicAccessVerified: this._glueTopicAccessVerified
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
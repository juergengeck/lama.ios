import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { ModelService } from './ModelService';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';

/**
 * NetworkSettingsService
 * 
 * React interface for network settings and connection operations.
 * Delegates to ConnectionsModel which is now safely preloaded in phase 1.
 * 
 * NOTE: Now that chum-sync loading is fixed, we can safely call ConnectionsModel methods.
 */
export class NetworkSettingsService {
  private static _instance: NetworkSettingsService | null = null;
  private _deviceSettingsService: any = null;
  private _connectionModelReadyLogged = false;

  // Events for network state changes
  public readonly onNetworkStateChanged = new OEvent<(isConnected: boolean) => void>();
  public readonly onConnectionsChanged = new OEvent<() => void>();
  public readonly onDeviceDiscoveryChanged = new OEvent<() => void>();

  /**
   * Private constructor - use getInstance() instead
   */
  private constructor() {
    // Get device settings service from app model
    const appModel = ModelService.getModel();
    if (appModel && appModel.services instanceof Map) {
      this._deviceSettingsService = appModel.services.get('deviceSettings') || null;
    }
    
    console.log('[NetworkSettingsService] Full-featured service initialized - ConnectionsModel preloaded in phase 1');
  }
  
  /**
   * Get singleton instance
   */
  public static getInstance(): NetworkSettingsService {
    if (!NetworkSettingsService._instance) {
      NetworkSettingsService._instance = new NetworkSettingsService();
    }
    return NetworkSettingsService._instance;
  }

  /**
   * Check if ConnectionsModel is ready for use
   * CRITICAL: This method must not access any ConnectionsModel properties that could trigger chum-sync
   */
  private isConnectionsModelReady(): boolean {
    const appModel = ModelService.getModel();
    
    // Basic existence checks
    if (!appModel?.connections) {
      console.log('[NetworkSettingsService] ❌ ConnectionsModel not ready: appModel.connections does not exist');
      return false;
    }
    
    // Check AppModel initialization state without triggering chum operations
    if (!appModel.state || appModel.state.currentState !== 'Initialised') {
      console.log(`[NetworkSettingsService] ❌ ConnectionsModel not ready: AppModel state is '${appModel.state?.currentState}', expected 'Initialised'`);
      return false;
    }
    
    try {
      // Check for ACTUAL available methods on ConnectionsModel, not the wrong ones
      const hasRequiredMethods = (
        typeof appModel.connections.enableAllConnections === 'function' &&
        typeof appModel.connections.init === 'function'
      );
      
      if (!hasRequiredMethods) {
        console.log('[NetworkSettingsService] ❌ ConnectionsModel not ready: Required methods missing');
        return false;
      }
      
      // Only log success once per session to reduce noise
      if (!this._connectionModelReadyLogged) {
        console.log('[NetworkSettingsService] ✅ ConnectionsModel is ready');
        this._connectionModelReadyLogged = true;
      }
      return true;
    } catch (error) {
      console.error('[NetworkSettingsService] ❌ ConnectionsModel not ready: Error checking methods:', error);
      return false;
    }
  }

  /**
   * Get connection status from ConnectionsModel
   */
  public isLeuteConnected(): boolean {
    if (!this.isConnectionsModelReady()) {
      console.log('[NetworkSettingsService] ConnectionsModel not ready, returning false for isLeuteConnected');
      return false;
    }
    
    const appModel = ModelService.getModel();
    try {
      // Use the actual available property from ConnectionsModel
      return appModel?.connections?.onlineState || false;
    } catch (error) {
      console.warn('[NetworkSettingsService] Could not check connection status:', error);
      return false;
    }
  }

  /**
   * Get current connections from ConnectionsModel - simplified to use working AppModel data
   */
  public getConnections(): any[] {
    if (!this.isConnectionsModelReady()) {
      console.log('[NetworkSettingsService] ConnectionsModel not ready, returning empty array for getConnections');
      return [];
    }
    
    const appModel = ModelService.getModel();
    try {
      // The AppModel is successfully tracking connections (as seen in logs)
      // Let's access the connection data directly from what's working
      if (appModel && (appModel as any)._connectionStates) {
        const connectionStates = (appModel as any)._connectionStates;
        console.log('[NetworkSettingsService] Found AppModel._connectionStates:', Object.keys(connectionStates).length);
        
        // Convert connection states to connection list format
        const connections = Object.entries(connectionStates).map(([key, state]: [string, any]) => ({
          id: key,
          isConnected: state?.isConnected || false,
          remotePersonId: state?.remotePersonId,
          ...state
        })).filter(conn => conn.isConnected);
        
        console.log('[NetworkSettingsService] Returning active connections:', connections.length);
        return connections;
      }
      
      // If that doesn't work, try the original method
      if (appModel?.connections && typeof appModel.connections.connectionsInfo === 'function') {
        const connectionsData = appModel.connections.connectionsInfo();
        console.log('[NetworkSettingsService] connectionsInfo() returned:', connectionsData?.length || 0);
        return connectionsData || [];
      }
      
      console.log('[NetworkSettingsService] No connection data source found');
      return [];
      
    } catch (error) {
      console.warn('[NetworkSettingsService] Could not get connections:', error instanceof Error ? error.message : String(error));
      return [];
    }
  }

  /**
   * Enable all connections (this is what "connect to leute" should do)
   */
  public async connectToLeute(): Promise<boolean> {
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ConnectionsModel not ready, cannot connect to leute');
      return false;
    }
    
    const appModel = ModelService.getModel();
    try {
      // Note: Following one.leute pattern - no manual enableAllConnections() needed
      // ConnectionsModel should auto-manage connections after init()
      console.log('[NetworkSettingsService] ConnectionsModel managed automatically (following one.leute pattern)');
      
      if (appModel?.connections) {
        console.log('[NetworkSettingsService] ConnectionsModel onlineState:', appModel.connections.onlineState);
        console.log('[NetworkSettingsService] ConnectionsModel connections count:', appModel.connections.connectionsInfo()?.length || 0);
        this.onConnectionsChanged.emit();
        return true;
      }
      return false;
    } catch (error) {
      console.error('[NetworkSettingsService] Error checking leute connection state:', error);
      return false;
    }
  }

  /**
   * Disconnect from leute.one
   */
  public async disconnectFromLeute(): Promise<void> {
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ConnectionsModel not ready, cannot disconnect from leute');
      return;
    }
    
    const appModel = ModelService.getModel();
    try {
      if (appModel?.connections && typeof appModel.connections.disableAllConnections === 'function') {
        await appModel.connections.disableAllConnections();
        this.onNetworkStateChanged.emit(false);
      }
    } catch (error) {
      console.error('[NetworkSettingsService] Error disconnecting from leute:', error);
      throw error;
    }
  }

  /**
   * Check if device discovery is enabled
   */
  public isDeviceDiscoveryEnabled(): boolean {
    const appModel = ModelService.getModel();
    try {
      return appModel?.deviceDiscoveryModel?.isDiscovering() || false;
    } catch (error) {
      console.warn('[NetworkSettingsService] Could not check discovery status:', error);
      return false;
    }
  }

  /**
   * Set device discovery enabled state
   */
  public async setDeviceDiscoveryEnabled(enabled: boolean): Promise<void> {
    const appModel = ModelService.getModel();
    try {
      if (appModel?.deviceDiscoveryModel) {
        if (enabled) {
          await appModel.deviceDiscoveryModel.startDiscovery();
        } else {
          await appModel.deviceDiscoveryModel.stopDiscovery();
        }
        this.onDeviceDiscoveryChanged.emit();
      }
    } catch (error) {
      console.error('[NetworkSettingsService] Error setting discovery enabled:', error);
      throw error;
    }
  }

  /**
   * Check if device auto-connect is enabled
   */
  public isDeviceAutoConnectEnabled(): boolean {
    return false;
  }

  /**
   * Set device auto-connect enabled state
   */
  public async setDeviceAutoConnectEnabled(enabled: boolean): Promise<void> {
    console.warn('[NetworkSettingsService] Auto-connect setting not implemented in DeviceDiscoveryModel');
  }

  /**
   * Set leute connections enabled state (placeholder - not available in actual ConnectionsModel)
   */
  public setLeuteConnectionsEnabled(enabled: boolean): void {
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ConnectionsModel not ready, cannot set leute connections enabled');
      return;
    }
    
    console.log(`[NetworkSettingsService] Setting leute connections enabled: ${enabled} (using enable/disable all connections)`);
    
    // Use the actual available methods
    if (enabled) {
      this.connectToLeute().catch(error => 
        console.error('[NetworkSettingsService] Error enabling connections:', error)
      );
    } else {
      this.disconnectFromLeute().catch(error => 
        console.error('[NetworkSettingsService] Error disabling connections:', error)
      );
    }
  }

  /**
   * Create a pairing invitation using the actual PairingManager
   */
  public async createInvitation(expirationMs?: number): Promise<Invitation | null> {
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ConnectionsModel not ready, cannot create invitation');
      return null;
    }
    
    const appModel = ModelService.getModel();
    try {
      // Use the actual pairing property and its createInvitation method
      if (appModel?.connections?.pairing && typeof appModel.connections.pairing.createInvitation === 'function') {
        // FIXED: Pass myPersonId as first parameter, not expirationMs
        // PairingManager.createInvitation signature: (myPersonId, token)
        const myPersonId = await appModel.leuteModel.myMainIdentity();
        return await appModel.connections.pairing.createInvitation(myPersonId);
      }
      return null;
    } catch (error) {
      console.error('[NetworkSettingsService] Error creating invitation:', error);
      return null;
    }
  }

  /**
   * Accept a pairing invitation using the actual PairingManager
   */
  public async acceptInvitation(invitation: Invitation): Promise<boolean> {
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ConnectionsModel not ready, cannot accept invitation');
      return false;
    }
    
    const appModel = ModelService.getModel();
    try {
      // Use the actual pairing property and its acceptInvitation method
      if (appModel?.connections?.pairing && typeof appModel.connections.pairing.acceptInvitation === 'function') {
        await appModel.connections.pairing.acceptInvitation(invitation);
        return true;
      }
      return false;
    } catch (error) {
      console.error('[NetworkSettingsService] Error accepting invitation:', error);
      return false;
    }
  }

  /**
   * Accept a pairing invitation from URL - using connectUsingInvitation if available
   */
  public async acceptInvitationFromUrl(invitationUrl: string): Promise<boolean> {
    console.log('[NetworkSettingsService] 🔍 acceptInvitationFromUrl called with URL:', invitationUrl);
    
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ❌ ConnectionsModel not ready, cannot accept invitation from URL');
      return false;
    }
    console.log('[NetworkSettingsService] ✅ ConnectionsModel is ready');
    
    const appModel = ModelService.getModel();
    console.log('[NetworkSettingsService] 🔍 AppModel available:', !!appModel);
    console.log('[NetworkSettingsService] 🔍 AppModel.connections available:', !!appModel?.connections);
    console.log('[NetworkSettingsService] 🔍 AppModel.connections.pairing available:', !!appModel?.connections?.pairing);
    
    if (appModel?.connections?.pairing) {
      console.log('[NetworkSettingsService] 🔍 Available pairing methods:', Object.getOwnPropertyNames(appModel.connections.pairing));
      console.log('[NetworkSettingsService] 🔍 connectUsingInvitation method type:', typeof appModel.connections.pairing.connectUsingInvitation);
    }
    
    try {
      // Parse the invitation from URL and use connectUsingInvitation
      if (appModel?.connections?.pairing && typeof appModel.connections.pairing.connectUsingInvitation === 'function') {
        console.log('[NetworkSettingsService] ✅ connectUsingInvitation method found');
        
        // Extract invitation data from URL
        console.log('[NetworkSettingsService] 🔍 Parsing URL for invitation data...');
        const urlParts = invitationUrl.split('#');
        console.log('[NetworkSettingsService] 🔍 URL parts count:', urlParts.length);
        
        if (urlParts.length > 1) {
          console.log('[NetworkSettingsService] 🔍 Fragment part:', urlParts[1]);
          
          try {
            const invitationData = JSON.parse(decodeURIComponent(urlParts[1]));
            console.log('[NetworkSettingsService] ✅ Parsed invitation data:', invitationData);
            console.log('[NetworkSettingsService] 🔍 Invitation data keys:', Object.keys(invitationData));
            
            console.log('[NetworkSettingsService] 🚀 Calling connectUsingInvitation...');
            
            // Get the current user's person ID (required parameter)
            let myPersonId;
            try {
              if (appModel.leuteModel && typeof appModel.leuteModel.myMainIdentity === 'function') {
                myPersonId = await appModel.leuteModel.myMainIdentity();
                console.log('[NetworkSettingsService] 🔍 Got myPersonId:', myPersonId);
              } else {
                console.error('[NetworkSettingsService] ❌ Cannot get myMainIdentity from leuteModel');
                return false;
              }
            } catch (personIdError) {
              console.error('[NetworkSettingsService] ❌ Error getting myPersonId:', personIdError);
              return false;
            }
            
            const result = await appModel.connections.pairing.connectUsingInvitation(invitationData, myPersonId);
            console.log('[NetworkSettingsService] 🔍 connectUsingInvitation result:', result);
            console.log('[NetworkSettingsService] 🔍 Result type:', typeof result);
            console.log('[NetworkSettingsService] 🔍 Result truthy:', !!result);
            
            this.onConnectionsChanged.emit();
            const finalResult = !!result;
            console.log('[NetworkSettingsService] 🎯 Final return value:', finalResult);
            return finalResult;
          } catch (parseError) {
            console.error('[NetworkSettingsService] ❌ Error parsing invitation data:', parseError);
            return false;
          }
        } else {
          console.error('[NetworkSettingsService] ❌ URL does not contain invitation fragment');
          return false;
        }
      } else {
        console.error('[NetworkSettingsService] ❌ connectUsingInvitation method not found or not a function');
        return false;
      }
    } catch (error) {
      console.error('[NetworkSettingsService] ❌ Error accepting invitation from URL:', error);
      console.error('[NetworkSettingsService] ❌ Error stack:', error instanceof Error ? error.stack : 'No stack trace available');
      return false;
    }
  }

  /**
   * Enable connections to a person using actual ConnectionsModel method
   */
  public async enableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean> {
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ConnectionsModel not ready, cannot enable connections to person');
      return false;
    }
    
    const appModel = ModelService.getModel();
    try {
      if (appModel?.connections && typeof appModel.connections.enableConnectionsToPerson === 'function') {
        await appModel.connections.enableConnectionsToPerson(personId);
        this.onConnectionsChanged.emit();
        return true;
      }
      return false;
    } catch (error) {
      console.error('[NetworkSettingsService] Error enabling connections to person:', error);
      return false;
    }
  }

  /**
   * Disable connections to a person using actual ConnectionsModel method
   */
  public async disableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean> {
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ConnectionsModel not ready, cannot disable connections to person');
      return false;
    }
    
    const appModel = ModelService.getModel();
    try {
      if (appModel?.connections && typeof appModel.connections.disableConnectionsToPerson === 'function') {
        await appModel.connections.disableConnectionsToPerson(personId);
        this.onConnectionsChanged.emit();
        return true;
      }
      return false;
    } catch (error) {
      console.error('[NetworkSettingsService] Error disabling connections to person:', error);
      return false;
    }
  }

  /**
   * Check if connected to a person - use connectionsInfo to check
   */
  public isConnectedToPerson(personId: SHA256IdHash<Person>): boolean {
    if (!this.isConnectionsModelReady()) {
      console.log('[NetworkSettingsService] ConnectionsModel not ready, returning false for isConnectedToPerson');
      return false;
    }
    
    const appModel = ModelService.getModel();
    try {
      if (appModel?.connections && typeof appModel.connections.connectionsInfo === 'function') {
        const connections = appModel.connections.connectionsInfo();
        // Check if any connection exists for this person
        return connections.some((conn: any) => conn.remotePersonId === personId);
      }
      return false;
    } catch (error) {
      console.warn('[NetworkSettingsService] Could not check person connection:', error);
      return false;
    }
  }

  /**
   * Run network diagnostics - use connectionsInfo and debugDump
   */
  public runNetworkDiagnostics(): any {
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ConnectionsModel not ready, cannot run network diagnostics');
      return null;
    }
    
    const appModel = ModelService.getModel();
    try {
      const diagnostics = {
        onlineState: appModel?.connections?.onlineState || false,
        connections: [],
        debugInfo: null as string | null
      };
      
      if (appModel?.connections && typeof appModel.connections.connectionsInfo === 'function') {
        diagnostics.connections = appModel.connections.connectionsInfo();
      }
      
      if (appModel?.connections && typeof appModel.connections.debugDump === 'function') {
        // debugDump typically logs to console, but we'll capture what we can
        appModel.connections.debugDump('[NetworkSettingsService] Network Diagnostics');
        diagnostics.debugInfo = 'Debug information logged to console';
      }
      
      return diagnostics;
    } catch (error) {
      console.error('[NetworkSettingsService] Error running network diagnostics:', error);
      return null;
    }
  }

  /**
   * Debug dump connections
   */
  public debugDumpConnections(): void {
    if (!this.isConnectionsModelReady()) {
      console.warn('[NetworkSettingsService] ConnectionsModel not ready, cannot debug dump connections');
      return;
    }
    
    const appModel = ModelService.getModel();
    try {
      if (appModel?.connections && typeof appModel.connections.debugDump === 'function') {
        appModel.connections.debugDump();
      }
    } catch (error) {
      console.error('[NetworkSettingsService] Error dumping connections:', error);
    }
  }

  /**
   * Debug ConnectionsModel and CommServer registration status
   * This can be called from UI to diagnose connection issues
   */
  public async debugCommServerStatus(): Promise<void> {
    console.log('[NetworkSettingsService] 🔍 Debugging CommServer registration status...');
    
    const appModel = ModelService.getModel();
    if (!appModel) {
      console.log('[NetworkSettingsService] ❌ No AppModel available');
      return;
    }
    
    // Call the AppModel's debug method if available
    if (typeof (appModel as any).debugCommServerRegistration === 'function') {
      await (appModel as any).debugCommServerRegistration();
    } else {
      console.log('[NetworkSettingsService] ❌ AppModel.debugCommServerRegistration method not available');
    }
  }
}

/**
 * Get the NetworkSettingsService singleton instance
 */
export function getNetworkSettingsService(): NetworkSettingsService {
  return NetworkSettingsService.getInstance();
}

export default {
  getNetworkSettingsService
}; 
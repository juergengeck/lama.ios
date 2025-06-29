import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { ModelService } from './ModelService';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';

/**
 * NetworkSettingsService
 * 
 * React interface for network settings and connection operations.
 * UPDATED: Now uses CommServerManager instead of ConnectionsModel to eliminate duplication.
 * 
 * NOTE: CommServerManager provides the single connection system for lama.
 */
export class NetworkSettingsService {
  private static _instance: NetworkSettingsService | null = null;
  private _deviceSettingsService: any = null;
  private _commServerReadyLogged = false;

  // Events for network state changes
  public readonly onNetworkStateChanged = new OEvent<(isConnected: boolean) => void>();
  public readonly onConnectionsChanged = new OEvent<() => void>();
  public readonly onDeviceDiscoveryChanged = new OEvent<() => void>();
  public readonly onCommServerUrlChanged = new OEvent<(url: string) => void>();

  /**
   * Private constructor - use getInstance() instead
   */
  private constructor() {
    // Get device settings service from app model
    const appModel = ModelService.getModel();
    if (appModel && appModel.services instanceof Map) {
      this._deviceSettingsService = appModel.services.get('deviceSettings') || null;
    }
    
    console.log('[NetworkSettingsService] Full-featured service initialized - using CommServerManager');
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
   * Check if CommServerManager is ready for use
   * UPDATED: Now checks CommServerManager instead of ConnectionsModel
   */
  private isCommServerManagerReady(): boolean {
    const appModel = ModelService.getModel();
    
    // Basic existence checks
    if (!appModel?.commServerManager) {
      console.log('[NetworkSettingsService] ❌ CommServerManager not ready: appModel.commServerManager does not exist');
      return false;
    }
    
    // Check AppModel initialization state
    if (!appModel.state || appModel.state.currentState !== 'Initialised') {
      console.log(`[NetworkSettingsService] ❌ CommServerManager not ready: AppModel state is '${appModel.state?.currentState}', expected 'Initialised'`);
      return false;
    }
    
    try {
      // Check for required methods on CommServerManager
      const hasRequiredMethods = (
        typeof appModel.commServerManager.getStats === 'function' &&
        typeof appModel.commServerManager.getAllConnections === 'function' &&
        typeof appModel.commServerManager.handleMessage === 'function'
      );
      
      if (!hasRequiredMethods) {
        console.log('[NetworkSettingsService] ❌ CommServerManager not ready: Required methods missing');
        return false;
      }
      
      // Only log success once per session to reduce noise
      if (!this._commServerReadyLogged) {
        console.log('[NetworkSettingsService] ✅ CommServerManager is ready');
        this._commServerReadyLogged = true;
      }
      return true;
    } catch (error) {
      console.error('[NetworkSettingsService] ❌ CommServerManager not ready: Error checking methods:', error);
      return false;
    }
  }

  /**
   * Get connection status from CommServerManager
   */
  public isLeuteConnected(): boolean {
    const appModel = ModelService.getModel();
    if (!appModel) {
      console.log('[NetworkSettingsService] AppModel not ready, returning false for isLeuteConnected');
      return false;
    }
    
    try {
      // Use CommServerManager to check connection status
      if (appModel.getCommServerStats) {
        const stats = appModel.getCommServerStats();
        return stats.authenticatedConnections > 0;
      }
      return false;
    } catch (error) {
      console.warn('[NetworkSettingsService] Could not check connection status:', error);
      return false;
    }
  }

  /**
   * Get current connections from ConnectionsModel via TransportManager
   * Transforms raw connection data into the structure expected by the UI
   */
  public getConnections(): any[] {
    const appModel = ModelService.getModel();
    if (!appModel) {
      console.log('[NetworkSettingsService] AppModel not available, returning empty array');
      return [];
    }
    
    try {
      // Check if ConnectionsModel is available and initialized
      if (!appModel.connections) {
        console.log('[NetworkSettingsService] ConnectionsModel not available yet, returning empty array');
        return [];
      }
      
      if (typeof appModel.connections.connectionsInfo !== 'function') {
        console.log('[NetworkSettingsService] ConnectionsModel.connectionsInfo not available yet, returning empty array');
        return [];
      }
      
      const rawConnections = appModel.connections.connectionsInfo();
      if (!Array.isArray(rawConnections)) {
        console.warn('[NetworkSettingsService] ConnectionsModel.connectionsInfo() returned non-array:', typeof rawConnections);
        return [];
      }
      
      // Transform raw connection data into the structure expected by the UI
      const transformedConnections = rawConnections.map(conn => {
        // Ensure each connection has the summary structure the UI expects
        if (!conn.summary) {
          conn.summary = {
            activeConnections: conn.isConnected ? 1 : 0,
            totalConnections: 1
          };
        }
        return conn;
      });
      
      console.log('[NetworkSettingsService] ConnectionsModel connections:', transformedConnections.length);
      return transformedConnections;
      
    } catch (error) {
      console.warn('[NetworkSettingsService] Could not get connections:', error instanceof Error ? error.message : String(error));
      return [];
    }
  }

  /**
   * Enable all connections (this is what "connect to leute" should do)
   */
  public async connectToLeute(): Promise<boolean> {
    const appModel = ModelService.getModel();
    if (!appModel) {
      console.warn('[NetworkSettingsService] AppModel not ready, cannot connect to leute');
      return false;
    }
    
    try {
      // With our new CommServerManager, connections are automatically managed
      console.log('[NetworkSettingsService] CommServerManager handles connections automatically');
      
      if (appModel.getCommServerStats) {
        const stats = appModel.getCommServerStats();
        console.log('[NetworkSettingsService] CommServer stats:', stats);
        this.onConnectionsChanged.emit();
        return stats.commServerConnections > 0;
      }
      return false;
    } catch (error) {
      console.error('[NetworkSettingsService] Error checking CommServer connection state:', error);
      return false;
    }
  }

  /**
   * Disconnect from leute.one
   */
  public async disconnectFromLeute(): Promise<void> {
    const appModel = ModelService.getModel();
    if (!appModel) {
      console.warn('[NetworkSettingsService] AppModel not ready, cannot disconnect from leute');
      return;
    }
    
    try {
      if (appModel.commServerManager) {
        await appModel.commServerManager.shutdown();
        this.onNetworkStateChanged.emit(false);
      }
    } catch (error) {
      console.error('[NetworkSettingsService] Error disconnecting from leute:', error);
      throw error;
    }
  }

  /**
   * Check if device discovery is enabled
   * UPDATED: Device discovery is handled by CommServerManager automatically
   */
  public isDeviceDiscoveryEnabled(): boolean {
    // CommServerManager handles discovery automatically when connected
    return this.isLeuteConnected();
  }

  /**
   * Set device discovery enabled state
   * UPDATED: Device discovery is handled by CommServerManager automatically
   */
  public async setDeviceDiscoveryEnabled(enabled: boolean): Promise<void> {
    // CommServerManager handles discovery automatically
    console.log(`[NetworkSettingsService] Device discovery is handled automatically by CommServerManager: ${enabled}`);
    this.onDeviceDiscoveryChanged.emit();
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
    if (!this.isCommServerManagerReady()) {
      console.warn('[NetworkSettingsService] CommServerManager not ready, cannot set leute connections enabled');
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
   * Accept a pairing invitation using CommServerManager
   * UPDATED: Now uses CommServerManager instead of ConnectionsModel
   */
  public async acceptInvitation(invitation: Invitation): Promise<boolean> {
    if (!this.isCommServerManagerReady()) {
      console.warn('[NetworkSettingsService] CommServerManager not ready, cannot accept invitation');
      return false;
    }
    
    const appModel = ModelService.getModel();
    try {
      // Use InviteManager which works with CommServerManager
      if (appModel?.inviteManager && typeof appModel.inviteManager.connectUsingInvitation === 'function') {
        await appModel.inviteManager.connectUsingInvitation(invitation);
        this.onConnectionsChanged.emit();
        return true;
      }
      return false;
    } catch (error) {
      console.error('[NetworkSettingsService] Error accepting invitation:', error);
      return false;
    }
  }

  /**
   * Accept a pairing invitation from URL - Simplified approach using core pairing
   * Just use the core connectUsingInvitation directly like one.leute does
   */
  public async acceptInvitationFromUrl(invitationUrl: string): Promise<boolean> {
    console.log('[NetworkSettingsService] 🔍 acceptInvitationFromUrl called with URL:', invitationUrl);
    
    if (!this.isCommServerManagerReady()) {
      console.warn('[NetworkSettingsService] ❌ CommServerManager not ready, cannot accept invitation from URL');
      return false;
    }
    
    const appModel = ModelService.getModel();
    if (!appModel?.inviteManager) {
      console.error('[NetworkSettingsService] ❌ InviteManager not available');
      return false;
    }

    try {
      // Extract invitation data from URL  
      const invitationData = this.parseInvitationUrl(invitationUrl);
      
      if (!invitationData.token || !invitationData.publicKey || !invitationData.url) {
        console.error('[NetworkSettingsService] ❌ Invalid invitation data in URL');
        return false;
      }
      
      const myPersonId = await appModel.leuteModel.myMainIdentity();
      
      // Use InviteManager - follows one.leute pattern (Promise<void>, throws on failure)
      await appModel.inviteManager.connectUsingInvitation(invitationData);
      console.log('[NetworkSettingsService] ✅ connectUsingInvitation completed successfully');
      this.onConnectionsChanged.emit();
      return true;
      
    } catch (error: any) {
      console.error('[NetworkSettingsService] ❌ Failed to accept invitation from URL:', {
        message: error.message,
        name: error.name
      });
      return false;
    }
  }

  /**
   * Parse invitation URL to extract invitation data
   * Maps edda.one format to ConnectionsModel format
   */
  private parseInvitationUrl(invitationUrl: string): any {
    const urlParts = invitationUrl.split('#');
    if (urlParts.length <= 1) {
      throw new Error('URL does not contain invitation fragment');
    }
    
    const rawData = JSON.parse(decodeURIComponent(urlParts[1]));
    
    // Map edda.one format to ConnectionsModel format
    // edda.one uses 'url', but support 'commServerUrl' as fallback
    return {
      token: rawData.token,
      publicKey: rawData.publicKey,
      url: rawData.url || rawData.commServerUrl  // Prioritize 'url' over 'commServerUrl'
    };
  }

  /**
   * Enable connections to a person using CommServerManager
   * UPDATED: CommServerManager handles connections automatically
   */
  public async enableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean> {
    if (!this.isCommServerManagerReady()) {
      console.warn('[NetworkSettingsService] CommServerManager not ready, cannot enable connections to person');
      return false;
    }
    
    try {
      // CommServerManager handles connections automatically when pairing succeeds
      console.log(`[NetworkSettingsService] CommServerManager handles connections automatically for person: ${personId}`);
      this.onConnectionsChanged.emit();
      return true;
    } catch (error) {
      console.error('[NetworkSettingsService] Error enabling connections to person:', error);
      return false;
    }
  }

  /**
   * Disable connections to a person using CommServerManager
   * UPDATED: CommServerManager handles connections automatically
   */
  public async disableConnectionsToPerson(personId: SHA256IdHash<Person>): Promise<boolean> {
    if (!this.isCommServerManagerReady()) {
      console.warn('[NetworkSettingsService] CommServerManager not ready, cannot disable connections to person');
      return false;
    }
    
    try {
      // CommServerManager handles connection management automatically
      console.log(`[NetworkSettingsService] CommServerManager handles connection management automatically for person: ${personId}`);
      this.onConnectionsChanged.emit();
      return true;
    } catch (error) {
      console.error('[NetworkSettingsService] Error disabling connections to person:', error);
      return false;
    }
  }

  /**
   * Check if connected to a person using CommServerManager
   * UPDATED: Now uses CommServerManager connections
   */
  public isConnectedToPerson(personId: SHA256IdHash<Person>): boolean {
    if (!this.isCommServerManagerReady()) {
      console.log('[NetworkSettingsService] CommServerManager not ready, returning false for isConnectedToPerson');
      return false;
    }
    
    const appModel = ModelService.getModel();
    try {
      if (appModel?.commServerManager) {
        const connections = appModel.commServerManager.getAllConnections();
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
   * Run network diagnostics using CommServerManager
   * UPDATED: Now uses CommServerManager stats and connections
   */
  public runNetworkDiagnostics(): any {
    if (!this.isCommServerManagerReady()) {
      console.warn('[NetworkSettingsService] CommServerManager not ready, cannot run network diagnostics');
      return null;
    }
    
    const appModel = ModelService.getModel();
    try {
      const diagnostics = {
        onlineState: this.isLeuteConnected(),
        connections: [] as any[],
        commServerStats: null as any,
        debugInfo: 'CommServerManager diagnostics'
      };
      
      if (appModel?.commServerManager) {
        diagnostics.connections = appModel.commServerManager.getAllConnections();
        diagnostics.commServerStats = appModel.commServerManager.getStats();
      }
      
      return diagnostics;
    } catch (error) {
      console.error('[NetworkSettingsService] Error running network diagnostics:', error);
      return null;
    }
  }

  /**
   * Get edda domain from settings
   */
  public getEddaDomain(): string {
    const appModel = ModelService.getModel();
    if (appModel?.propertyTree) {
      try {
        // Try to get from property tree first
        const savedDomain = appModel.propertyTree.getValue('eddaDomain');
        if (savedDomain) {
          return savedDomain;
        }
      } catch (error) {
        console.warn('[NetworkSettingsService] Could not get edda domain from property tree:', error);
      }
    }
    
    // Return default domain if not found
    return 'edda.dev.refinio.one';
  }

  /**
   * Set edda domain in settings
   */
  public async setEddaDomain(domain: string): Promise<void> {
    const appModel = ModelService.getModel();
    if (!appModel?.propertyTree) {
      throw new Error('PropertyTree not available');
    }
    
    try {
      // Save to property tree
      await appModel.propertyTree.setValue('eddaDomain', domain);
      console.log('[NetworkSettingsService] Edda domain saved:', domain);
    } catch (error) {
      console.error('[NetworkSettingsService] Error saving edda domain:', error);
      throw error;
    }
  }

  /**
   * Get current CommServer URL from settings
   */
  public getCommServerUrl(): string {
    const appModel = ModelService.getModel();
    if (appModel?.propertyTree) {
      try {
        // Try to get from property tree first
        const savedUrl = appModel.propertyTree.getValue('commServerUrl');
        if (savedUrl) {
          return savedUrl;
        }
      } catch (error) {
        console.warn('[NetworkSettingsService] Could not get CommServer URL from property tree:', error);
      }
    }
    
    // Return default URL if not found
    return 'wss://comm10.dev.refinio.one';
  }

  /**
   * Set CommServer URL in settings
   */
  public async setCommServerUrl(url: string): Promise<void> {
    const appModel = ModelService.getModel();
    if (!appModel?.propertyTree) {
      throw new Error('PropertyTree not available');
    }
    
    try {
      // Validate URL format
      if (!url.startsWith('wss://') && !url.startsWith('ws://')) {
        throw new Error('CommServer URL must start with wss:// or ws://');
      }
      
      // Save to property tree
      await appModel.propertyTree.setValue('commServerUrl', url);
      console.log('[NetworkSettingsService] CommServer URL saved:', url);
      
      // Emit change event
      this.onCommServerUrlChanged.emit(url);
    } catch (error) {
      console.error('[NetworkSettingsService] Error saving CommServer URL:', error);
      throw error;
    }
  }

  /**
   * Reset CommServer URL to default
   */
  public async resetCommServerUrl(): Promise<void> {
    const defaultUrl = 'wss://comm10.dev.refinio.one';
    await this.setCommServerUrl(defaultUrl);
  }

  /**
   * Debug dump connections using CommServerManager
   * UPDATED: Now uses CommServerManager connection info
   */
  public debugDumpConnections(): void {
    if (!this.isCommServerManagerReady()) {
      console.warn('[NetworkSettingsService] CommServerManager not ready, cannot debug dump connections');
      return;
    }
    
    const appModel = ModelService.getModel();
    try {
      if (appModel?.commServerManager) {
        const connections = appModel.commServerManager.getAllConnections();
        const stats = appModel.commServerManager.getStats();
        console.log('[NetworkSettingsService] CommServer connections:', connections);
        console.log('[NetworkSettingsService] CommServer stats:', stats);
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
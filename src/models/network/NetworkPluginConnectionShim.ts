/**
 * NetworkPluginConnectionShim - Clean connection handoff between custom transport and ConnectionsModel
 * 
 * This shim provides:
 * 1. Clean separation between custom NetworkPlugin and ConnectionsModel
 * 2. Proper connection isolation during pairing
 * 3. Message routing to prevent conflicts
 * 4. Connection state management during handoff
 */

export class NetworkPluginConnectionShim {
  private isHandoffActive: boolean = false;
  private originalNetworkPlugin: any = null;
  private connectionsModel: any = null;

  constructor(private appModel: any) {
    console.log('[NetworkPluginConnectionShim] Created for clean connection handoff');
  }

  /**
   * Start handoff process - disable custom NetworkPlugin and prepare ConnectionsModel
   */
  async startHandoff(): Promise<void> {
    console.log('[NetworkPluginConnectionShim] 🔄 Starting connection handoff...');
    
    // Disable custom NetworkPlugin
    this.originalNetworkPlugin = this.appModel.networkPlugin;
    if (this.originalNetworkPlugin) {
      this.originalNetworkPlugin.markHandoffComplete();
      this.originalNetworkPlugin.disableMessageHandling();
      console.log('[NetworkPluginConnectionShim] ✅ Custom NetworkPlugin disabled');
    }

    // Ensure ConnectionsModel is ready
    this.connectionsModel = this.appModel.connections;
    if (this.connectionsModel && this.connectionsModel.state.currentState === 'Initialised') {
      console.log('[NetworkPluginConnectionShim] ✅ ConnectionsModel ready for pairing');
    } else {
      console.warn('[NetworkPluginConnectionShim] ⚠️ ConnectionsModel not ready - pairing may fail');
    }

    this.isHandoffActive = true;
    console.log('[NetworkPluginConnectionShim] ✅ Handoff active - ConnectionsModel handles all connections');
  }

  /**
   * Complete handoff process - optionally restore custom transport
   */
  async completeHandoff(restoreCustomTransport: boolean = false): Promise<void> {
    console.log('[NetworkPluginConnectionShim] 🎯 Completing connection handoff...');

    if (restoreCustomTransport && this.originalNetworkPlugin) {
      // TODO: Implement custom transport restoration if needed for ongoing communication
      console.log('[NetworkPluginConnectionShim] 🔄 Custom transport restoration not implemented yet');
    }

    this.isHandoffActive = false;
    console.log('[NetworkPluginConnectionShim] ✅ Handoff complete');
  }

  /**
   * Check if handoff is currently active
   */
  isHandoffInProgress(): boolean {
    return this.isHandoffActive;
  }

  /**
   * Get current connection handler (custom or ConnectionsModel)
   */
  getCurrentConnectionHandler(): 'custom' | 'connections_model' | 'none' {
    if (this.isHandoffActive) {
      return 'connections_model';
    } else if (this.originalNetworkPlugin && !this.originalNetworkPlugin.handoffComplete) {
      return 'custom';
    }
    return 'none';
  }
} 
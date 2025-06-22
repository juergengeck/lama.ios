/**
 * ProtocolFlowManager - Orchestrates the connection protocol phases
 * 
 * Manages the sequential execution of connection phases and provides
 * centralized control flow for the CommServer protocol.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { AppModel } from '../AppModel';
import type { 
  PhaseResult, 
  PhaseError, 
  PhaseContext, 
  ConnectionPhaseType, 
  ConnectionState,
  PhaseMetrics 
} from './phases/types';

import { 
  RegistrationPhase,
  AuthenticationPhase,
  PairingPhase,
  HandoverPhase,
  EncryptionPhase,
  CompletionPhase
} from './phases';

export class ProtocolFlowManager {
  // Event emitters for external monitoring
  public readonly onPhaseStart = new OEvent<(phase: ConnectionPhaseType) => void>();
  public readonly onPhaseComplete = new OEvent<(phase: ConnectionPhaseType, result: PhaseResult) => void>();
  public readonly onPhaseError = new OEvent<(phase: ConnectionPhaseType, error: PhaseError) => void>();
  public readonly onFlowComplete = new OEvent<(connectionId: string, success: boolean) => void>();
  public readonly onPairingRequest = new OEvent<(request: any) => void>();

  // Phase instances
  private registrationPhase = new RegistrationPhase();
  private authenticationPhase = new AuthenticationPhase();
  private pairingPhase = new PairingPhase();
  private handoverPhase = new HandoverPhase();
  private encryptionPhase = new EncryptionPhase();
  private completionPhase = new CompletionPhase();

  // Connection management
  private activeConnections = new Map<string, ConnectionState>();
  private commServerManager: any; // Reference to CommServerManager for events
  private appModel?: AppModel; // Reference to AppModel for accessing one.models
  private phaseOrder: ConnectionPhaseType[] = [
    'registration',
    'authentication', 
    'pairing',
    'handover',
    'encryption',
    'completion'
  ];

  // REMOVED: Connection wrappers - using ConnectionsModel.pairing instead

  constructor() {
    this.setupPhaseEventHandlers();
  }

  /**
   * Set the CommServerManager reference for event emission
   */
  public setCommServerManager(commServerManager: any): void {
    this.commServerManager = commServerManager;
  }

  /**
   * Set the AppModel reference for accessing one.models
   */
  public setAppModel(appModel: AppModel): void {
    this.appModel = appModel;
  }

  /**
   * Start the protocol flow for a new connection
   */
  public async startFlow(context: PhaseContext): Promise<void> {
    console.log('[ProtocolFlowManager] 🚀 Starting protocol flow for connection:', context.connectionId);

    const connectionState: ConnectionState = {
      currentPhase: 'registration',
      completedPhases: [],
      context: { ...context },
      metrics: [],
      isComplete: false,
      hasError: false
    };

    this.activeConnections.set(context.connectionId, connectionState);

    // Start with registration phase
    await this.executeNextPhase(context.connectionId);
  }

  /**
   * Handle incoming message for a specific connection
   */
  public async handleMessage(connectionId: string, message: any): Promise<void> {
    const connectionState = this.activeConnections.get(connectionId);
    if (!connectionState) {
      console.warn('[ProtocolFlowManager] ⚠️ Received message for unknown connection:', connectionId);
      return;
    }

    console.log('[ProtocolFlowManager] 📥 Handling message for connection:', connectionId, 'phase:', connectionState.currentPhase);

    // CRITICAL: If we have completed person/instance exchange, let ConnectionsModel handle messages
    if (connectionState.context.protocolExchangeComplete) {
      console.log('[ProtocolFlowManager] 🔄 Protocol exchange complete - routing message to ConnectionsModel');
      
      // Route JSON messages to the connection wrapper for PairingManager to handle
      if (typeof message === 'string' || (typeof message === 'object' && !ArrayBuffer.isView(message) && !(message instanceof ArrayBuffer))) {
        let parsedMessage = message;
        if (typeof message === 'string') {
          try {
            parsedMessage = JSON.parse(message);
          } catch (error) {
            console.error('[ProtocolFlowManager] Failed to parse JSON message:', error);
            return;
          }
        }
        
        if (connectionState.context.connectionWrapper && connectionState.context.connectionWrapper._injectMessage) {
          console.log('[ProtocolFlowManager] 🔄 Injecting message into ConnectionsModel connection wrapper');
          connectionState.context.connectionWrapper._injectMessage(parsedMessage);
        } else {
          console.warn('[ProtocolFlowManager] ⚠️ No connection wrapper available for message injection');
        }
      } else {
        console.log('[ProtocolFlowManager] 🔄 Binary message - ConnectionsModel should handle via its own transport');
      }
      
      return;
    }

    // Store message in connection context for phases to access
    if (!connectionState.context.pendingMessages) {
      connectionState.context.pendingMessages = [];
    }
    connectionState.context.pendingMessages.push(message);

    // Handle keep-alive and maintenance messages gracefully
    if (message.command === 'keep_alive' || message.command === 'ping') {
      console.log('[ProtocolFlowManager] 💓 Received keep-alive/ping message - acknowledging');
      return;
    }

    // Handle person/instance exchange messages (before phase routing)
    if (message.command === 'person_id_object' || message.command === 'keys_object' || message.command === 'instance_id_object') {
      console.log('[ProtocolFlowManager] 📥 Received protocol exchange message:', message.command);
      
      if (message.command === 'person_id_object' && connectionState.context.waitingForPersonId) {
        console.log('[ProtocolFlowManager] ✅ Received peer person_id_object');
        connectionState.context.peerPersonIdObject = message.obj;
        connectionState.context.waitingForPersonId = false;
        
        // Now that we have peer's person_id_object, proceed to keys exchange
        await this.continueToKeysExchange(connectionId, connectionState);
        return;
      }
      
      if (message.command === 'keys_object' && connectionState.context.waitingForKeys) {
        console.log('[ProtocolFlowManager] ✅ Received peer keys_object');
        connectionState.context.peerKeysObject = message.obj;
        connectionState.context.waitingForKeys = false;
        
        // Now that we have peer's keys_object, proceed to key challenge
        await this.handleKeyChallenge(connectionId, connectionState);
        return;
      }
      
      if (message.command === 'instance_id_object' && connectionState.context.waitingForInstanceId) {
        console.log('[ProtocolFlowManager] ✅ Received peer instance_id_object');
        connectionState.context.peerInstanceIdObject = message.obj;
        connectionState.context.waitingForInstanceId = false;
        
        // Protocol exchange complete!
        console.log('[ProtocolFlowManager] 🎉 Person/Instance exchange protocol completed successfully!');
        this.onFlowComplete.emit(connectionId, true);
        return;
      }
    }

    // Skip binary data handling - connection already handed off to ConnectionsModel after communication_ready
    if (message.command === 'binary_data' || message.command === 'binary_protocol_data') {
      console.log('[ProtocolFlowManager] 📦 Received binary data - connection already handed off to ConnectionsModel');
      console.log('[ProtocolFlowManager] 🔍 ConnectionsModel should handle this binary protocol automatically');
      return;
    }

    // Skip routing messages to connection wrapper - using ConnectionsModel.pairing instead
    const context = this.activeConnections.get(connectionId)?.context;
    if (context?.protocolExchangeComplete) {
      console.log(`[ProtocolFlowManager] ⏩ Protocol exchange complete - ignoring message: ${message.command}`);
      return;
    }

    // Special handling for communication_request - this is an incoming pairing request
    if (message.command === 'communication_request') {
      console.log('[ProtocolFlowManager] 🤝 Received communication_request - routing to ConnectionsModel.pairing');
      console.log(`[ProtocolFlowManager] 🔍   - Source: ${message.sourcePublicKey?.slice(0, 16)}...`);
      console.log(`[ProtocolFlowManager] 🔍   - Target: ${message.targetPublicKey?.slice(0, 16)}...`);
      
      // Validate the communication_request
      if (!message.sourcePublicKey || !message.targetPublicKey) {
        console.error('[ProtocolFlowManager] ❌ Invalid communication_request: missing public keys');
        return;
      }
      
      // Check if the target public key matches ours
      if (message.targetPublicKey !== connectionState.context.myPublicKey) {
        console.error('[ProtocolFlowManager] ❌ Invalid communication_request: target public key mismatch');
        console.error('[ProtocolFlowManager] Expected:', connectionState.context.myPublicKey?.slice(0, 16) + '...');
        console.error('[ProtocolFlowManager] Received:', message.targetPublicKey?.slice(0, 16) + '...');
        return;
      }
      
      // Store pairing context
      connectionState.context.remotePublicKey = message.sourcePublicKey;
      connectionState.context.targetPublicKey = message.targetPublicKey;
      
      // Transition to pairing phase if we're not already there
      if (connectionState.currentPhase !== 'pairing') {
        console.log('[ProtocolFlowManager] 🔄 Transitioning from', connectionState.currentPhase, 'to pairing phase');
        connectionState.currentPhase = 'pairing';
      }

      // Handle the communication request with proper protocol exchange
      await this.handleCommunicationRequest(connectionId, message.sourcePublicKey, message.targetPublicKey);
      return;
    }

    // Route message to appropriate phase
    switch (connectionState.currentPhase) {
      case 'authentication':
        // AuthenticationPhase handles messages internally via waitForMessage()
        // No external message injection needed
        break;
      case 'pairing':
        const handled = this.pairingPhase.handleMessage(message, connectionState.context);
        if (handled && message.command === 'communication_request') {
          // Pairing request received, proceed to handover
          connectionState.context.remotePublicKey = message.sourcePublicKey;
          connectionState.context.remotePersonId = message.sourcePersonId;
          this.executeNextPhase(connectionId);
        }
        // Note: person/instance exchange messages are handled above, before phase routing
        break;
      case 'encryption':
        // Handle messages during encryption phase
        const encryptionHandled = this.encryptionPhase.handleMessage(message, connectionState.context);
        if (!encryptionHandled) {
          console.log('[ProtocolFlowManager] 📝 Message not handled by encryption phase:', message.command);
        }
        break;
      default:
        console.log('[ProtocolFlowManager] 📝 Message not handled in current phase:', connectionState.currentPhase);
    }
  }

  /**
   * Check if we can continue with the next step of the exchange protocol
   */
  private async checkAndContinueExchange(connectionId: string, connectionState: any): Promise<void> {
    // Step 1: Person ID exchange
    if (connectionState.context.personExchangeStep === 'sending_person' && 
        !connectionState.context.waitingForPersonResponse) {
      console.log('[ProtocolFlowManager] ✅ Person ID exchange complete, sending keys_object');
      connectionState.context.personExchangeStep = 'sending_keys';
      
      // Send keys_object
      const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects');
      const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
      
      const personId = connectionState.context.myPersonId;
      const keysHash = await getDefaultKeys(personId);
      const keysObject = await getObject(keysHash);
      const keysMessage = {
        command: 'keys_object', 
        obj: keysObject
      };
      
      console.log('[ProtocolFlowManager] 📤 Sending keys_object');
      this.sendMessage(connectionId, keysMessage);
      return;
    }

    // Step 2: Keys exchange complete, start key challenge
    if (connectionState.context.personExchangeStep === 'sending_keys' && 
        !connectionState.context.waitingForKeysResponse) {
      console.log('[ProtocolFlowManager] ✅ Keys exchange complete, starting key challenge');
      connectionState.context.personExchangeStep = 'key_challenge';
      
      // Start key challenge/response
      await this.handleKeyChallenge(connectionId, connectionState);
      return;
    }

    // Step 3: Key challenge complete, start instance exchange  
    if (connectionState.context.personExchangeStep === 'instance_exchange' && 
        !connectionState.context.waitingForInstanceResponse) {
      console.log('[ProtocolFlowManager] ✅ Instance exchange complete');
      // Protocol complete - this is handled in the instance_id_object message handler
      return;
    }
  }

  /**
   * Execute the next phase in the protocol flow
   */
  private async executeNextPhase(connectionId: string): Promise<void> {
    const connectionState = this.activeConnections.get(connectionId);
    if (!connectionState || connectionState.isComplete || connectionState.hasError) {
      return;
    }

    const phase = this.getPhaseInstance(connectionState.currentPhase);
    if (!phase) {
      console.error('[ProtocolFlowManager] ❌ Unknown phase:', connectionState.currentPhase);
      return;
    }

    console.log('[ProtocolFlowManager] 🔄 Executing phase:', connectionState.currentPhase);

    try {
      const result = await phase.execute(connectionState.context);
      
      // Record metrics
      const metrics: PhaseMetrics = {
        phase: connectionState.currentPhase,
        duration: Date.now() - connectionState.context.startTime.getTime(),
        success: result.success,
        retryCount: connectionState.context.retryCount || 0,
        errorCode: result.error?.code
      };
      connectionState.metrics.push(metrics);

      if (result.success) {
        // Phase completed successfully
        connectionState.completedPhases.push(connectionState.currentPhase);
        
        // Move to next phase or complete
        if (result.nextPhase) {
          connectionState.currentPhase = result.nextPhase;
          
          // For pairing phase, don't auto-advance - wait for pairing request
          if (result.nextPhase !== 'handover') {
            await this.executeNextPhase(connectionId);
          }
        } else {
          // Flow complete
          this.completeFlow(connectionId, true);
        }
      } else {
        // Phase failed
        console.error('[ProtocolFlowManager] ❌ Phase failed:', connectionState.currentPhase, result.error);
        connectionState.hasError = true;
        connectionState.lastError = result.error;
        this.completeFlow(connectionId, false);
      }

    } catch (error) {
      console.error('[ProtocolFlowManager] ❌ Phase execution error:', error);
      connectionState.hasError = true;
      connectionState.lastError = {
        code: 'PHASE_EXECUTION_ERROR',
        message: `Phase execution failed: ${error instanceof Error ? error.message : String(error)}`,
        phase: connectionState.currentPhase,
        details: error,
        recoverable: false
      };
      this.completeFlow(connectionId, false);
    }
  }

  /**
   * Complete the protocol flow
   */
  private completeFlow(connectionId: string, success: boolean): void {
    const connectionState = this.activeConnections.get(connectionId);
    if (!connectionState) return;

    connectionState.isComplete = true;
    
    console.log('[ProtocolFlowManager] 🎯 Protocol flow completed:', {
      connectionId,
      success,
      completedPhases: connectionState.completedPhases,
      totalDuration: connectionState.metrics.reduce((sum, m) => sum + m.duration, 0)
    });

    this.onFlowComplete.emit(connectionId, success);

    // Clean up after a delay to allow for debugging
    setTimeout(() => {
      this.activeConnections.delete(connectionId);
    }, 30000); // 30 seconds
  }

  /**
   * Get phase instance by type
   */
  private getPhaseInstance(phaseType: ConnectionPhaseType) {
    switch (phaseType) {
      case 'registration': return this.registrationPhase;
      case 'authentication': return this.authenticationPhase;
      case 'pairing': return this.pairingPhase;
      case 'handover': return this.handoverPhase;
      case 'encryption': return this.encryptionPhase;
      case 'completion': return this.completionPhase;
      default: return null;
    }
  }

  /**
   * Setup event handlers for all phases
   */
  private setupPhaseEventHandlers(): void {
    const phases = [
      this.registrationPhase,
      this.authenticationPhase,
      this.pairingPhase,
      this.handoverPhase,
      this.encryptionPhase,
      this.completionPhase
    ];

    phases.forEach(phase => {
      phase.onPhaseStart.listen((phaseType) => {
        this.onPhaseStart.emit(phaseType);
      });

      phase.onPhaseComplete.listen((phaseType, result) => {
        this.onPhaseComplete.emit(phaseType, result);
      });

      phase.onPhaseError.listen((phaseType, error) => {
        this.onPhaseError.emit(phaseType, error);
      });
    });

    // Special handling for pairing requests
    this.pairingPhase.onPairingRequest.listen((request) => {
      this.onPairingRequest.emit(request);
    });
  }

  /**
   * Get connection state for debugging
   */
  public getConnectionState(connectionId: string): ConnectionState | undefined {
    return this.activeConnections.get(connectionId);
  }

  /**
   * Get all active connections
   */
  public getActiveConnections(): string[] {
    return Array.from(this.activeConnections.keys());
  }

  /**
   * Get metrics for a connection
   */
  public getConnectionMetrics(connectionId: string): PhaseMetrics[] {
    const state = this.activeConnections.get(connectionId);
    return state ? state.metrics : [];
  }

  /**
   * Shutdown and cleanup
   */
  public shutdown(): void {
    console.log('[ProtocolFlowManager] 🛑 Shutting down protocol flow manager...');
    this.activeConnections.clear();
  }

  /**
   * Send a message to a specific connection
   */
  private sendMessage(connectionId: string, message: any): void {
    const connectionState = this.activeConnections.get(connectionId);
    if (!connectionState?.context.rawConnection) {
      throw new Error(`No raw connection available for ${connectionId}`);
    }
    
    console.log(`[ProtocolFlowManager] 📤 SEND MESSAGE DEBUG:`);
    console.log(`[ProtocolFlowManager] 📤   - connectionId: ${connectionId}`);
    console.log(`[ProtocolFlowManager] 📤   - message.command: ${message.command}`);
    console.log(`[ProtocolFlowManager] 📤   - networkPlugin available: ${!!connectionState.context.networkPlugin}`);
    console.log(`[ProtocolFlowManager] 📤   - rawConnection available: ${!!connectionState.context.rawConnection}`);
    
    // CRITICAL FIX: Use NetworkPlugin's sendMessage method instead of raw WebSocket
    // This ensures proper encryption handling after the encryption phase
    if (connectionState.context.networkPlugin) {
      console.log(`[ProtocolFlowManager] 📤 Sending via NetworkPlugin: ${message.command}`);
      connectionState.context.networkPlugin.sendMessage(message);
    } else {
      // Fallback to raw connection for early phases (registration/authentication)
      console.log(`[ProtocolFlowManager] 📤 Sending via raw connection: ${message.command}`);
      connectionState.context.rawConnection.send(JSON.stringify(message));
    }
  }

  /**
   * Remove custom pairing protocol - use ConnectionsModel.pairing instead
   * These methods created incompatibility with browser peer (edda.one)
   */
  private async startPersonInstanceExchange(connectionId: string, connectionState: any): Promise<void> {
    console.log('[ProtocolFlowManager] ❌ Custom pairing protocol removed');
    console.log('[ProtocolFlowManager] 🔄 Use ConnectionsModel.pairing.connectUsingInvitation() instead');
    throw new Error('Custom pairing protocol removed - use ConnectionsModel.pairing');
  }

  private async continueToKeysExchange(connectionId: string, connectionState: any): Promise<void> {
    console.log('[ProtocolFlowManager] ❌ Custom keys exchange removed');
    console.log('[ProtocolFlowManager] 🔄 Use ConnectionsModel.pairing instead');
    throw new Error('Custom keys exchange removed - use ConnectionsModel.pairing');
  }

  private async handleKeyChallenge(connectionId: string, connectionState: any): Promise<void> {
    console.log('[ProtocolFlowManager] ❌ Custom key challenge removed');
    console.log('[ProtocolFlowManager] 🔄 Use ConnectionsModel.pairing instead');
    throw new Error('Custom key challenge removed - use ConnectionsModel.pairing');
  }

  /**
   * Handle communication_request and route entire connection to ConnectionsModel
   */
  private async handleCommunicationRequest(
    connectionId: string,
    sourcePublicKey: string,
    targetPublicKey: string
  ): Promise<void> {
    console.log(`[ProtocolFlowManager] 🤝 Received communication_request - routing entire connection to ConnectionsModel`);
    console.log(`[ProtocolFlowManager] 🔍   - Source: ${sourcePublicKey.slice(0, 16)}...`);
    console.log(`[ProtocolFlowManager] 🔍   - Target: ${targetPublicKey.slice(0, 16)}...`);
    
    // Send communication_ready response
    const readyMessage = {
      command: 'communication_ready',
      sourcePublicKey: targetPublicKey, // We are the target, so our key becomes source
      targetPublicKey: sourcePublicKey  // Their key becomes target
    };
    
    // FIXED: Use sendMessage method instead of commServerManager.sendMessage
    this.sendMessage(connectionId, readyMessage);
    console.log(`[ProtocolFlowManager] ✅ Sent communication_ready response`);
    
    // CRITICAL FIX: Immediately hand off the entire connection to ConnectionsModel
    // This allows ConnectionsModel to handle the subsequent 72-byte binary message
    const appModel = this.getAppModel();
    
    console.log('[ProtocolFlowManager] 🔍 DEBUGGING ConnectionsModel structure:');
    console.log('[ProtocolFlowManager] 🔍   - appModel.connections exists:', !!appModel?.connections);
    console.log('[ProtocolFlowManager] 🔍   - appModel.connections type:', typeof appModel?.connections);
    if (appModel?.connections) {
      console.log('[ProtocolFlowManager] 🔍   - connections properties:', Object.keys(appModel.connections));
      console.log('[ProtocolFlowManager] 🔍   - onUnknownConnection exists:', !!appModel.connections.onUnknownConnection);
      console.log('[ProtocolFlowManager] 🔍   - onUnknownConnection type:', typeof appModel.connections.onUnknownConnection);
      console.log('[ProtocolFlowManager] 🔍   - leuteConnectionsModule exists:', !!appModel.connections.leuteConnectionsModule);
      if (appModel.connections.leuteConnectionsModule) {
        console.log('[ProtocolFlowManager] 🔍   - leuteConnectionsModule properties:', Object.keys(appModel.connections.leuteConnectionsModule));
      }
    }
    
    if (appModel?.connections?.onUnknownConnection) {
      console.log('[ProtocolFlowManager] 🔄 Handing off entire connection to ConnectionsModel...');
      
      const connectionState = this.activeConnections.get(connectionId);
      if (connectionState?.context.rawConnection) {
        try {
          // Create a connection wrapper that matches one.models expectations
          // This needs to implement the interface expected by PairingManager.acceptInvitation()
          const messageQueue: any[] = [];
          const messageListeners = new Map<string, Function[]>();
          
          const connectionWrapper = {
            id: connectionId,
            send: (data: any) => {
              console.log(`[ConnectionWrapper] Sending data: ${typeof data === 'string' ? 'JSON' : 'Binary'}`);
              if (connectionState.context.networkPlugin) {
                // Use NetworkPlugin for proper encryption handling
                if (typeof data === 'string') {
                  connectionState.context.networkPlugin.sendMessage(JSON.parse(data));
                } else {
                  connectionState.context.networkPlugin.sendBinaryMessage(connectionId, data);
                }
              } else {
                // Fallback to raw connection
                connectionState.context.rawConnection.send(data);
              }
            },
            close: (reason?: string) => {
              console.log(`[ConnectionWrapper] Closing connection ${connectionId}${reason ? ': ' + reason : ''}`);
              connectionState.context.rawConnection.close();
            },
            remoteAddress: connectionState.context.remoteAddress || 'unknown',
            isConnected: true,
            
            // CRITICAL: Implement promisePlugin() interface required by one.models
            promisePlugin: () => ({
              waitForJSONMessageWithType: async (command: string, typeField: string = 'command') => {
                console.log(`[ConnectionWrapper] Waiting for JSON message with ${typeField}=${command}`);
                
                // Check if we already have a matching message in the queue
                const existingIndex = messageQueue.findIndex(msg => msg && msg[typeField] === command);
                if (existingIndex !== -1) {
                  const message = messageQueue.splice(existingIndex, 1)[0];
                  console.log(`[ConnectionWrapper] Found queued message for ${command}:`, message);
                  return message;
                }
                
                // Wait for a new message
                return new Promise((resolve, reject) => {
                  const timeout = setTimeout(() => {
                    reject(new Error(`Timeout waiting for message with ${typeField}=${command}`));
                  }, 30000); // 30 second timeout
                  
                  const listener = (message: any) => {
                    if (message && message[typeField] === command) {
                      clearTimeout(timeout);
                      const listeners = messageListeners.get(command) || [];
                      const index = listeners.indexOf(listener);
                      if (index > -1) {
                        listeners.splice(index, 1);
                      }
                      console.log(`[ConnectionWrapper] Received expected message for ${command}:`, message);
                      resolve(message);
                    }
                  };
                  
                  if (!messageListeners.has(command)) {
                    messageListeners.set(command, []);
                  }
                  messageListeners.get(command)!.push(listener);
                });
              }
            }),
            
            // Method to inject messages from NetworkPlugin
            _injectMessage: (message: any) => {
              console.log(`[ConnectionWrapper] Injecting message:`, message);
              
              // Check if any listeners are waiting for this message
              let handled = false;
              if (message && message.command) {
                const listeners = messageListeners.get(message.command);
                if (listeners && listeners.length > 0) {
                  const listener = listeners.shift(); // Take the first listener
                  listener!(message);
                  handled = true;
                }
              }
              
              // If no listener handled it, queue it for later
              if (!handled) {
                messageQueue.push(message);
                console.log(`[ConnectionWrapper] Queued message for later processing:`, message);
              }
            },
            
            // Add additional methods that ConnectionsModel might expect
            on: (event: string, callback: Function) => {
              console.log(`[ConnectionWrapper] Event listener added: ${event}`);
              // Forward events from the raw connection if needed
              if (connectionState.context.rawConnection.on) {
                connectionState.context.rawConnection.on(event, callback);
              }
            },
            off: (event: string, callback: Function) => {
              console.log(`[ConnectionWrapper] Event listener removed: ${event}`);
              if (connectionState.context.rawConnection.off) {
                connectionState.context.rawConnection.off(event, callback);
              }
            }
          };
          
          // Get identity information for the handoff
          const myPersonId = connectionState.context.myPersonId;
          const myInstanceId = connectionState.context.myInstanceId;
          
          console.log('[ProtocolFlowManager] 🔄 Calling leuteConnectionsModule.onUnknownConnection for connection handoff...');
          console.log('[ProtocolFlowManager] 🔍   - myPersonId:', myPersonId?.slice(0, 16) + '...');
          console.log('[ProtocolFlowManager] 🔍   - myInstanceId:', myInstanceId?.slice(0, 16) + '...');
          console.log('[ProtocolFlowManager] 🔍   - connectionWrapper id:', connectionWrapper.id);
          console.log('[ProtocolFlowManager] 🔍   - About to perform person/instance exchange (like LeuteConnectionsModule.acceptConnectionViaCatchAll)');
          
          try {
            // CRITICAL: Before calling ConnectionsModel.onUnknownConnection, we must perform
            // the person/instance exchange protocol that handles the 72-byte binary message.
            // This replicates LeuteConnectionsModule.acceptConnectionViaCatchAll() behavior.
            
            console.log('[ProtocolFlowManager] 🔄 Step 1: Person ID verification and exchange');
            // @ts-ignore - JavaScript import from one.models
            const { verifyAndExchangePersonId } = await import('@refinio/one.models/lib/misc/ConnectionEstablishment/protocols/ExchangePersonIds.js');
            const personInfo = await verifyAndExchangePersonId(
              appModel.leuteModel, 
              connectionWrapper, 
              myPersonId, 
              true, // initiatedLocally = true (browser expects us to respond to challenge first)
              null   // matchRemotePersonId = null (unknown person)
            );
            
            console.log('[ProtocolFlowManager] ✅ Person ID exchange complete:', {
              isNew: personInfo.isNew,
              personId: personInfo.personId?.slice(0, 16) + '...'
            });
            
            console.log('[ProtocolFlowManager] 🔄 Step 2: Instance ID exchange');
            // @ts-ignore - JavaScript import from one.models
            const { exchangeInstanceIdObjects } = await import('@refinio/one.models/lib/misc/ConnectionEstablishment/protocols/ExchangeInstanceIds.js');
            const instanceInfo = await exchangeInstanceIdObjects(connectionWrapper, myInstanceId);
            
            console.log('[ProtocolFlowManager] ✅ Instance ID exchange complete:', {
              remoteInstanceId: instanceInfo.remoteInstanceId?.slice(0, 16) + '...'
            });
            
            console.log('[ProtocolFlowManager] 🔄 Step 3: Calling ConnectionsModel.onUnknownConnection with resolved IDs');
            
            // Now call ConnectionsModel.onUnknownConnection with the resolved person/instance IDs
            const result = await appModel.connections.onUnknownConnection(
              connectionWrapper,
              myPersonId,
              myInstanceId,
              personInfo.personId,     // Now we know the remote person ID
              instanceInfo.remoteInstanceId, // Now we know the remote instance ID
              false, // isOutgoing = false (this is an incoming connection)
              'pairing' // connectionRoutesGroupName
            );
            
            console.log('[ProtocolFlowManager] ✅ ConnectionsModel.onUnknownConnection completed, result:', result);
            console.log('[ProtocolFlowManager] ✅ Full person/instance exchange and pairing handoff complete');
          } catch (handoffError) {
            console.error('[ProtocolFlowManager] ❌ onUnknownConnection call failed:', handoffError);
            console.error('[ProtocolFlowManager] ❌ Error details:', (handoffError as Error).message);
            console.error('[ProtocolFlowManager] ❌ Error stack:', (handoffError as Error).stack);
            throw handoffError;
          }
          
          // Store the connection wrapper for message routing
          const context = this.activeConnections.get(connectionId)?.context;
          if (context) {
            context.protocolExchangeComplete = true;
            context.connectionWrapper = connectionWrapper; // Store for message injection
          }
          
        } catch (error) {
          console.error('[ProtocolFlowManager] ❌ Error handing off connection to ConnectionsModel:', error);
        }
      } else {
        console.error('[ProtocolFlowManager] ❌ No raw connection available for handoff to ConnectionsModel');
      }
    } else {
      console.error('[ProtocolFlowManager] ❌ ConnectionsModel.onUnknownConnection not available');
      console.log('[ProtocolFlowManager] 🔍 Available connections methods:', Object.keys(appModel?.connections || {}));
      
      // Fallback: Route through CommServerManager (old approach)
      if (this.commServerManager) {
        this.commServerManager.routePairingToConnectionsModel({
          connectionId,
          sourcePublicKey,
          targetPublicKey
        });
      }
    }
  }

  /**
   * REMOVED: Custom person/instance exchange - use ConnectionsModel.pairing instead
   * 
   * According to connections.md, we should route pairing entirely to ConnectionsModel.pairing
   * instead of implementing custom person/instance exchange protocols.
   */

  /**
   * REMOVED: Connection wrapper - using ConnectionsModel.pairing instead
   */

  private getAppModel(): AppModel {
    if (!this.appModel) {
      throw new Error('AppModel not set - call setAppModel() first');
    }
    return this.appModel;
  }

  /**
   * REMOVED: Binary data handling - using ConnectionsModel.pairing instead
   * 
   * Binary messages (like the 72-byte response) are now handled by ConnectionsModel.pairing
   * through the standard one.models protocol implementation.
   */
} 
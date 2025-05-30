/**
 * PairingDebugService
 * 
 * Comprehensive debugging service for pairing operations between Lama and one.leute
 * This service provides detailed logging and monitoring for connection establishment
 */

import Debug from 'debug';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';

// Define ConnectionInfo interface locally to avoid import issues
interface ConnectionInfo {
  remotePersonId?: SHA256IdHash<Person>;
  isConnected: boolean;
  [key: string]: any;
}

const debug = Debug('one:app:pairing');

// Subscribe to one.core debug channels
const coreDebug = {
  chum: Debug('one:core:chum'),
  connection: Debug('one:core:connection'),
  websocket: Debug('one:core:websocket'),
  protocol: Debug('one:core:protocol'),
  handshake: Debug('one:core:handshake'),
  sync: Debug('one:core:sync'),
  models: Debug('one:models:connection'),
  pairing: Debug('one:models:pairing'),
  establishment: Debug('one:models:establishment')
};

// Enable all debug channels
Object.values(coreDebug).forEach(debugChannel => {
  debugChannel.enabled = true;
});

export interface PairingAttempt {
  id: string;
  startTime: Date;
  invitation: Invitation;
  personId: SHA256IdHash<Person>;
  status: 'starting' | 'in-progress' | 'success' | 'failed' | 'timeout';
  phases: PairingPhase[];
  error?: Error;
  endTime?: Date;
  duration?: number;
}

export interface PairingPhase {
  name: string;
  timestamp: Date;
  duration?: number;
  data?: any;
  success?: boolean;
  error?: Error;
}

export interface ConnectionState {
  timestamp: Date;
  totalConnections: number;
  activeConnections: number;
  connections: Array<{
    remotePersonId?: string;
    isConnected: boolean;
    hasRoute?: boolean;
  }>;
}

export class PairingDebugService {
  private static _instance: PairingDebugService | null = null;
  private _isEnabled: boolean = false;
  private _attempts: Map<string, PairingAttempt> = new Map();
  private _connectionStates: ConnectionState[] = [];
  private _maxHistorySize = 50;
  private isSetup = false;
  private isActive: boolean = false;
  private messageCount: number = 0;
  private handshakeStartTime: number = 0;

  private constructor() {
    this._isEnabled = __DEV__ || process.env.NODE_ENV !== 'production';
    debug('PairingDebugService initialized, enabled:', this._isEnabled);
  }

  public static getInstance(): PairingDebugService {
    if (!PairingDebugService._instance) {
      PairingDebugService._instance = new PairingDebugService();
    }
    return PairingDebugService._instance;
  }

  /**
   * Enable or disable debug logging
   */
  public setEnabled(enabled: boolean): void {
    this._isEnabled = enabled;
    debug('Debug logging', enabled ? 'enabled' : 'disabled');
  }

  /**
   * Start tracking a new pairing attempt
   */
  public startPairingAttempt(invitation: Invitation, personId: SHA256IdHash<Person>): string {
    if (!this._isEnabled) return '';

    const attemptId = `pairing_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const attempt: PairingAttempt = {
      id: attemptId,
      startTime: new Date(),
      invitation,
      personId,
      status: 'starting',
      phases: []
    };

    this._attempts.set(attemptId, attempt);
    this._trimHistory();

    console.log(`[PairingDebug] 🚀 Starting pairing attempt: ${attemptId}`);
    console.log(`[PairingDebug] Invitation details:`, {
      url: invitation.url,
      tokenLength: invitation.token?.length || 0,
      publicKeyLength: invitation.publicKey?.length || 0,
      hasToken: !!invitation.token,
      hasPublicKey: !!invitation.publicKey,
      hasUrl: !!invitation.url
    });
    console.log(`[PairingDebug] Person ID: ${personId}`);

    debug('Started pairing attempt %s for person %s', attemptId, personId);
    return attemptId;
  }

  /**
   * Log a phase in the pairing process
   */
  public logPhase(attemptId: string, phaseName: string, data?: any, success?: boolean, error?: Error): void {
    if (!this._isEnabled || !attemptId) return;

    const attempt = this._attempts.get(attemptId);
    if (!attempt) {
      debug('Attempt %s not found for phase %s', attemptId, phaseName);
      return;
    }

    const phase: PairingPhase = {
      name: phaseName,
      timestamp: new Date(),
      data,
      success,
      error
    };

    // Calculate duration from previous phase
    if (attempt.phases.length > 0) {
      const previousPhase = attempt.phases[attempt.phases.length - 1];
      phase.duration = phase.timestamp.getTime() - previousPhase.timestamp.getTime();
    } else {
      phase.duration = phase.timestamp.getTime() - attempt.startTime.getTime();
    }

    attempt.phases.push(phase);

    const statusIcon = success === true ? '✅' : success === false ? '❌' : '📍';
    console.log(`[PairingDebug] ${statusIcon} Phase: ${phaseName} (+${phase.duration}ms)`, data || '');

    if (error) {
      console.error(`[PairingDebug] ❌ Phase error in ${phaseName}:`, error);
    }

    debug('Phase %s for attempt %s: %o', phaseName, attemptId, { duration: phase.duration, success, data });
  }

  /**
   * Record connection state for monitoring
   */
  public recordConnectionState(connections: ConnectionInfo[]): void {
    if (!this._isEnabled) return;

    const state: ConnectionState = {
      timestamp: new Date(),
      totalConnections: connections.length,
      activeConnections: connections.filter(c => c.isConnected).length,
      connections: connections.map(c => ({
        remotePersonId: c.remotePersonId,
        isConnected: c.isConnected,
        hasRoute: (c as any).routeExists
      }))
    };

    this._connectionStates.push(state);
    
    // Keep only recent states
    if (this._connectionStates.length > this._maxHistorySize) {
      this._connectionStates = this._connectionStates.slice(-this._maxHistorySize);
    }

    debug('Recorded connection state: %d total, %d active', state.totalConnections, state.activeConnections);
  }

  /**
   * Mark pairing attempt as successful
   */
  public markSuccess(attemptId: string): void {
    if (!this._isEnabled || !attemptId) return;

    const attempt = this._attempts.get(attemptId);
    if (!attempt) return;

    attempt.status = 'success';
    attempt.endTime = new Date();
    attempt.duration = attempt.endTime.getTime() - attempt.startTime.getTime();

    console.log(`[PairingDebug] ✅ Pairing attempt ${attemptId} succeeded after ${attempt.duration}ms`);
    this.logPhase(attemptId, 'pairing_complete', { duration: attempt.duration }, true);

    debug('Pairing attempt %s succeeded in %dms', attemptId, attempt.duration);
  }

  /**
   * Mark pairing attempt as failed
   */
  public markFailure(attemptId: string, error: Error): void {
    if (!this._isEnabled || !attemptId) return;

    const attempt = this._attempts.get(attemptId);
    if (!attempt) return;

    attempt.status = 'failed';
    attempt.error = error;
    attempt.endTime = new Date();
    attempt.duration = attempt.endTime.getTime() - attempt.startTime.getTime();

    console.error(`[PairingDebug] ❌ Pairing attempt ${attemptId} failed after ${attempt.duration}ms:`, error.message);
    this.logPhase(attemptId, 'pairing_failed', { 
      error: error.message, 
      duration: attempt.duration 
    }, false, error);

    debug('Pairing attempt %s failed in %dms: %s', attemptId, attempt.duration, error.message);
  }

  /**
   * Mark pairing attempt as timed out
   */
  public markTimeout(attemptId: string, timeoutMs: number): void {
    if (!this._isEnabled || !attemptId) return;

    const attempt = this._attempts.get(attemptId);
    if (!attempt) return;

    attempt.status = 'timeout';
    attempt.endTime = new Date();
    attempt.duration = attempt.endTime.getTime() - attempt.startTime.getTime();

    console.error(`[PairingDebug] ⏰ Pairing attempt ${attemptId} timed out after ${attempt.duration}ms (timeout: ${timeoutMs}ms)`);
    this.logPhase(attemptId, 'pairing_timeout', { 
      timeoutMs, 
      actualDuration: attempt.duration 
    }, false);

    debug('Pairing attempt %s timed out after %dms', attemptId, attempt.duration);
  }

  /**
   * Get summary of all pairing attempts
   */
  public getSummary(): {
    totalAttempts: number;
    successfulAttempts: number;
    failedAttempts: number;
    timeoutAttempts: number;
    averageDuration: number;
    recentAttempts: PairingAttempt[];
  } {
    const attempts = Array.from(this._attempts.values());
    const completed = attempts.filter(a => a.duration !== undefined);
    
    return {
      totalAttempts: attempts.length,
      successfulAttempts: attempts.filter(a => a.status === 'success').length,
      failedAttempts: attempts.filter(a => a.status === 'failed').length,
      timeoutAttempts: attempts.filter(a => a.status === 'timeout').length,
      averageDuration: completed.length > 0 
        ? completed.reduce((sum, a) => sum + (a.duration || 0), 0) / completed.length 
        : 0,
      recentAttempts: attempts.slice(-10)
    };
  }

  /**
   * Print comprehensive debug report
   */
  public printDebugReport(): void {
    if (!this._isEnabled) return;

    const summary = this.getSummary();
    
    console.log('\n[PairingDebug] ===== PAIRING DEBUG REPORT =====');
    console.log(`[PairingDebug] Total attempts: ${summary.totalAttempts}`);
    console.log(`[PairingDebug] Successful: ${summary.successfulAttempts}`);
    console.log(`[PairingDebug] Failed: ${summary.failedAttempts}`);
    console.log(`[PairingDebug] Timed out: ${summary.timeoutAttempts}`);
    console.log(`[PairingDebug] Average duration: ${Math.round(summary.averageDuration)}ms`);
    
    if (summary.recentAttempts.length > 0) {
      console.log('\n[PairingDebug] Recent attempts:');
      summary.recentAttempts.forEach(attempt => {
        const statusIcon = attempt.status === 'success' ? '✅' : 
                          attempt.status === 'failed' ? '❌' : 
                          attempt.status === 'timeout' ? '⏰' : '🔄';
        console.log(`[PairingDebug]   ${statusIcon} ${attempt.id}: ${attempt.status} (${attempt.duration || 'ongoing'}ms)`);
        
        if (attempt.phases.length > 0) {
          attempt.phases.forEach(phase => {
            const phaseIcon = phase.success === true ? '  ✅' : phase.success === false ? '  ❌' : '  📍';
            console.log(`[PairingDebug]     ${phaseIcon} ${phase.name} (+${phase.duration}ms)`);
          });
        }
      });
    }
    
    if (this._connectionStates.length > 0) {
      const latestState = this._connectionStates[this._connectionStates.length - 1];
      console.log('\n[PairingDebug] Latest connection state:');
      console.log(`[PairingDebug]   Total connections: ${latestState.totalConnections}`);
      console.log(`[PairingDebug]   Active connections: ${latestState.activeConnections}`);
      if (latestState.connections.length > 0) {
        latestState.connections.forEach((conn, i) => {
          console.log(`[PairingDebug]     ${i + 1}. ${conn.remotePersonId || 'unknown'} - Connected: ${conn.isConnected}, Route: ${conn.hasRoute}`);
        });
      }
    }
    
    console.log('[PairingDebug] ===== END DEBUG REPORT =====\n');
  }

  /**
   * Clear debug history
   */
  public clearHistory(): void {
    this._attempts.clear();
    this._connectionStates = [];
    debug('Debug history cleared');
  }

  /**
   * Trim history to prevent memory leaks
   */
  private _trimHistory(): void {
    if (this._attempts.size > this._maxHistorySize) {
      const attempts = Array.from(this._attempts.entries());
      const toKeep = attempts.slice(-this._maxHistorySize);
      this._attempts.clear();
      toKeep.forEach(([id, attempt]) => this._attempts.set(id, attempt));
    }
  }

  /**
   * Initialize comprehensive debugging for pairing issues
   */
  public static initializeDebugger(): PairingDebugService {
    console.log('🚨🚨🚨🚨🚨 [PAIRING_DEBUG_INIT] INITIALIZING COMPREHENSIVE PAIRING DEBUGGER 🚨🚨🚨🚨🚨');
    
    const debugService = new PairingDebugService();
    
    // Enable all debugging immediately
    debugService.enableOneModelsTracing();
    
    console.log('🚨🚨🚨🚨🚨 [PAIRING_DEBUG_INIT] DEBUGGER INITIALIZATION COMPLETE 🚨🚨🚨🚨🚨');
    console.log('🚨🚨🚨🚨🚨 [PAIRING_DEBUG_INIT] Watching for CHUM protocol errors... 🚨🚨🚨🚨🚨');
    
    return debugService;
  }

  /**
   * Enhanced debugging to trace into one.models
   */
  public enableOneModelsTracing(): void {
    try {
      console.log('🔍 [PAIRING_DEBUG] Enabling one.models tracing following debug.md patterns');
      
      // Enable debug output capture
      this.setupDebugCapture();
      
      // Instead of requiring modules directly, let's hook into global objects and runtime
      this.setupRuntimeHooks();
      
      console.log('🔍 [PAIRING_DEBUG] One.models tracing setup completed successfully');
    } catch (error: any) {
      console.error('🚨 [PAIRING_DEBUG] Failed to enable one.models tracing:', error);
    }
  }

  /**
   * Setup runtime hooks without requiring modules directly
   */
  private setupRuntimeHooks(): void {
    try {
      console.log('🔍 [RUNTIME_HOOKS] Setting up runtime hooks for encrypted handshake debugging');
      
      // Hook into global error handling to catch handshake errors
      const originalConsoleError = console.error;
      console.error = function(...args: any[]) {
        // Check if this is a handshake-related error
        const errorString = args.join(' ');
        if (errorString.includes('handshake') || errorString.includes('encrypted') || errorString.includes('timeout') || errorString.includes('createChum') || errorString.includes('chum-sync') || errorString.includes('CHUM')) {
          console.log('🚨🚨🚨🚨🚨 [HANDSHAKE_ERROR_DETECTED] Handshake/CHUM-related error caught:');
          console.log('🚨🚨🚨🚨🚨 [HANDSHAKE_ERROR_DETAILS]:', args);
          
          // Try to get more context about the error
          if (args[0] && typeof args[0] === 'object' && args[0].stack) {
            console.log('🚨🚨🚨🚨🚨 [HANDSHAKE_ERROR_STACK]:', args[0].stack);
          }
        }
        
        // Call original console.error
        return originalConsoleError.apply(console, args);
      };

      // Hook into Promise rejection handling
      const originalUnhandledRejection = (global as any).onunhandledrejection;
      (global as any).onunhandledrejection = function(event: any) {
        const reason = event.reason || event;
        const reasonString = String(reason);
        
        if (reasonString.includes('handshake') || reasonString.includes('encrypted') || reasonString.includes('timeout') || reasonString.includes('createChum') || reasonString.includes('chum-sync') || reasonString.includes('CHUM')) {
          console.log('🚨🚨🚨🚨🚨 [HANDSHAKE_PROMISE_REJECTION] Handshake/CHUM-related promise rejection:');
          console.log('🚨🚨🚨🚨🚨 [HANDSHAKE_REJECTION_DETAILS]:', reason);
          
          if (reason && reason.stack) {
            console.log('🚨🚨🚨🚨🚨 [HANDSHAKE_REJECTION_STACK]:', reason.stack);
          }
        }
        
        if (originalUnhandledRejection) {
          return originalUnhandledRejection.call(global, event);
        }
      };

      // Try to hook into module loading if possible
      this.setupModuleLoadingHooks();
      
      // Add specific handshake state monitoring
      this.setupHandshakeStateMonitoring();
      
      console.log('🔍 [RUNTIME_HOOKS] Runtime hooks setup completed');
    } catch (error: any) {
      console.error('🚨 [RUNTIME_HOOKS] Failed to setup runtime hooks:', error);
    }
  }

  /**
   * Setup module loading hooks to catch CHUM module issues
   */
  private setupModuleLoadingHooks(): void {
    try {
      // Try to hook into the module system if available
      if (typeof global !== 'undefined' && (global as any).require) {
        const originalRequire = (global as any).require;
        (global as any).require = function(moduleName: string) {
          if (moduleName.includes('chum-sync') || moduleName.includes('CHUM')) {
            console.log('🔍 [MODULE_LOADING] Attempting to load CHUM-related module:', moduleName);
            
            try {
              const result = originalRequire.call(this, moduleName);
              console.log('🔍 [MODULE_LOADING] Successfully loaded:', moduleName);
              
              if (result && typeof result === 'object') {
                console.log('🔍 [MODULE_LOADING] Module exports:', Object.keys(result));
                
                if (result.createChum) {
                  console.log('🔍 [MODULE_LOADING] ✅ createChum function found in module');
                } else {
                  console.log('🔍 [MODULE_LOADING] ❌ createChum function NOT found in module');
                }
              }
              
              return result;
            } catch (error: any) {
              console.error('🚨🚨🚨🚨🚨 [MODULE_LOADING] Failed to load CHUM module:', moduleName, error);
              throw error;
            }
          }
          
          return originalRequire.call(this, moduleName);
        };
      }
      
      console.log('🔍 [MODULE_LOADING] Module loading hooks setup completed');
    } catch (error: any) {
      console.error('🚨 [MODULE_LOADING] Failed to setup module loading hooks:', error);
    }
  }

  /**
   * Set up debug output capture from one.core - following debug.md pattern
   */
  private setupDebugCapture(): void {
    console.log('🔍 [DEBUG_CAPTURE] Setting up debug output capture following debug.md pattern');
    
    // Enable debug output globally - handle React Native environment properly
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        (window as any).localStorage.debug = 'one:*';
        console.log('[DEBUG_CAPTURE] Enabled localStorage.debug = "one:*"');
      } else if (typeof global !== 'undefined') {
        process.env.DEBUG = 'one:*';
        console.log('[DEBUG_CAPTURE] Enabled process.env.DEBUG = "one:*"');
      } else {
        console.log('[DEBUG_CAPTURE] Neither localStorage nor process.env available, skipping global debug enable');
      }
    } catch (debugEnableError) {
      console.warn('[DEBUG_CAPTURE] Could not enable global debug:', debugEnableError);
      // Continue with other debug setup even if this fails
    }
    
    // Hook into console methods to capture debug output - following debug.md filtering pattern
    const originalLog = console.log;
    const originalWarn = console.warn;
    const originalError = console.error;
    
    console.log = function(this: Console, ...args: any[]) {
      // Check if this is a debug message from one.core
      const message = args.join(' ');
      if (message.includes('one:core') || message.includes('one:models')) {
        console.log('🔍 [DEBUG_CAPTURE]', ...args);
      }
      return originalLog.apply(console, args);
    };
    
    console.warn = function(this: Console, ...args: any[]) {
      const message = args.join(' ');
      if (message.includes('one:core') || message.includes('one:models')) {
        console.log('🔍 [DEBUG_CAPTURE_WARN]', ...args);
      }
      return originalWarn.apply(console, args);
    };
    
    console.error = function(this: Console, ...args: any[]) {
      const message = args.join(' ');
      if (message.includes('one:core') || message.includes('one:models')) {
        console.log('🔍 [DEBUG_CAPTURE_ERROR]', ...args);
      }
      return originalError.apply(console, args);
    };
    
    // Try to hook into Debug module directly - following debug.md OEvent pattern
    try {
      const DebugModule = require('debug');
      if (DebugModule) {
        const originalDebug = DebugModule;
        
        // Override the debug function creation
        const hookedDebug = function(namespace: string) {
          const debugFn = originalDebug(namespace);
          
          // If this is a one.core or one.models namespace, always enable it
          if (namespace.includes('one:core') || namespace.includes('one:models')) {
            debugFn.enabled = true;
            
            // Wrap the debug function to capture output
            const originalDebugFn = debugFn;
            return function(this: any, ...args: any[]) {
              console.log(`🔍 [${namespace}]`, ...args);
              return originalDebugFn.apply(this, args);
            };
          }
          
          return debugFn;
        };
        
        // Copy properties
        Object.setPrototypeOf(hookedDebug, originalDebug);
        Object.assign(hookedDebug, originalDebug);
        
        // Replace the module
        const debugModuleCache = require.cache[require.resolve('debug')];
        if (debugModuleCache) {
          debugModuleCache.exports = hookedDebug;
        }
        console.log('[DEBUG_CAPTURE] Successfully hooked Debug module');
      }
    } catch (debugError) {
      console.warn('🔍 [DEBUG_CAPTURE] Could not hook Debug module:', debugError);
    }
  }

  /**
   * Setup monitoring for handshake state machine
   */
  private setupHandshakeStateMonitoring(): void {
    try {
      console.log('🔍 [HANDSHAKE_MONITOR] Setting up handshake state monitoring');
      
      // Monitor WebSocket message patterns to detect handshake progress
      let handshakeMessageCount = 0;
      let lastHandshakeActivity = Date.now();
      
      // Hook into WebSocket send/receive to monitor handshake progress
      if (typeof global !== 'undefined' && (global as any).WebSocket) {
        const OriginalWebSocket = (global as any).WebSocket;
        
        (global as any).WebSocket = function(url: string, protocols?: string | string[]) {
          const ws = new OriginalWebSocket(url, protocols);
          const wsId = `handshake_ws_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          
          console.log(`🔍 [HANDSHAKE_MONITOR] WebSocket created for handshake monitoring - ID: ${wsId}`);
          console.log(`🔍 [HANDSHAKE_MONITOR] URL: ${url}`);
          
          // Hook send method to monitor outgoing handshake messages
          const originalSend = ws.send;
          ws.send = function(data: any) {
            if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
              handshakeMessageCount++;
              lastHandshakeActivity = Date.now();
              console.log(`🔍 [HANDSHAKE_MONITOR] Outgoing binary message #${handshakeMessageCount} - ID: ${wsId}`);
              
              const dataSize = data instanceof ArrayBuffer ? data.byteLength : data.length;
              console.log(`🔍 [HANDSHAKE_MONITOR] Message size: ${dataSize} bytes`);
              
              // Log first few bytes for pattern analysis
              const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
              const hexPreview = Array.from(bytes.slice(0, 16)).map((b: unknown) => (b as number).toString(16).padStart(2, '0')).join(' ');
              console.log(`🔍 [HANDSHAKE_MONITOR] First 16 bytes: ${hexPreview}`);
            }
            return originalSend.call(this, data);
          };
          
          // Hook message event to monitor incoming handshake messages
          const originalAddEventListener = ws.addEventListener;
          ws.addEventListener = function(type: string, listener: any, options?: any) {
            if (type === 'message') {
              const originalListener = listener;
              listener = function(this: any, event: any) {
                if (event.data instanceof ArrayBuffer || event.data instanceof Uint8Array) {
                  handshakeMessageCount++;
                  lastHandshakeActivity = Date.now();
                  console.log(`🔍 [HANDSHAKE_MONITOR] Incoming binary message #${handshakeMessageCount} - ID: ${wsId}`);
                  
                  const dataSize = event.data instanceof ArrayBuffer ? event.data.byteLength : event.data.length;
                  console.log(`🔍 [HANDSHAKE_MONITOR] Message size: ${dataSize} bytes`);
                  
                  // Log first few bytes for pattern analysis
                  const bytes = event.data instanceof ArrayBuffer ? new Uint8Array(event.data) : event.data;
                  const hexPreview = Array.from(bytes.slice(0, 16)).map((b: unknown) => (b as number).toString(16).padStart(2, '0')).join(' ');
                  console.log(`🔍 [HANDSHAKE_MONITOR] First 16 bytes: ${hexPreview}`);
                  
                  // Check for potential handshake completion patterns
                  if (handshakeMessageCount > 10) {
                    console.log(`🚨 [HANDSHAKE_MONITOR] High message count detected: ${handshakeMessageCount} messages`);
                    console.log(`🚨 [HANDSHAKE_MONITOR] This might indicate a handshake loop or stuck state`);
                  }
                }
                return originalListener.call(this, event);
              };
            }
            return originalAddEventListener.call(this, type, listener, options);
          };
          
          return ws;
        };
        
        // Copy static properties
        Object.setPrototypeOf((global as any).WebSocket, OriginalWebSocket);
        Object.assign((global as any).WebSocket, OriginalWebSocket);
        
        console.log('🔍 [HANDSHAKE_MONITOR] WebSocket hooking completed');
        
        // Set up periodic handshake activity monitoring
        const handshakeActivityMonitor = setInterval(() => {
          const timeSinceLastActivity = Date.now() - lastHandshakeActivity;
          if (timeSinceLastActivity > 10000 && handshakeMessageCount > 0) {
            console.log(`🚨 [HANDSHAKE_MONITOR] Handshake activity stalled for ${timeSinceLastActivity}ms`);
            console.log(`🚨 [HANDSHAKE_MONITOR] Total messages exchanged: ${handshakeMessageCount}`);
            console.log(`🚨 [HANDSHAKE_MONITOR] This suggests the handshake state machine is stuck`);
          }
        }, 15000);
        
        // Clean up monitor after reasonable time
        setTimeout(() => {
          clearInterval(handshakeActivityMonitor);
          console.log('🔍 [HANDSHAKE_MONITOR] Activity monitor cleaned up');
        }, 120000);
        
      } else {
        console.warn('🔍 [HANDSHAKE_MONITOR] WebSocket not available for hooking');
      }
      
      console.log('🔍 [HANDSHAKE_MONITOR] Handshake state monitoring setup completed');
    } catch (error: any) {
      console.error('🚨 [HANDSHAKE_MONITOR] Failed to setup handshake state monitoring:', error);
    }
  }

  async setupDebugging(): Promise<void> {
    if (this.isSetup) return;
    
    try {
      console.log('🚨🚨🚨🚨🚨 [PAIRING_DEBUG] Setting up ENCRYPTED HANDSHAKE debugging 🚨🚨🚨🚨🚨');
      
      // Enable ONE debug logging safely
      this.enableONEDebugging();
      
      // Setup encrypted handshake monitoring
      this.setupEncryptedHandshakeMonitoring();
      
      // Setup connection timeout monitoring  
      this.setupConnectionTimeoutMonitoring();
      
      // Setup binary message decryption monitoring
      this.setupDecryptionMonitoring();
      
      this.isSetup = true;
      console.log('🚨🚨🚨🚨🚨 [PAIRING_DEBUG] Encrypted handshake debugging setup complete 🚨🚨🚨🚨🚨');
      
    } catch (error) {
      console.error('🚨🚨🚨🚨🚨 [PAIRING_DEBUG] Setup failed:', error);
    }
  }

  private enableONEDebugging(): void {
    try {
      // Check if we're in React Native environment
      if (typeof localStorage !== 'undefined' && localStorage !== null) {
        localStorage.debug = 'one:*';
        console.log('🚨🚨🚨🚨🚨 [PAIRING_DEBUG] localStorage.debug set to one:*');
      } else {
        console.log('🚨🚨🚨🚨🚨 [PAIRING_DEBUG] localStorage not available (React Native)');
      }
    } catch (error) {
      console.error('🚨🚨🚨🚨🚨 [PAIRING_DEBUG] Failed to set localStorage.debug:', error);
    }
  }

  private setupEncryptedHandshakeMonitoring(): void {
    try {
      console.log('🚨🚨🚨🚨🚨 [ENCRYPTED_HANDSHAKE] Setting up Phase 2 monitoring');
      
      // Hook into global Promise to catch waitForBinaryMessage timeouts
      const originalPromise = global.Promise;
      
      // Monitor Promise.race calls (used in waitForBinaryMessage with timeouts)
      if (originalPromise && originalPromise.race) {
        const originalRace = originalPromise.race.bind(originalPromise);
        global.Promise.race = function(promises: readonly unknown[] | Iterable<unknown>) {
          const result = originalRace(promises);
          
          // Check if this looks like a waitForBinaryMessage timeout race
          if (Array.isArray(promises) && promises.length === 2) {
            console.log('🚨🚨🚨🚨🚨 [ENCRYPTED_HANDSHAKE] Promise.race detected - possible waitForBinaryMessage');
            
            // Set up timeout monitoring
            const timeoutId = setTimeout(() => {
              console.log('🚨🚨🚨🚨🚨 [ENCRYPTED_HANDSHAKE] ⚠️ Promise.race taking >20s - likely handshake stuck!');
            }, 20000);
            
            result.finally(() => {
              clearTimeout(timeoutId);
            });
          }
          
          return result;
        };
      }
      
      // Hook into WebSocket send to monitor Phase 2.1 (sending encrypted public key)
      if (typeof WebSocket !== 'undefined') {
        const originalSend = WebSocket.prototype.send;
        WebSocket.prototype.send = function(data: string | ArrayBufferLike | Blob | ArrayBufferView) {
          if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
            const dataLength = data instanceof ArrayBuffer ? data.byteLength : data.length;
            console.log(`🚨🚨🚨🚨🚨 [ENCRYPTED_HANDSHAKE] Phase 2.1 - Sending encrypted public key (${dataLength} bytes)`);
          }
          return originalSend.call(this, data);
        };
      }
      
      // CRITICAL: Hook into cryptoApi.decryptWithEmbeddedNonce to catch decryption failures
      this.setupDecryptionFailureMonitoring();
      
    } catch (error) {
      console.error('🚨🚨🚨🚨🚨 [ENCRYPTED_HANDSHAKE] Setup failed:', error);
    }
  }

  private setupDecryptionFailureMonitoring(): void {
    try {
      console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Setting up decryption failure detection');
      
      // Hook into global error handling to catch decryption errors
      const originalErrorHandler = global.onerror;
      global.onerror = function(message, source, lineno, colno, error) {
        if (typeof message === 'string' && (
          message.includes('decrypt') || 
          message.includes('crypto') ||
          message.includes('nonce') ||
          message.includes('box') ||
          message.includes('nacl')
        )) {
          console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] ❌ Decryption error detected in global handler:');
          console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Message:', message);
          console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Source:', source);
          console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Error:', error);
        }
        
        if (originalErrorHandler) {
          return originalErrorHandler.call(this, message, source, lineno, colno, error);
        }
        return false;
      };
      
      // Hook into Promise rejection handling for async decryption errors
      const originalUnhandledRejection = global.onunhandledrejection;
      global.onunhandledrejection = function(event) {
        if (event.reason && typeof event.reason === 'object') {
          const errorMessage = event.reason.message || event.reason.toString();
          if (errorMessage.includes('decrypt') || 
              errorMessage.includes('crypto') ||
              errorMessage.includes('nonce') ||
              errorMessage.includes('box') ||
              errorMessage.includes('nacl')) {
            console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] ❌ Unhandled decryption promise rejection:');
            console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Reason:', event.reason);
            console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Stack:', event.reason.stack);
          }
        }
        
        if (originalUnhandledRejection) {
          return originalUnhandledRejection.call(this, event);
        }
      };
      
      // Try to hook into tweetnacl if available
      try {
        const tweetnacl = require('tweetnacl');
        if (tweetnacl && tweetnacl.box && tweetnacl.box.open) {
          const originalBoxOpen = tweetnacl.box.open;
          tweetnacl.box.open = function(msg: any, nonce: any, publicKey: any, secretKey: any) {
            console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] 🔓 tweetnacl.box.open called');
            console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Message length:', msg ? msg.length : 'null');
            console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Nonce length:', nonce ? nonce.length : 'null');
            console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] PublicKey length:', publicKey ? publicKey.length : 'null');
            console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] SecretKey length:', secretKey ? secretKey.length : 'null');
            
            const result = originalBoxOpen.call(this, msg, nonce, publicKey, secretKey);
            
            if (result === null || result === false) {
              console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] ❌ tweetnacl.box.open FAILED - returned null/false');
              console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] This indicates authentication failure or wrong keys');
            } else {
              console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] ✅ tweetnacl.box.open SUCCESS - decrypted', result.length, 'bytes');
            }
            
            return result;
          };
        }
      } catch (tweetnacl_error) {
        console.log('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Could not hook tweetnacl:', tweetnacl_error.message);
      }
      
    } catch (error) {
      console.error('🚨🚨🚨🚨🚨 [DECRYPTION_MONITOR] Setup failed:', error);
    }
  }

  private setupConnectionTimeoutMonitoring(): void {
    try {
      console.log('🚨🚨🚨🚨🚨 [CONNECTION_TIMEOUT] Setting up KeepAlive timeout monitoring');
      
      // Monitor setTimeout calls for 25000ms (KEEPALIVE_TIMEOUT)
      const originalSetTimeout = global.setTimeout;
      global.setTimeout = function(callback: (...args: any[]) => void, delay?: number, ...args: any[]): NodeJS.Timeout {
        if (delay === 25000) {
          console.log('🚨🚨🚨🚨🚨 [CONNECTION_TIMEOUT] ⚠️ 25-second KeepAlive timeout started!');
          
          // Wrap the callback to detect when it fires
          const wrappedCallback = function(...callbackArgs: any[]) {
            console.log('🚨🚨🚨🚨🚨 [CONNECTION_TIMEOUT] 💀 KeepAlive timeout FIRED - connection will be killed!');
            console.log('🚨🚨🚨🚨🚨 [CONNECTION_TIMEOUT] This means Phase 2 encrypted handshake took >25 seconds');
            return callback.apply(this, callbackArgs);
          };
          
          return originalSetTimeout.call(this, wrappedCallback, delay, ...args);
        }
        return originalSetTimeout.call(this, callback, delay, ...args);
      } as typeof setTimeout;
      
    } catch (error) {
      console.error('🚨🚨🚨🚨🚨 [CONNECTION_TIMEOUT] Setup failed:', error);
    }
  }

  private setupDecryptionMonitoring(): void {
    try {
      console.log('🚨🚨🚨🚨🚨 [DECRYPTION_DEBUG] Setting up decryption monitoring');
      
      // Hook into potential decryption errors
      const originalError = global.Error;
      const ErrorWrapper = function(this: Error, message?: string) {
        if (typeof message === 'string' && 
            (message.includes('decrypt') || 
             message.includes('crypto') || 
             message.includes('nonce') ||
             message.includes('box'))) {
          console.log('🚨🚨🚨🚨🚨 [DECRYPTION_DEBUG] 💥 Decryption-related error:', message);
        }
        return new originalError(message);
      } as ErrorConstructor;
      
      // Copy properties from original Error
      Object.setPrototypeOf(ErrorWrapper, originalError);
      Object.setPrototypeOf(ErrorWrapper.prototype, originalError.prototype);
      Object.assign(ErrorWrapper, originalError);
      
      global.Error = ErrorWrapper;
      
    } catch (error) {
      console.error('🚨🚨🚨🚨🚨 [DECRYPTION_DEBUG] Setup failed:', error);
    }
  }

  public startDebugging(): void {
    if (this.isActive) {
      console.log('🚨 [PAIRING_DEBUG] Already active');
      return;
    }

    console.log('🚨🚨🚨🚨🚨 [PAIRING_DEBUG] Starting focused key mismatch debugging');
    this.isActive = true;
    this.messageCount = 0;
    this.handshakeStartTime = Date.now();

    // Hook into the exact failure point: cryptoApi.decryptWithEmbeddedNonce
    this.setupDecryptionHook();
    
    // Monitor WebSocket binary messages to detect handshake loops
    this.setupWebSocketMonitoring();
    
    // Hook into global error handling for decryption failures
    this.setupErrorCapture();
  }

  private setupDecryptionHook(): void {
    try {
      console.log('🔑 [DECRYPT_HOOK] Setting up decryption monitoring');
      
      // Hook into Promise rejections to catch decryption failures
      const originalUnhandledRejection = global.process?.listeners?.('unhandledRejection') || [];
      
      global.addEventListener?.('unhandledrejection', (event: any) => {
        const error = event.reason;
        if (error && typeof error === 'object') {
          const errorStr = error.toString?.() || String(error);
          const stack = error.stack || '';
          
          if (errorStr.includes('decrypt') || 
              errorStr.includes('nonce') || 
              errorStr.includes('crypto') ||
              stack.includes('decryptWithEmbeddedNonce') ||
              stack.includes('EncryptedConnectionHandshake')) {
            
            console.log('🚨🚨🚨🚨🚨 [DECRYPT_FAILURE] Decryption error detected!');
            console.log('  ❌ Error:', errorStr);
            console.log('  📍 Stack trace:', stack);
            console.log('  ⏱️  Time since handshake start:', Date.now() - this.handshakeStartTime, 'ms');
            console.log('  📊 Message count:', this.messageCount);
            
            // This is likely the root cause of the handshake loop
            console.log('🎯 [ROOT_CAUSE] This decryption failure is causing the handshake loop!');
          }
        }
      });
      
    } catch (error) {
      console.log('⚠️ [DECRYPT_HOOK] Setup failed:', error);
    }
  }

  private setupWebSocketMonitoring(): void {
    try {
      console.log('🌐 [WEBSOCKET_HOOK] Setting up WebSocket monitoring');
      
      // Hook into WebSocket constructor to monitor binary messages
      const OriginalWebSocket = global.WebSocket;
      if (!OriginalWebSocket) {
        console.log('⚠️ [WEBSOCKET_HOOK] WebSocket not available');
        return;
      }

      // Store reference to this for closure
      const debugService = this;

      global.WebSocket = class extends OriginalWebSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          
          const urlStr = url.toString();
          if (urlStr.includes('comm10.dev.refinio.one')) {
            console.log('🔗 [WEBSOCKET_HOOK] Monitoring pairing WebSocket:', urlStr);
            
            // Monitor binary messages
            this.addEventListener('message', (event: MessageEvent) => {
              if (event.data instanceof ArrayBuffer || event.data instanceof Uint8Array) {
                debugService.messageCount++;
                
                const data = event.data instanceof ArrayBuffer ? 
                  new Uint8Array(event.data) : event.data as Uint8Array;
                
                const first16 = Array.from(data.slice(0, 16))
                  .map(b => b.toString(16).padStart(2, '0'))
                  .join(' ');
                
                console.log(`📨 [BINARY_MSG_${debugService.messageCount}] Length: ${data.length}, First 16 bytes: ${first16}`);
                
                // Detect potential handshake loops (>20 messages indicates a problem)
                if (debugService.messageCount > 20) {
                  console.log('🚨🚨🚨🚨🚨 [HANDSHAKE_LOOP] Detected excessive binary messages!');
                  console.log('  📊 Message count:', debugService.messageCount);
                  console.log('  ⏱️  Duration:', Date.now() - debugService.handshakeStartTime, 'ms');
                  console.log('  🎯 This confirms the handshake is stuck in a loop');
                }
              }
            });
          }
        }
      } as any;
      
    } catch (error) {
      console.log('⚠️ [WEBSOCKET_HOOK] Setup failed:', error);
    }
  }

  private setupErrorCapture(): void {
    try {
      console.log('🎯 [ERROR_CAPTURE] Setting up global error monitoring');
      
      // Hook into global error handler
      const originalErrorHandler = global.onerror;
      global.onerror = (message, source, lineno, colno, error) => {
        const messageStr = String(message);
        const sourceStr = String(source || '');
        
        if (messageStr.includes('decrypt') || 
            messageStr.includes('nonce') ||
            messageStr.includes('crypto') ||
            sourceStr.includes('EncryptedConnectionHandshake') ||
            sourceStr.includes('chum-sync')) {
          
          console.log('🚨🚨🚨🚨🚨 [GLOBAL_ERROR] Crypto/handshake error detected!');
          console.log('  ❌ Message:', messageStr);
          console.log('  📁 Source:', sourceStr);
          console.log('  📍 Line:', lineno, 'Column:', colno);
          console.log('  🔍 Error object:', error);
        }
        
        // Call original handler if it exists
        if (originalErrorHandler) {
          return originalErrorHandler(message, source, lineno, colno, error);
        }
        return false;
      };
      
    } catch (error) {
      console.log('⚠️ [ERROR_CAPTURE] Setup failed:', error);
    }
  }

  public stopDebugging(): void {
    if (!this.isActive) {
      return;
    }

    console.log('🚨 [PAIRING_DEBUG] Stopping debugging');
    this.isActive = false;
    
    // Reset message count for next session
    this.messageCount = 0;
  }

  public isDebuggingActive(): boolean {
    return this.isActive;
  }
}

// Export singleton instance
export const pairingDebugService = PairingDebugService.getInstance();

// Export convenience functions
export function startPairingDebug(invitation: Invitation, personId: SHA256IdHash<Person>): string {
  return pairingDebugService.startPairingAttempt(invitation, personId);
}

export function logPairingPhase(attemptId: string, phaseName: string, data?: any, success?: boolean, error?: Error): void {
  pairingDebugService.logPhase(attemptId, phaseName, data, success, error);
}

export function recordConnectionState(connections: ConnectionInfo[]): void {
  pairingDebugService.recordConnectionState(connections);
}

export function markPairingSuccess(attemptId: string): void {
  pairingDebugService.markSuccess(attemptId);
}

export function markPairingFailure(attemptId: string, error: Error): void {
  pairingDebugService.markFailure(attemptId, error);
}

export function markPairingTimeout(attemptId: string, timeoutMs: number): void {
  pairingDebugService.markTimeout(attemptId, timeoutMs);
}

export function printPairingDebugReport(): void {
  pairingDebugService.printDebugReport();
}

export function enableOneModelsTracing(): void {
  pairingDebugService.enableOneModelsTracing();
}

export function startDebugging(): void {
  pairingDebugService.startDebugging();
}

export function stopDebugging(): void {
  pairingDebugService.stopDebugging();
}

export function isDebuggingActive(): boolean {
  return pairingDebugService.isDebuggingActive();
}

export default pairingDebugService; 
/**
 * Comprehensive WebSocket Connection Monitor
 * 
 * DISABLED: This module was causing interference with one.core's CHUM protocol
 * The addListener errors were traced back to this WebSocket enhancement layer
 * 
 * We need to let one.core handle WebSocket connections directly without any monitoring
 */

/**
 * Calculate entropy to detect encrypted vs structured data
 */
function calculateEntropy(data: Uint8Array): number {
  const frequencies = new Array(256).fill(0);
  for (let i = 0; i < data.length; i++) {
    frequencies[data[i]]++;
  }
  
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (frequencies[i] > 0) {
      const p = frequencies[i] / data.length;
      entropy -= p * Math.log2(p);
    }
  }
  return entropy;
}

// DISABLED: All WebSocket monitoring to prevent CHUM protocol interference
export interface WebSocketConnectionInfo {
  id: string;
  url: string;
  state: string;
  createdAt: Date;
  connectedAt?: Date;
  closedAt?: Date;
  lastActivity?: Date;
  messagesSent: number;
  messagesReceived: number;
  bytesSent: number;
  bytesReceived: number;
  errors: Array<{
    timestamp: Date;
    error: any;
    context: string;
  }>;
  closeInfo?: {
    code: number;
    reason: string;
    wasClean: boolean;
  };
}

class WebSocketMonitor {
  private connections = new Map<string, WebSocketConnectionInfo>();
  private isEnabled = false;
  private isMonitoringActive = false;
  private originalWebSocket: typeof WebSocket | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;
  private errorCount = 0;
  private lastErrorReset = Date.now();
  private readonly MAX_ERRORS_PER_MINUTE = 100;

  constructor() {
    // DISABLED: Prevent any monitoring
    this.isEnabled = false;
    console.log('[WebSocket Monitor] DISABLED to prevent CHUM protocol interference');
  }

  /**
   * DISABLED: Enable function now does nothing to prevent interference
   */
  public enable(): void {
    console.log('[WebSocket Monitor] ⚠️  DISABLED - Monitor enable() call ignored to prevent CHUM interference');
    // Do nothing - monitoring is disabled
  }

  /**
   * DISABLED: Disable function 
   */
  public disable(): void {
    console.log('[WebSocket Monitor] Already disabled for CHUM protocol compatibility');
    // Do nothing - monitoring was never enabled
  }

  /**
   * Get all connection statistics - returns empty for disabled monitor
   */
  public getAllStats(): WebSocketConnectionInfo[] {
    return [];
  }

  /**
   * Get statistics for active connections - returns empty for disabled monitor
   */
  public getActiveConnections(): WebSocketConnectionInfo[] {
    return [];
  }

  /**
   * Get problematic connections for debugging - returns empty for disabled monitor
   */
  public getProblematicConnections(): WebSocketConnectionInfo[] {
    return [];
  }

  /**
   * Clean up connections - no-op for disabled monitor
   */
  public cleanup(): void {
    // No-op
  }
}

// Global monitor instance - disabled
export const webSocketMonitor = new WebSocketMonitor();

/**
 * DISABLED: Enable comprehensive WebSocket monitoring
 * This function now does nothing to prevent CHUM protocol interference
 */
export function enableWebSocketMonitoring(): void {
  console.log('[WebSocket Monitor] ⚠️  DISABLED - enableWebSocketMonitoring() call ignored');
  // Do nothing - monitoring is disabled to prevent CHUM interference
} 
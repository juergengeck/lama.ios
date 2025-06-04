/**
 * UDP Diagnostic Tool
 * 
 * This tool helps diagnose UDP communication issues with ESP32 devices.
 * It creates a focused socket on the ESP32 discovery port and logs all activity.
 */

import { createSocket } from '../platform/udp';
import { Buffer } from '@refinio/one.core/lib/system/expo/index.js';
import Debug from 'debug';

export interface UDPDiagnosticOptions {
  port?: number;
  timeout?: number;
  debug?: boolean;
}

export interface UDPDiagnosticResult {
  success: boolean;
  messagesReceived: number;
  errors: string[];
  receivedPackets: {
    timestamp: number;
    address: string;
    port: number;
    size: number;
    data: string;
  }[];
}

/**
 * Run a UDP diagnostic test to identify reception issues
 */
export async function runUDPDiagnostic(options: UDPDiagnosticOptions = {}): Promise<UDPDiagnosticResult> {
  const port = options.port || 49497;
  const timeout = options.timeout || 30000; // 30 seconds
  const debug = options.debug !== undefined ? options.debug : true;
  
  const result: UDPDiagnosticResult = {
    success: false,
    messagesReceived: 0,
    errors: [],
    receivedPackets: []
  };
  
  console.log(`=== UDP DIAGNOSTIC STARTED ===`);
  console.log(`Listening on port: ${port}`);
  console.log(`Timeout: ${timeout}ms`);
  
  try {
    // Create a socket for diagnostics
    const socket = await createSocket({ 
      type: 'udp4', 
      debug: true,
      debugLabel: 'UDPDiagnostic'
    });
    
    console.log(`Socket created successfully`);
    
    // Track when socket is bound
    let socketBound = false;
    
    // Set up promise for the test
    const testPromise = new Promise<UDPDiagnosticResult>((resolve) => {
      // Set up message handler
      socket.addListener('message', (message: Buffer, rinfo: { address: string, port: number }) => {
        result.messagesReceived++;
        console.log(`🔍 RECEIVED PACKET from ${rinfo.address}:${rinfo.port} (${message.length} bytes)`);
        
        // Try to log the packet content
        let dataString = '';
        try {
          // Try to parse as JSON
          const jsonString = message.toString('utf8');
          try {
            const jsonData = JSON.parse(jsonString);
            dataString = JSON.stringify(jsonData);
            console.log(`Parsed as JSON:`, jsonData);
          } catch (e) {
            // Not JSON, just show the string
            dataString = jsonString;
            console.log(`Raw content: ${dataString.substring(0, 100)}${dataString.length > 100 ? '...' : ''}`);
          }
        } catch (e) {
          // Fallback to hex
          dataString = message.toString('hex');
          console.log(`Hex content: ${dataString.substring(0, 100)}${dataString.length > 100 ? '...' : ''}`);
        }
        
        // Store the packet
        result.receivedPackets.push({
          timestamp: Date.now(),
          address: rinfo.address,
          port: rinfo.port,
          size: message.length,
          data: dataString
        });
      });
      
      // Set up error handler
      socket.addListener('error', (error: Error) => {
        console.error(`Socket error:`, error);
        result.errors.push(error.message);
      });
      
      // Set up close handler
      socket.addListener('close', () => {
        console.log(`Socket closed`);
      });
      
      // Set timeout to resolve the promise
      setTimeout(() => {
        console.log(`=== UDP DIAGNOSTIC COMPLETED ===`);
        console.log(`Messages received: ${result.messagesReceived}`);
        console.log(`Errors: ${result.errors.length}`);
        
        result.success = result.messagesReceived > 0 && result.errors.length === 0;
        
        try {
          socket.close();
        } catch (e) {
          console.error(`Error closing socket:`, e);
        }
        
        resolve(result);
      }, timeout);
    });
    
    // Bind the socket
    console.log(`Binding socket to port ${port}...`);
    try {
      await socket.bind(port, '0.0.0.0');
      console.log(`Successfully bound to port ${port}`);
      socketBound = true;
    } catch (err: any) {
      console.error(`Failed to bind to port ${port}:`, err);
      result.errors.push(`Bind error: ${err.message}`);
      throw err;
    }
    
    // Send a broadcast packet to stimulate response
    if (socketBound) {
      console.log(`Setting broadcast enabled...`);
      try {
        await socket.setBroadcast(true);
        console.log(`Broadcast enabled`);
      } catch (err: any) {
        console.error(`Failed to set broadcast:`, err);
        result.errors.push(`Broadcast error: ${err.message}`);
      }
      
      // Send a discovery packet
      console.log(`Sending discovery broadcast...`);
      const discoveryPacket = JSON.stringify({
        type: 'discovery',
        client: 'mobile-diagnostic',
        timestamp: Date.now()
      });
      
      try {
        await socket.send(discoveryPacket, '255.255.255.255', Number(port));
        console.log(`Broadcast sent`);
      } catch (err: any) {
        console.error(`Failed to send broadcast:`, err);
        result.errors.push(`Send error: ${err.message}`);
      }
    }
    
    // Wait for the test to complete
    return await testPromise;
  } catch (error) {
    console.error(`UDP diagnostic failed:`, error);
    result.errors.push(`Test error: ${error instanceof Error ? error.message : String(error)}`);
    return result;
  }
}

/**
 * Helper function to run the diagnostic and print results
 */
export async function diagnoseUDP(options: UDPDiagnosticOptions = {}): Promise<void> {
  console.log(`Starting UDP diagnostic...`);
  
  try {
    const result = await runUDPDiagnostic(options);
    
    console.log(`\n===== UDP DIAGNOSTIC RESULTS =====`);
    console.log(`Success: ${result.success ? 'YES' : 'NO'}`);
    console.log(`Messages received: ${result.messagesReceived}`);
    console.log(`Errors: ${result.errors.length ? result.errors.join(', ') : 'None'}`);
    
    if (result.receivedPackets.length > 0) {
      console.log(`\nReceived Packets:`);
      result.receivedPackets.forEach((packet, index) => {
        const time = new Date(packet.timestamp).toISOString();
        console.log(`\n[${index + 1}] ${time} from ${packet.address}:${packet.port} (${packet.size} bytes)`);
        console.log(`Data: ${packet.data.substring(0, 200)}${packet.data.length > 200 ? '...' : ''}`);
      });
    } else {
      console.log(`\nNo packets received during the test period.`);
    }
    
    console.log(`\n===== RECOMMENDATIONS =====`);
    if (!result.success) {
      if (result.errors.length > 0) {
        console.log(`- Fix the errors: ${result.errors.join(', ')}`);
      }
      if (result.messagesReceived === 0) {
        console.log(`- Ensure the ESP32 device is on the same network`);
        console.log(`- Check if the ESP32 device is actually sending discovery packets`);
        console.log(`- Verify that UDP traffic is not blocked by firewall or network settings`);
        console.log(`- Try a different port (current: ${options.port || 49497})`);
      }
    } else {
      console.log(`UDP communication is working correctly!`);
    }
  } catch (error) {
    console.error(`Failed to run diagnostic:`, error);
  }
} 
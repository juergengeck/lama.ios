/**
 * ESP32 UDP Communication Test Tool
 * 
 * This script helps diagnose UDP communication issues with ESP32 devices.
 * It tests various aspects of UDP functionality:
 * 1. Socket creation and binding
 * 2. Broadcast reception
 * 3. Packet sending to specific IP addresses
 * 4. Detailed packet logging
 * 
 * Usage:
 * - Import and call testESP32Communication() to run all tests
 * - Or use the specific test functions for targeted testing
 */

import { createSocket } from '../platform/udp';
import { Buffer } from 'buffer';
import { Platform } from 'react-native';

interface TestOptions {
  targetIp?: string;    // If provided, will send a test packet to this IP
  listenTime?: number;  // How long to listen for packets (in ms), default 30000 (30s)
  debug?: boolean;      // Enable detailed logging
}

/**
 * Run a comprehensive ESP32 communication test
 */
export async function testESP32Communication(options: TestOptions = {}): Promise<void> {
  const listenTime = options.listenTime || 30000;
  const debug = options.debug !== undefined ? options.debug : true;
  
  console.log(`[ESP32 Test] Starting ESP32 communication test (${Platform.OS})...`);
  console.log(`[ESP32 Test] Will listen for ${listenTime/1000} seconds`);
  
  try {
    // Create a socket for testing
    console.log(`[ESP32 Test] Creating test socket...`);
    const socket = await createSocket({ 
      type: 'udp4', 
      debug: true,
      reuseAddr: true, 
      debugLabel: 'ESP32Test' 
    });
    
    console.log(`[ESP32 Test] Socket created successfully`);
    
    // Set up message handler
    let messageCount = 0;
    socket.addListener('message', (message: Buffer, rinfo: { address: string, port: number }) => {
      messageCount++;
      console.log(`\n🟢 [ESP32 Test] RECEIVED PACKET #${messageCount} from ${rinfo.address}:${rinfo.port} (${message.length} bytes)`);
      
      // Log both hex and string representation
      try {
        // Hex representation
        const hexPreview = Array.from(message.slice(0, Math.min(32, message.length)))
          .map(b => b.toString(16).padStart(2, '0'))
          .join(' ');
        console.log(`[ESP32 Test] Packet HEX: ${hexPreview}${message.length > 32 ? '...' : ''}`);
        
        // String representation
        const stringPreview = message.toString('utf8')
          .replace(/[^\x20-\x7E]/g, '.')  // Replace non-printable chars with dots
          .substring(0, 100);
        console.log(`[ESP32 Test] Packet STR: ${stringPreview}${message.length > 100 ? '...' : ''}`);
        
        // Try to parse as JSON
        try {
          const jsonData = JSON.parse(message.toString('utf8'));
          console.log(`[ESP32 Test] Packet is valid JSON:`, jsonData);
        } catch (e) {
          // Check if it's an ESP32 binary format packet
          if (message.toString('utf8', 0, 16) === 'ONECORE_DISCOVERY') {
            console.log(`[ESP32 Test] Packet is ESP32 binary format discovery packet`);
            
            // Extract the MAC address if available
            if (message.length >= 23) { // 16 (header) + 1 (version) + 6 (MAC)
              const macBytes = message.slice(17, 23);
              const macString = Array.from(macBytes)
                .map(b => b.toString(16).padStart(2, '0'))
                .join(':');
              console.log(`[ESP32 Test] ESP32 MAC Address: ${macString}`);
            }
          }
        }
      } catch (e) {
        console.error(`[ESP32 Test] Error parsing packet:`, e);
      }
    });
    
    // Set up error handler
    socket.addListener('error', (error: Error) => {
      console.error(`🔴 [ESP32 Test] SOCKET ERROR:`, error);
    });
    
    // Set up close handler
    socket.addListener('close', () => {
      console.log(`[ESP32 Test] Socket closed`);
    });
    
    // Bind to the ESP32 discovery port
    console.log(`[ESP32 Test] Binding to port 49497...`);
    
    try {
      await socket.bind(49497, '0.0.0.0');
      console.log(`[ESP32 Test] Successfully bound to port 49497`);
    } catch (err) {
      console.error(`🔴 [ESP32 Test] BIND ERROR:`, err);
      throw err;
    }
    
    // Enable broadcast
    console.log(`[ESP32 Test] Enabling broadcast...`);
    try {
      await socket.setBroadcast(true);
      console.log(`[ESP32 Test] Broadcast enabled successfully`);
    } catch (err) {
      console.error(`[ESP32 Test] Warning: Failed to enable broadcast:`, err);
      // Not fatal, still proceed
    }
    
    // If a target IP was provided, send a test packet
    if (options.targetIp) {
      console.log(`[ESP32 Test] Sending test packet to ${options.targetIp}:49497...`);
      
      // Send both binary and JSON formats to maximize compatibility
      await sendBinaryDiscoveryPacket(socket, options.targetIp);
      await sendJsonDiscoveryPacket(socket, options.targetIp);
      
      console.log(`[ESP32 Test] Test packets sent to ${options.targetIp}`);
    }
    
    // Listen for incoming packets
    console.log(`\n[ESP32 Test] Listening for ESP32 packets for ${listenTime/1000} seconds...`);
    console.log(`[ESP32 Test] (Look for 🟢 to indicate received packets)`);
    
    // Wait for the specified time
    await new Promise<void>(resolve => setTimeout(resolve, listenTime));
    
    // Report results
    console.log(`\n[ESP32 Test] Test completed. Results:`);
    console.log(`[ESP32 Test] - Messages received: ${messageCount}`);
    
    if (messageCount === 0) {
      console.log(`\n[ESP32 Test] 🔴 No packets received. Possible issues:`);
      console.log(`[ESP32 Test]  1. ESP32 device is not on the same network or is not broadcasting`);
      console.log(`[ESP32 Test]  2. iOS network permissions issue - check Info.plist for Bonjour services`);
      console.log(`[ESP32 Test]  3. UDP socket binding issue - another app might be using the port`);
      console.log(`[ESP32 Test]  4. Network configuration blocking broadcasts - check router/firewall`);
      
      console.log(`\n[ESP32 Test] Troubleshooting steps:`);
      console.log(`[ESP32 Test]  1. Verify ESP32 is powered on and connected to the same network`);
      console.log(`[ESP32 Test]  2. Try connecting to a different WiFi network without enterprise security`);
      console.log(`[ESP32 Test]  3. Try running this test with a known ESP32 IP using: testESP32Communication({ targetIp: '192.168.x.x' })`);
    } else {
      console.log(`\n[ESP32 Test] ✅ Successfully received ${messageCount} packets from ESP32 device(s)`);
    }
    
    // Close the socket
    await socket.close();
    console.log(`[ESP32 Test] Socket closed. Test complete.`);
    
  } catch (error) {
    console.error(`[ESP32 Test] 🔴 Test failed with error:`, error);
  }
}

/**
 * Send a binary format discovery packet
 */
async function sendBinaryDiscoveryPacket(socket: any, address: string, port: number = 49497): Promise<void> {
  // Create a discovery packet in ESP32 binary format
  // Format: "ONECORE_DISCOVERY" + version byte (1) + MAC address (6 bytes)
  const header = Buffer.from('ONECORE_DISCOVERY');
  const version = Buffer.from([1]);
  const mac = Buffer.from([0, 0, 0, 0, 0, 0]);  // Dummy MAC
  const packet = Buffer.concat([header, version, mac]);
  
  return new Promise<void>((resolve, reject) => {
    socket.send(packet, port, address, (err?: Error) => {
      if (err) {
        console.error(`[ESP32 Test] Failed to send binary packet:`, err);
        reject(err);
      } else {
        console.log(`[ESP32 Test] Binary packet sent to ${address}:${port}`);
        resolve();
      }
    });
  });
}

/**
 * Send a JSON format discovery packet
 */
async function sendJsonDiscoveryPacket(socket: any, address: string, port: number = 49497): Promise<void> {
  // Create a JSON discovery packet
  const packet = JSON.stringify({
    deviceId: 'ios-test-client',
    mac: '00:00:00:00:00:00',
    type: 'iOS',
    version: '1.0.0',
    capabilities: ['wifi'],
    timestamp: Date.now()
  });
  
  return new Promise<void>((resolve, reject) => {
    socket.send(packet, port, address, (err?: Error) => {
      if (err) {
        console.error(`[ESP32 Test] Failed to send JSON packet:`, err);
        reject(err);
      } else {
        console.log(`[ESP32 Test] JSON packet sent to ${address}:${port}`);
        resolve();
      }
    });
  });
}

// Export a simple function to run the test from a component
export function runESP32Test(targetIp?: string): void {
  console.log(`Starting ESP32 test${targetIp ? ` targeting ${targetIp}` : ''}...`);
  testESP32Communication({ 
    targetIp,
    listenTime: 30000,
    debug: true
  }).catch(err => {
    console.error('ESP32 test failed:', err);
  });
} 
/**
 * ESP32 Specific Diagnostic Listener
 * 
 * This tool focuses on capturing and displaying UDP packets from ESP32 devices.
 * It's a troubleshooting tool to help diagnose discovery issues.
 */

import { createSocket } from './udp';
import { Buffer } from 'buffer';

// Configuration
const ESP32_PORT = 49497;
const BROADCAST_ADDR = '255.255.255.255';
const LOCAL_ADDR = '0.0.0.0';
const LOG_RAW_PACKETS = true;

/**
 * Socket with metadata for testing multiple configurations
 */
interface TestSocket {
  name: string;
  socket: any; // Using any for simplicity in this diagnostic tool
  addr: string;
}

/**
 * Log a message with timestamp
 */
function log(message: string, ...args: any[]): void {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${message}`, ...args);
}

/**
 * Pretty-print binary data (for debugging)
 */
function prettyHex(data: Buffer): string {
  const maxBytes = 64; // Limit output size
  const bytes = [...data.slice(0, maxBytes)].map(b => b.toString(16).padStart(2, '0'));
  
  let result = '';
  for (let i = 0; i < bytes.length; i += 16) {
    const chunk = bytes.slice(i, i + 16);
    result += chunk.join(' ') + '\n';
  }
  
  if (data.length > maxBytes) {
    result += `... (${data.length - maxBytes} more bytes)`;
  }
  
  return result;
}

/**
 * Try to parse data as JSON
 */
function tryParseJson(data: Buffer): any {
  try {
    const str = data.toString('utf8');
    return JSON.parse(str);
  } catch (error) {
    return null;
  }
}

/**
 * Start ESP32 packet listener
 */
async function startListener(): Promise<void> {
  log('Starting ESP32 UDP packet listener on port ' + ESP32_PORT);
  
  try {
    // Create the socket first
    log('Creating UDP socket...');
    const rawSocket = await createSocket({ 
      type: 'udp4', 
      reuseAddr: true,
      broadcast: true
    });
    
    // Create test socket configuration
    const testSocket: TestSocket = { 
      name: 'Broadcast (0.0.0.0)',
      socket: rawSocket,
      addr: '0.0.0.0' 
    };
    
    log(`Setting up socket ${testSocket.name} bound to ${testSocket.addr}:${ESP32_PORT}`);
    
    // Handle incoming messages
    testSocket.socket.on('message', (msg: Buffer, rinfo: any) => {
      log(`📡 PACKET RECEIVED on ${testSocket.name} from ${rinfo.address}:${rinfo.port}`);
      log(`📦 Data length: ${msg.length} bytes`);
      
      const jsonData = tryParseJson(msg);
      
      if (jsonData) {
        log(`📄 JSON data:`, JSON.stringify(jsonData, null, 2));
      } else {
        log(`📄 Data (as string): ${msg.toString('utf8').replace(/[^\x20-\x7E]/g, '.')}`);
        
        if (LOG_RAW_PACKETS) {
          log(`📄 Raw hex data:\n${prettyHex(msg)}`);
        }
      }
    });
    
    // Set up error handler
    testSocket.socket.on('error', (err: Error) => {
      log(`❌ ERROR on ${testSocket.name}: ${err.message}`);
    });
    
    // Set up listening handler
    testSocket.socket.on('listening', () => {
      log(`✅ Socket ${testSocket.name} LISTENING on port ${ESP32_PORT}`);
    });
    
    // Bind the socket
    log(`Binding ${testSocket.name} to ${testSocket.addr}:${ESP32_PORT}...`);
    await testSocket.socket.bind(ESP32_PORT, testSocket.addr);
    
    // Set broadcast mode
    await testSocket.socket.setBroadcast(true);
    log(`✅ Broadcast mode set for ${testSocket.name}`);
    
    // Send a test broadcast to help ESP32 discover us
    log('Sending test discovery request...');
    const testMessage = Buffer.from(JSON.stringify({
      type: 'discovery',
      source: 'lama-diagnostic',
      timestamp: Date.now()
    }));
    
    await testSocket.socket.send(testMessage, ESP32_PORT, BROADCAST_ADDR);
    log('✅ Test message sent to broadcast address');
    
    // Setup periodic broadcast
    setInterval(async () => {
      const pingMessage = Buffer.from(JSON.stringify({
        type: 'ping',
        source: 'lama-diagnostic',
        timestamp: Date.now()
      }));
      
      try {
        await testSocket.socket.send(pingMessage, ESP32_PORT, BROADCAST_ADDR);
        log('📡 Sent periodic ping to broadcast address');
      } catch (sendError) {
        log(`❌ Error sending ping: ${(sendError as Error).message}`);
      }
    }, 10000);
    
    log('🔍 Listening for ESP32 packets. Press Ctrl+C to stop.');
    
  } catch (error) {
    log(`❌ ERROR: ${(error as Error).message}`);
  }
}

// Run the listener
startListener().catch(err => {
  log(`❌ UNHANDLED ERROR: ${err.message}`);
}); 
/**
 * ESP32 Discovery CLI Tool
 * 
 * This is a command-line tool for testing ESP32 discovery.
 * It provides a simple interface to:
 * 1. Start listening for ESP32 discovery packets
 * 2. Send test discovery packets
 * 3. List discovered devices
 */

import { discoveryListener, DiscoveryEvent } from '@refinio/one.core/lib/system/esp32-discovery';
import { sendTestDiscoveryPacket } from '@refinio/one.core/lib/system/esp32-discovery';

// Configuration
const LISTEN_DURATION = 60000; // 1 minute

/**
 * Print usage information
 */
function printUsage(): void {
  console.log('ESP32 Discovery CLI Tool');
  console.log('------------------------');
  console.log('Usage:');
  console.log('  listen   - Start listening for ESP32 discovery packets');
  console.log('  send     - Send a test discovery packet');
  console.log('  list     - List discovered devices');
  console.log('  help     - Show this help message');
}

/**
 * Start listening for ESP32 discovery packets
 */
async function startListening(): Promise<void> {
  console.log('🔍 Starting ESP32 discovery listener...');
  
  // Register discovery event handler
  discoveryListener.on('discovery', (event: DiscoveryEvent) => {
    console.log(`\n🔍 DISCOVERY EVENT: Device ${event.deviceId} from ${event.address}:${event.port}`);
    console.log(`🔍 Data:`, typeof event.data === 'object' ? JSON.stringify(event.data, null, 2) : event.data);
  });
  
  console.log(`🔍 Listening for ${LISTEN_DURATION / 1000} seconds...`);
  console.log('🔍 Press Ctrl+C to stop');
  
  // Keep the process running
  await new Promise(resolve => setTimeout(resolve, LISTEN_DURATION));
}

/**
 * List discovered devices
 */
function listDevices(): void {
  const devices = discoveryListener.getDevices();
  
  console.log(`🔍 Discovered ${devices.length} devices:`);
  
  if (devices.length === 0) {
    console.log('🔍 No devices discovered yet. Try running "listen" first.');
    return;
  }
  
  devices.forEach((device: DiscoveryEvent) => {
    console.log(`\n🔍 Device: ${device.deviceId}`);
    console.log(`🔍   Address: ${device.address}:${device.port}`);
    console.log(`🔍   Timestamp: ${new Date(device.timestamp).toISOString()}`);
    console.log(`🔍   Data:`, typeof device.data === 'object' ? JSON.stringify(device.data, null, 2) : device.data);
  });
}

/**
 * Process command-line arguments
 */
async function processArgs(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0] || 'help';
  
  switch (command) {
    case 'listen':
      await startListening();
      break;
    case 'send':
      await sendTestDiscoveryPacket();
      break;
    case 'list':
      listDevices();
      break;
    case 'help':
    default:
      printUsage();
      break;
  }
}

// Run the CLI
processArgs().catch(err => {
  console.error('Error:', err);
  process.exit(1);
}); 
/**
 * UDP Discovery Diagnostic Tool
 * 
 * This script helps diagnose issues with UDP discovery in the app.
 * It tests each component of the discovery pipeline to identify where the issue might be.
 */

import { QuicModel } from '../models/quic/QuicModel';
import { DeviceDiscoveryManager } from '../models/device/DeviceDiscoveryManager';
import { ESP32DiscoveryListener } from './discovery';
import { createSocket } from './udp';
import { Buffer } from 'buffer';

// Configuration
const TEST_PORT = 49497;
const BROADCAST_ADDRESS = '255.255.255.255';
const LOCAL_PORT = 12345;

/**
 * Test the low-level UDP socket
 */
async function testUdpSocket(): Promise<boolean> {
  console.log('\n🔍 Testing low-level UDP socket...');
  
  try {
    // Create a socket
    const socket = createSocket({ 
      type: 'udp4', 
      debug: true,
      debugLabel: 'DiagnosticTest' 
    });
    
    // Set up message handler
    let messageReceived = false;
    socket.on('message', (msg, rinfo) => {
      console.log('🔍 Received UDP message:', {
        size: msg.length,
        from: rinfo.address,
        port: rinfo.port,
        family: rinfo.family,
        data: msg.toString('utf8')
      });
      messageReceived = true;
    });
    
    // Bind to test port
    console.log(`🔍 Binding UDP socket to 0.0.0.0:${TEST_PORT}...`);
    await socket.bind(TEST_PORT);
    console.log(`🔍 UDP socket bound to 0.0.0.0:${TEST_PORT}`);
    
    // Send a test message to ourselves
    const testMessage = Buffer.from('DIAGNOSTIC_TEST_' + Date.now());
    console.log(`🔍 Sending test message: ${testMessage.toString()}`);
    
    // Create another socket for sending
    const sendSocket = createSocket({ type: 'udp4', debug: true, debugLabel: 'DiagnosticSend' });
    await sendSocket.bind(LOCAL_PORT);
    await sendSocket.setBroadcast(true);
    await sendSocket.send(testMessage, TEST_PORT, BROADCAST_ADDRESS);
    
    // Wait for message
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Close sockets
    await sendSocket.close();
    await socket.close();
    
    if (messageReceived) {
      console.log('✅ UDP socket test passed: Message received');
      return true;
    } else {
      console.log('❌ UDP socket test failed: No message received');
      return false;
    }
  } catch (error) {
    console.error('❌ UDP socket test failed with error:', error);
    return false;
  }
}

/**
 * Test the ESP32DiscoveryListener
 */
async function testDiscoveryListener(): Promise<boolean> {
  console.log('\n🔍 Testing ESP32DiscoveryListener...');
  
  try {
    // Create discovery listener
    const listener = new ESP32DiscoveryListener({ debug: true });
    
    // Set up discovery event handler
    let discoveryReceived = false;
    listener.on('discovery', (event) => {
      console.log(`🔍 Discovery event received: Device ${event.deviceId} from ${event.address}:${event.port}`);
      discoveryReceived = true;
    });
    
    // Start listening
    console.log('🔍 Starting discovery listener...');
    await listener.start([TEST_PORT]);
    console.log('🔍 Discovery listener started');
    
    // Send a test discovery packet
    console.log('🔍 Sending test discovery packet...');
    const socket = createSocket({ type: 'udp4', debug: true, debugLabel: 'DiscoveryTest' });
    await socket.bind(LOCAL_PORT);
    await socket.setBroadcast(true);
    
    // Create a test discovery packet
    const testPacket = {
      deviceId: 'diagnostic-test-device',
      mac: '12:34:56:78:90:AB',
      type: 'ESP32',
      version: '1.0.0',
      capabilities: ['wifi', 'ble', 'gpio'],
      timestamp: Date.now()
    };
    
    // Send the packet
    await socket.send(JSON.stringify(testPacket), TEST_PORT, BROADCAST_ADDRESS);
    console.log('🔍 Test discovery packet sent');
    
    // Wait for discovery
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Check discovered devices
    const devices = listener.getDevices();
    console.log(`🔍 Discovered ${devices.length} devices`);
    
    // Close resources
    await listener.stop();
    await socket.close();
    
    if (discoveryReceived || devices.length > 0) {
      console.log('✅ Discovery listener test passed: Discovery event received');
      return true;
    } else {
      console.log('❌ Discovery listener test failed: No discovery event received');
      return false;
    }
  } catch (error) {
    console.error('❌ Discovery listener test failed with error:', error);
    return false;
  }
}

/**
 * Test the QuicModel
 */
async function testQuicModel(): Promise<boolean> {
  console.log('\n🔍 Testing QuicModel...');
  
  try {
    // Get QuicModel singleton instance
    const quicModel = QuicModel.getInstance();
    
    // Set up message handler
    let messageReceived = false;
    quicModel.onUdpMessage.listen((msg, rinfo) => {
      console.log('🔍 QuicModel received UDP message:', {
        size: msg.length,
        from: rinfo.address,
        port: rinfo.port,
        family: rinfo.family,
        data: msg.toString('utf8')
      });
      messageReceived = true;
    });
    
    // Initialize QuicModel
    console.log('🔍 Initializing QuicModel...');
    await quicModel.init();
    console.log('🔍 QuicModel initialized');
    
    // Send a test message
    console.log('🔍 Sending test message...');
    const socket = createSocket({ type: 'udp4', debug: true, debugLabel: 'QuicModelTest' });
    await socket.bind(LOCAL_PORT);
    await socket.setBroadcast(true);
    
    const testMessage = Buffer.from('QUIC_MODEL_TEST_' + Date.now());
    await socket.send(testMessage, TEST_PORT, BROADCAST_ADDRESS);
    console.log('🔍 Test message sent');
    
    // Wait for message
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Close resources
    await socket.close();
    await quicModel.shutdown();
    
    if (messageReceived) {
      console.log('✅ QuicModel test passed: Message received');
      return true;
    } else {
      console.log('❌ QuicModel test failed: No message received');
      return false;
    }
  } catch (error) {
    console.error('❌ QuicModel test failed with error:', error);
    return false;
  }
}

/**
 * Test the DeviceDiscoveryManager
 */
async function testDeviceDiscoveryManager(): Promise<boolean> {
  console.log('\n🔍 Testing DeviceDiscoveryManager...');
  
  try {
    // Get QuicModel singleton instance
    const quicModel = QuicModel.getInstance();
    
    // Create DeviceDiscoveryManager
    const discoveryManager = DeviceDiscoveryManager.getInstance();
    
    // Set up discovery event handler
    let deviceDiscovered = false;
    discoveryManager.onDeviceDiscovered.listen((device) => {
      console.log(`🔍 Device discovered: ${device.id} (${device.name}) at ${device.address}:${device.port}`);
      deviceDiscovered = true;
    });
    
    // Set QuicModel
    console.log('🔍 Setting QuicModel on DeviceDiscoveryManager...');
    await discoveryManager.setQuicModel(quicModel);
    console.log('🔍 QuicModel set');
    
    // Start discovery
    console.log('🔍 Starting device discovery...');
    await discoveryManager.startDiscovery();
    console.log('🔍 Device discovery started');
    
    // Send a test discovery packet
    console.log('🔍 Sending test discovery packet...');
    const socket = createSocket({ type: 'udp4', debug: true, debugLabel: 'DiscoveryManagerTest' });
    await socket.bind(LOCAL_PORT);
    await socket.setBroadcast(true);
    
    // Create a test discovery packet
    const testPacket = {
      deviceId: 'diagnostic-test-device',
      mac: '12:34:56:78:90:AB',
      type: 'ESP32',
      version: '1.0.0',
      capabilities: 0x01 | 0x02, // BasicTransfer | Security
      timestamp: Date.now()
    };
    
    // Send the packet
    await socket.send(JSON.stringify(testPacket), TEST_PORT, BROADCAST_ADDRESS);
    console.log('🔍 Test discovery packet sent');
    
    // Wait for discovery
    await new Promise(resolve => setTimeout(resolve, 3000));
    
    // Check discovered devices
    const devices = discoveryManager.getDevices();
    console.log(`🔍 Discovered ${devices.length} devices`);
    
    // Close resources
    await discoveryManager.stopDiscovery();
    await socket.close();
    await quicModel.shutdown();
    
    if (deviceDiscovered || devices.length > 0) {
      console.log('✅ DeviceDiscoveryManager test passed: Device discovered');
      return true;
    } else {
      console.log('❌ DeviceDiscoveryManager test failed: No device discovered');
      return false;
    }
  } catch (error) {
    console.error('❌ DeviceDiscoveryManager test failed with error:', error);
    return false;
  }
}

/**
 * Run all tests
 */
async function runDiagnostics(): Promise<void> {
  console.log('🔍 Starting UDP Discovery Diagnostics...');
  
  // Test UDP socket
  const udpSocketResult = await testUdpSocket();
  
  // Test discovery listener
  const discoveryListenerResult = await testDiscoveryListener();
  
  // Test QuicModel
  const quicModelResult = await testQuicModel();
  
  // Test DeviceDiscoveryManager
  const deviceDiscoveryManagerResult = await testDeviceDiscoveryManager();
  
  // Print summary
  console.log('\n🔍 Diagnostic Results:');
  console.log(`🔍 UDP Socket: ${udpSocketResult ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`🔍 Discovery Listener: ${discoveryListenerResult ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`🔍 QuicModel: ${quicModelResult ? '✅ PASS' : '❌ FAIL'}`);
  console.log(`🔍 DeviceDiscoveryManager: ${deviceDiscoveryManagerResult ? '✅ PASS' : '❌ FAIL'}`);
  
  // Provide recommendations
  console.log('\n🔍 Recommendations:');
  
  if (!udpSocketResult) {
    console.log('❌ Fix the low-level UDP socket implementation');
  }
  
  if (!discoveryListenerResult && udpSocketResult) {
    console.log('❌ Fix the ESP32DiscoveryListener implementation');
  }
  
  if (!quicModelResult && discoveryListenerResult) {
    console.log('❌ Fix the QuicModel implementation');
  }
  
  if (!deviceDiscoveryManagerResult && quicModelResult) {
    console.log('❌ Fix the DeviceDiscoveryManager implementation');
  }
  
  if (udpSocketResult && discoveryListenerResult && quicModelResult && deviceDiscoveryManagerResult) {
    console.log('✅ All components are working correctly. The issue might be in the UI integration.');
    console.log('✅ Check that the DeviceDiscoveryManager is properly initialized in the app.');
    console.log('✅ Verify that the DeviceDiscoveryService is registered and used correctly.');
  }
}

// Run diagnostics
if (typeof require !== 'undefined' && require.main === module) {
  runDiagnostics().catch(err => {
    console.error('Diagnostics failed:', err);
    process.exit(1);
  });
}

export { runDiagnostics }; 
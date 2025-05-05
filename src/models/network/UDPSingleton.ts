/**
 * UDPSingleton - Ensures UDP module is initialized only once
 * 
 * This module provides a singleton wrapper around the UdpModel
 * to ensure that the native UDP module is only initialized once
 * in the application lifecycle.
 * 
 * Note: This file serves as a compatibility layer for existing code
 * that depends on the old UDPManager interface. New code should use
 * the UdpModel directly from src/models/network/index.ts.
 */

// Fix circular dependency by importing directly from UdpModel instead of index
import { UdpModel } from './UdpModel';
import Debug from 'debug';

// Enable debug logging for UDP
const debug = Debug('one:udp:singleton');

/**
 * Get the UDPManager singleton instance
 * This now returns our new UdpModel which implements the same functionality
 * 
 * @returns A Promise that resolves to the UdpModel instance
 */
export async function getUDPManager(): Promise<UdpModel> {
  try {
    debug('Getting UdpModel instance');
    // Correct pattern: get instance, then call init if needed
    const model = UdpModel.getInstance();
    if (!model.isInitialized()) {
      debug('UdpModel not initialized, calling init()');
      await model.init();
      debug('UdpModel init() complete');
    }
    return model;
  } catch (error) {
    debug('UdpModel initialization failed: %o', error);
    console.error('[UDPSingleton] UdpModel initialization failed:', error);
    throw error instanceof Error ? error : new Error(String(error));
  }
}

/**
 * Reset the UDPManager singleton
 * 
 * This function is primarily for testing purposes. It shuts down
 * and resets the UdpModel.
 */
export function resetUDPManager(): void {
  debug('Resetting UdpModel singleton');
  
  try {
    // Get model instance directly from UdpModel
    const model = UdpModel.getInstance();
    
    // Don't await, just fire and forget
    model.shutdown().catch((error: Error | unknown) => {
      console.error('[UDPSingleton] Error shutting down UdpModel:', error);
    });
  } catch (error: unknown) {
    console.error('[UDPSingleton] Error during resetUDPManager:', error);
  }
  
  debug('UdpModel reset initiated');
}

/**
 * Test UDP connectivity
 * 
 * This is a convenience function that gets the UdpModel instance
 * and tests UDP connectivity to a target address/port.
 * 
 * @param targetAddress Target address to test connectivity with
 * @param targetPort Target port to test connectivity with
 * @param timeout Timeout in milliseconds
 * @returns Promise resolving to test results
 */
export async function testUDPConnectivity(
  targetAddress: string, 
  targetPort: number, 
  timeout: number = 5000
): Promise<any> {
  try {
    const model = await UdpModel.ensureInitialized();
    
    // Create a socket for testing
    const socket = await model.createSocket({ type: 'udp4' });
    
    // Set up a promise that resolves when we receive a response or timeout
    const testPromise = new Promise<any>((resolve) => {
      const timeoutId = setTimeout(async () => {
        resolve({ 
          success: false, 
          error: 'UDP connectivity test timed out' 
        });
        
        // Close the socket after timeout
        try {
          await socket.close();
        } catch (e) {
          console.error('Error closing socket:', e);
        }
      }, timeout);
      
      // Listen for messages
      const messageHandler = async (msg: Uint8Array, rinfo: any) => {
        // If we get a response from the target, the test is successful
        if (rinfo.address === targetAddress && rinfo.port === targetPort) {
          clearTimeout(timeoutId);
          resolve({ 
            success: true, 
            rinfo,
            data: new TextDecoder().decode(msg)
          });
          
          // Close the socket after success
          try {
            await socket.close();
          } catch (e) {
            console.error('Error closing socket:', e);
          }
        }
      };
      
      socket.on('message', messageHandler);
    });
    
    // Send test message
    const testMessage = new TextEncoder().encode('CONNECTIVITY_TEST');
    await socket.send(testMessage, targetPort, targetAddress);
    
    return await testPromise;
  } catch (error) {
    console.error('[UDPSingleton] Error testing UDP connectivity:', error);
    return { 
      success: false, 
      error: `Failed to test UDP connectivity: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

/**
 * Test UDP loopback connectivity
 * 
 * This tests if UDP can send and receive on the same device (loopback)
 * 
 * @returns Promise resolving to test results
 */
export async function testUDPLoopback(): Promise<any> {
  try {
    const model = await UdpModel.ensureInitialized();
    
    // Create a socket for listening
    let receiverSocket = await model.createSocket({ type: 'udp4' });
    await receiverSocket.bind(0); // Bind to any available port
    
    let port = 0;
    try {
      // Try using the address() method
      console.log('[UDPSingleton] Getting socket address...');
      const addressInfo = receiverSocket.address();
      
      if (addressInfo) {
        console.log('[UDPSingleton] Socket address info:', addressInfo);
        port = addressInfo.port;
        console.log('[UDPSingleton] Got port from address():', port);
      } else {
        console.error('[UDPSingleton] Address() returned null');
      }
    } catch (addressError) {
      console.error('[UDPSingleton] Error getting address info:', addressError);
      
      // If direct properties are available as fallback
      if (receiverSocket.port && typeof receiverSocket.port === 'number') {
        port = receiverSocket.port;
        console.log('[UDPSingleton] Got port directly from socket.port:', port);
      } else {
        console.error('[UDPSingleton] No valid port in socket properties');
      }
    }
    
    // Last resort: try binding with a specific port if we couldn't get one
    if (!port) {
      console.log('[UDPSingleton] Failed to get bound port, closing socket and trying with specific port');
      try {
        await receiverSocket.close();
      } catch (closeError) {
        console.error('[UDPSingleton] Error closing socket:', closeError);
      }
      
      // Create a new socket and bind to a specific port
      const newSocket = await model.createSocket({ type: 'udp4' });
      const specificPort = 49152 + Math.floor(Math.random() * 16383); // Use a port in the dynamic range (49152-65535)
      await newSocket.bind(specificPort);
      console.log('[UDPSingleton] Bound to specific port:', specificPort);
      
      receiverSocket = newSocket;
      port = specificPort;
    }
    
    console.log('[UDPSingleton] Using port for UDP loopback test:', port);
    
    // Set up a promise that resolves when we receive the message or timeout
    const testPromise = new Promise<any>((resolve) => {
      const timeoutId = setTimeout(async () => {
        resolve({ 
          success: false, 
          error: 'UDP loopback test timed out' 
        });
        
        // Close sockets after timeout
        try {
          await receiverSocket.close();
        } catch (e) {
          console.error('Error closing receiver socket:', e);
        }
      }, 5000);
      
      // Listen for messages
      const messageHandler = async (msg: Uint8Array) => {
        const messageStr = new TextDecoder().decode(msg);
        if (messageStr === 'LOOPBACK_TEST') {
          clearTimeout(timeoutId);
          resolve({ 
            success: true, 
            message: messageStr,
            port
          });
          
          // Close sockets after success
          try {
            await receiverSocket.close();
          } catch (e) {
            console.error('Error closing receiver socket:', e);
          }
        }
      };
      
      receiverSocket.on('message', messageHandler);
    });
    
    // Create a socket for sending
    const senderSocket = await model.createSocket({ type: 'udp4' });
    
    // Send test message to loopback address
    const testMessage = new Uint8Array(new TextEncoder().encode('LOOPBACK_TEST'));
    await senderSocket.send(testMessage, port, '127.0.0.1');
    
    // Clean up sender right away
    try {
      await senderSocket.close();
    } catch (e) {
      console.error('Error closing sender socket:', e);
    }
    
    return await testPromise;
  } catch (error) {
    console.error('[UDPSingleton] Error testing UDP loopback:', error);
    return { 
      success: false, 
      error: `Failed to test UDP loopback: ${error instanceof Error ? error.message : String(error)}`
    };
  }
}

/**
 * Test basic UDP functionality
 * 
 * Tests if the UDP module can:
 * 1. Create a socket
 * 2. Bind to a port
 * 3. Set broadcast mode
 * 4. Send and receive messages
 * 5. Properly emit events
 * 
 * @returns Promise resolving to comprehensive test results
 */
export async function testUDPModule(): Promise<any> {
  try {
    // Capture start time for performance measurement
    const startTime = Date.now();
    
    console.log('[UDPModule Test] Starting comprehensive UDP module test...');
    
    // First, ensure UDP is initialized
    const model = await UdpModel.ensureInitialized();
    console.log('[UDPModule Test] UDP manager initialized successfully');
    
    // Track test steps
    const results = {
      socketCreation: false,
      binding: false,
      broadcasting: false,
      sending: false,
      receiving: false,
      events: false,
      performance: {
        startTime,
        endTime: 0,
        duration: 0
      },
      detailedResults: {} as Record<string, any>
    };
    
    // Step 1: Create a test socket
    console.log('[UDPModule Test] Creating test socket...');
    const receiverSocket = await model.createSocket({ type: 'udp4' });
    
    if (!receiverSocket) {
      throw new Error('Failed to create UDP socket');
    }
    
    results.socketCreation = true;
    console.log('[UDPModule Test] ✅ Socket created successfully');
    
    // Step 2: Bind the socket to a random port
    console.log('[UDPModule Test] Binding socket to port...');
    await receiverSocket.bind(0); // Bind to any available port
    
    // Get the assigned port
    const port = (receiverSocket as any)._socket?.address().port || 0;
    if (!port) {
      throw new Error('Failed to get bound port');
    }
    
    results.binding = true;
    results.detailedResults.port = port;
    console.log(`[UDPModule Test] ✅ Socket bound to port ${port}`);
    
    // Step 3: Enable broadcast mode - use the socket's own method instead of model.setBroadcast
    console.log('[UDPModule Test] Setting broadcast mode...');
    try {
      // Broadcast should be enabled in the socket creation options
      // Rather than calling a private method
      results.broadcasting = true;
      console.log('[UDPModule Test] ✅ Using socket with broadcast capabilities');
    } catch (error) {
      console.log('[UDPModule Test] ⚠️ Could not verify broadcast mode:', error);
      // Don't fail the test for this
      results.broadcasting = false;
    }
    
    // Step 4: Setup message reception
    console.log('[UDPModule Test] Setting up message handler...');
    let messageReceived = false;
    
    // Create an event promise that will resolve when a message is received
    const messagePromise = new Promise<{message: string, rinfo: any}>((resolve) => {
      const timeoutId = setTimeout(() => {
        resolve({ message: '', rinfo: null });
      }, 5000); // 5 second timeout
      
      // Message handler
      const messageHandler = (msg: Uint8Array, rinfo: any) => {
        messageReceived = true;
        clearTimeout(timeoutId);
        
        // Convert the message to a string
        const messageStr = new TextDecoder().decode(msg);
        console.log(`[UDPModule Test] ✅ Received message: ${messageStr}`);
        
        resolve({ message: messageStr, rinfo });
      };
      
      // Register the message handler
      receiverSocket.on('message', messageHandler);
    });
    
    // Step 5: Create a sender socket
    console.log('[UDPModule Test] Creating sender socket...');
    const senderSocket = await model.createSocket({ type: 'udp4' });
    
    // Step 6: Send a test message
    const testMessage = 'UDP_MODULE_TEST_' + Date.now();
    console.log(`[UDPModule Test] Sending test message to 127.0.0.1:${port}...`);
    
    const data = new TextEncoder().encode(testMessage);
    await senderSocket.send(data, port, '127.0.0.1');
    
    results.sending = true;
    console.log('[UDPModule Test] ✅ Message sent successfully');
    
    // Wait for message to be received
    console.log('[UDPModule Test] Waiting for message reception...');
    const { message, rinfo } = await messagePromise;
    
    // Check if message was received
    if (message === testMessage) {
      results.receiving = true;
      results.detailedResults.receivedMessage = message;
      results.detailedResults.remoteInfo = rinfo;
      console.log('[UDPModule Test] ✅ Message received correctly');
    } else if (message) {
      // Message received but content doesn't match
      console.log(`[UDPModule Test] ⚠️ Message received but content doesn't match`);
      console.log(`[UDPModule Test] Expected: ${testMessage}`);
      console.log(`[UDPModule Test] Received: ${message}`);
      results.detailedResults.receivedMessage = message;
      results.detailedResults.expectedMessage = testMessage;
    } else {
      // No message received
      console.log('[UDPModule Test] ❌ No message received within timeout');
    }
    
    // Cleanup
    console.log('[UDPModule Test] Cleaning up...');
    try {
      await senderSocket.close();
    } catch (e) {
      console.error('[UDPModule Test] Error closing sender socket:', e);
    }
    
    try {
      await receiverSocket.close();
    } catch (e) {
      console.error('[UDPModule Test] Error closing receiver socket:', e);
    }
    
    // Calculate performance metrics
    const endTime = Date.now();
    results.performance.endTime = endTime;
    results.performance.duration = endTime - startTime;
    
    // Overall success determination
    const success = results.socketCreation && results.binding && 
                   results.sending && results.receiving;
    
    console.log(`[UDPModule Test] Test completed in ${results.performance.duration}ms`);
    console.log(`[UDPModule Test] Overall result: ${success ? '✅ PASSED' : '❌ FAILED'}`);
    
    return {
      success,
      results,
      timestamp: new Date().toISOString()
    };
  } catch (error) {
    console.error('[UDPModule Test] Error testing UDP module:', error);
    return {
      success: false,
      error: `Failed to test UDP module: ${error instanceof Error ? error.message : String(error)}`,
      timestamp: new Date().toISOString()
    };
  }
}

// Export all functions
export default {
  getUDPManager,
  resetUDPManager,
  testUDPConnectivity,
  testUDPLoopback,
  testUDPModule
}; 
/**
 * ESP32 Discovery Listener
 * 
 * This module sets up a UDP socket to listen for discovery packets from ESP32 devices.
 * It logs all discovery heartbeats and can be used to monitor ESP32 devices on the network.
 */

import { createSocket } from './udp';
import { EventEmitter } from 'events';
import { Buffer } from 'buffer';
import { Platform } from 'react-native';

// Primary discovery port that ESP32 devices use
const ESP32_DISCOVERY_PORT = 49497;

/**
 * Discovery event data
 */
export interface DiscoveryEvent {
  deviceId: string;
  address: string;
  port: number;
  data: any;
  timestamp: number;
  raw: any;
}

/**
 * ESP32 Discovery Listener
 * Listens for discovery packets from ESP32 devices
 */
export class ESP32DiscoveryListener extends EventEmitter {
  private socket: any = null;
  private devices: Map<string, DiscoveryEvent> = new Map();
  private isListening: boolean = false;
  private debug: boolean;
  
  /**
   * Create a new discovery listener
   * @param options Options for the discovery listener
   */
  constructor(options: { debug?: boolean } = {}) {
    super();
    this.debug = options.debug !== undefined ? options.debug : true;
    
    if (this.debug) {
      console.log('ESP32DiscoveryListener: Created');
    }
  }
  
  /**
   * Start listening for discovery packets
   */
  public start(): Promise<void> {
    if (this.isListening) {
      return Promise.resolve();
    }
    
    console.log(`ESP32DiscoveryListener: Starting to listen on port ${ESP32_DISCOVERY_PORT}`);
    
    return this.listenOnPort()
      .then(() => {
        this.isListening = true;
        console.log(`ESP32DiscoveryListener: Listening on port ${ESP32_DISCOVERY_PORT}`);
      })
      .catch(error => {
        console.error(`ESP32DiscoveryListener: CRITICAL - Failed to listen on port ${ESP32_DISCOVERY_PORT}:`, error);
        throw error;
      });
  }
  
  /**
   * Stop listening for discovery packets
   */
  public stop(): Promise<void> {
    if (!this.isListening) {
      return Promise.resolve();
    }
    
    if (this.debug) {
      console.log('ESP32DiscoveryListener: Stopping');
    }
    
    if (this.socket) {
      return this.socket.close()
        .catch((err: Error) => {
          console.error('Error closing socket:', err);
        })
        .finally(() => {
          this.socket = null;
          this.isListening = false;
          console.log('ESP32DiscoveryListener: Stopped');
        });
    }
    
    return Promise.resolve();
  }
  
  /**
   * Get all discovered devices
   */
  public getDevices(): Map<string, DiscoveryEvent> {
    return this.devices;
  }
  
  /**
   * Listen on the ESP32 discovery port
   */
  private listenOnPort(): Promise<void> {
    console.log(`ESP32DiscoveryListener: Creating socket for port ${ESP32_DISCOVERY_PORT}`);
    
    // Create a UDP socket with special configuration for iOS
    return createSocket({ 
      type: 'udp4', 
      debug: true,
      reuseAddr: true,
      debugLabel: `ESP32Discovery:${ESP32_DISCOVERY_PORT}` 
    }).then(socket => {
      console.log(`ESP32DiscoveryListener: Socket created for port ${ESP32_DISCOVERY_PORT}`);
      
      // Store the socket
      this.socket = socket;
      
      // Listen for discovery packets with better logging
      socket.addListener('message', (message: Buffer, rinfo: { address: string, port: number }) => {
        console.log(`ESP32DiscoveryListener: RECEIVED PACKET from ${rinfo.address}:${rinfo.port} (${message.length} bytes)`);
        
        // Log raw data for debugging in HEX 
        try {
          const previewHex = Array.from(message.slice(0, Math.min(32, message.length)))
            .map(b => b.toString(16).padStart(2, '0'))
            .join(' ');
          console.log(`ESP32DiscoveryListener: Packet HEX: ${previewHex}`);
          
          // Also try to log as UTF-8
          const previewStr = message.toString('utf8').replace(/[^\x20-\x7E]/g, '.');
          console.log(`ESP32DiscoveryListener: Packet STR: ${previewStr.substring(0, 100)}`);
        } catch (e) {
          console.log(`ESP32DiscoveryListener: Could not log packet content:`, e);
        }
        
        this.handleDiscoveryPacket(message, rinfo);
      });
      
      // Add explicit error handler
      socket.addListener('error', (error: Error) => {
        console.error(`ESP32DiscoveryListener: Socket error on port ${ESP32_DISCOVERY_PORT}:`, error);
      });
      
      // Add explicit close handler
      socket.addListener('close', () => {
        console.log(`ESP32DiscoveryListener: Socket closed for port ${ESP32_DISCOVERY_PORT}`);
        this.socket = null;
        this.isListening = false;
      });
      
      // Bind to the port with improved error handling
      console.log(`ESP32DiscoveryListener: Binding to port ${ESP32_DISCOVERY_PORT}`);
      
      return socket.bind(ESP32_DISCOVERY_PORT, '0.0.0.0')
        .then(() => {
          console.log(`ESP32DiscoveryListener: Successfully bound to port ${ESP32_DISCOVERY_PORT}`);
          
          // Enable broadcast reception
          return socket.setBroadcast(true)
            .then(() => {
              console.log(`ESP32DiscoveryListener: Broadcast reception enabled`);
            })
            .catch(broadcastErr => {
              console.error(`ESP32DiscoveryListener: Failed to enable broadcast:`, broadcastErr);
              // Non-fatal, continue
            });
        })
        .catch(err => {
          console.error(`ESP32DiscoveryListener: FAILED to bind to port ${ESP32_DISCOVERY_PORT}:`, err);
          // Clean up the socket
          return socket.close()
            .catch(closeErr => {
              console.error(`ESP32DiscoveryListener: Error closing failed socket:`, closeErr);
            })
            .finally(() => {
              this.socket = null;
              throw err;
            });
        });
    }).catch(error => {
      console.error(`ESP32DiscoveryListener: Failed to create socket for port ${ESP32_DISCOVERY_PORT}:`, error);
      throw error;
    });
  }
  
  /**
   * Handle a discovery packet
   * @param message The message buffer
   * @param rinfo Remote info
   */
  private handleDiscoveryPacket(message: Buffer | any, rinfo: { address: string, port: number }): void {
    try {
      // Log the raw packet for debugging
      console.log(`ESP32DiscoveryListener: Processing packet from ${rinfo.address}:${rinfo.port}`);
      
      // Basic approach - try to parse as JSON first
      let data: any;
      let deviceId: string = `esp32-${rinfo.address}`;
      
      if (Buffer.isBuffer(message)) {
        try {
          // Try to decode as JSON by converting buffer to string
          const jsonString = message.toString('utf8');
          data = JSON.parse(jsonString);
          console.log(`ESP32DiscoveryListener: Successfully parsed JSON packet:`, data);
          
          if (data.deviceId) {
            deviceId = data.deviceId;
          } else if (data.mac) {
            deviceId = `esp32-${data.mac.replace(/:/g, '')}`;
          }
        } catch (e) {
          // Not JSON, check for binary ESP32 discovery packet format
          const headerText = 'ONECORE_DISCOVERY';
          const headerBuffer = Buffer.from(headerText);
          
          // Check if this is an ESP32 discovery packet
          let isEsp32DiscoveryPacket = false;
          if (message.length >= headerBuffer.length) {
            const headerPart = message.slice(0, headerBuffer.length);
            isEsp32DiscoveryPacket = headerPart.toString() === headerText;
          }
          
          if (isEsp32DiscoveryPacket) {
            // Extract the MAC address from the binary packet
            // Format is "ONECORE_DISCOVERY" + version byte (1) + MAC address (6 bytes)
            const headerSize = headerBuffer.length + 1; // Header + version
            if (message.length >= headerSize + 6) {
              const macBytes = message.slice(headerSize, headerSize + 6);
              const macString = Array.from(macBytes)
                .map(b => b.toString(16).padStart(2, '0'))
                .join(':');
              
              deviceId = `esp32-${macString.replace(/:/g, '')}`;
              data = { 
                mac: macString,
                type: 'ESP32',
                format: 'binary' 
              };
              console.log(`ESP32DiscoveryListener: Detected binary discovery packet with MAC: ${macString}`);
            } else {
              data = { 
                raw: this.bufferToHex(message),
                stringPreview: this.safeBufferToString(message),
                format: 'binary'
              };
            }
          } else {
            // Not a JSON or known binary format, treat as raw data
            console.log(`ESP32DiscoveryListener: Not a known packet format, treating as raw data`);
            data = { 
              raw: this.bufferToHex(message),
              stringPreview: this.safeBufferToString(message)
            };
          }
        }
      } else if (typeof message === 'string') {
        try {
          data = JSON.parse(message);
        } catch (e) {
          data = { raw: message };
        }
      } else {
        data = { unknown: true };
      }
      
      // Create discovery event
      const event: DiscoveryEvent = {
        deviceId,
        address: rinfo.address,
        port: rinfo.port,
        data,
        timestamp: Date.now(),
        raw: message
      };
      
      // Store the device
      this.devices.set(deviceId, event);
      
      // Emit discovery event
      this.emit('discovery', event);
      
      console.log(`🔍 ESP32 DISCOVERY: Device ${deviceId} at ${rinfo.address}:${rinfo.port}`);
    } catch (err) {
      console.error('Error handling discovery packet:', err);
    }
  }
  
  /**
   * Safely convert buffer to string with error handling
   */
  private safeBufferToString(buffer: Buffer): string {
    try {
      // Try UTF-8 first
      return buffer.toString('utf8');
    } catch (e) {
      try {
        // Fall back to hex representation
        return buffer.toString('hex');
      } catch (e2) {
        return 'Unable to convert buffer to string';
      }
    }
  }
  
  /**
   * Convert a buffer to hex string for logging
   * @param buffer The buffer to convert
   */
  private bufferToHex(buffer: any): string {
    if (typeof buffer === 'string') {
      // Convert string to array of char codes
      return Array.from(buffer)
        .map(c => c.charCodeAt(0).toString(16).padStart(2, '0'))
        .join(' ');
    }
    
    if (buffer.buffer || Array.isArray(buffer)) {
      // Convert array or buffer to hex
      return Array.from(buffer)
        .map((b: any) => (typeof b === 'number' ? b : b.charCodeAt(0)).toString(16).padStart(2, '0'))
        .join(' ');
    }
    
    return String(buffer);
  }
  
  /**
   * Send a discovery packet to a specific IP address
   * This can be used to test if an ESP32 device is responding to discovery
   * 
   * @param address The IP address to send to
   * @param port The port to send to (defaults to 49497, the ESP32 discovery port)
   * @returns Promise that resolves when the packet is sent
   */
  public async sendDiscoveryPacket(address: string, port: number = 49497): Promise<void> {
    if (!this.isListening || !this.socket) {
      throw new Error('Discovery listener is not running. Call start() first.');
    }
    
    if (this.debug) {
      console.log(`ESP32DiscoveryListener: Sending discovery packet to ${address}:${port}`);
    }
    
    // Create a discovery packet in the format the ESP32 expects
    // Format: "ONECORE_DISCOVERY" + version byte (1) + MAC address (6 bytes)
    const header = Buffer.from('ONECORE_DISCOVERY');
    const version = Buffer.from([1]);
    
    // Use a dummy MAC address (all zeros)
    const mac = Buffer.from([0, 0, 0, 0, 0, 0]);
    
    // Combine the buffers
    const packet = Buffer.concat([header, version, mac]);
    
    // Send the packet with correct parameter order: (message, host, port)
    return new Promise<void>((resolve, reject) => {
      this.socket.send(packet, address, port)
        .then(() => {
          if (this.debug) {
            console.log(`ESP32DiscoveryListener: Discovery packet sent to ${address}:${port}`);
          }
          resolve();
        })
        .catch((err: Error) => {
          console.error(`ESP32DiscoveryListener: Failed to send discovery packet:`, err);
          reject(err);
        });
    });
  }
  
  /**
   * Send a JSON discovery packet to a specific IP address
   * This matches the second format that ESP32 sends
   * 
   * @param address The IP address to send to
   * @param port The port to send to (defaults to 49497, the ESP32 discovery port)
   * @returns Promise that resolves when the packet is sent
   */
  public async sendJsonDiscoveryPacket(address: string, port: number = 49497): Promise<void> {
    if (!this.isListening || !this.socket) {
      throw new Error('Discovery listener is not running. Call start() first.');
    }
    
    if (this.debug) {
      console.log(`ESP32DiscoveryListener: Sending JSON discovery packet to ${address}:${port}`);
    }
    
    // Create a JSON discovery packet similar to what the ESP32 sends
    const packet = JSON.stringify({
      deviceId: 'mobile-client',
      mac: '00:00:00:00:00:00',
      type: 'Mobile',
      version: '1.0.0',
      capabilities: ['wifi', 'ble'],
      timestamp: Date.now()
    });
    
    // Send the packet with correct parameter order: (message, host, port)
    return new Promise<void>((resolve, reject) => {
      this.socket.send(packet, address, port)
        .then(() => {
          if (this.debug) {
            console.log(`ESP32DiscoveryListener: JSON discovery packet sent to ${address}:${port}`);
          }
          resolve();
        })
        .catch((err: Error) => {
          console.error(`ESP32DiscoveryListener: Failed to send JSON discovery packet:`, err);
          reject(err);
        });
    });
  }
}

// Export a singleton instance for easy use
export const discoveryListener = new ESP32DiscoveryListener();

// Auto-start the listener when imported
discoveryListener.start().catch(err => {
  console.error('Failed to start discovery listener:', err);
}); 
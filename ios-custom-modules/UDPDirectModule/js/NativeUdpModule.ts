import type { TurboModule } from 'react-native/Libraries/TurboModule/RCTExport';
import { TurboModuleRegistry } from 'react-native';

// Define the structure for socket options expected by the native module
export interface UdpSocketOptionsSpec {
  type: string; // 'udp4' | 'udp6'
  reuseAddr: boolean;
  broadcast: boolean;
  debug?: boolean;
  debugLabel?: string;
  direct?: boolean;
}

// Define the structure for bind info returned by the native module
export interface BindInfoSpec {
  address: string;
  port: number;
}

// Define options for send operation
export interface SendOptionsSpec {
  timeout?: number;
  ttl?: number;
}

// Define the main interface for the TurboModule
export interface Spec extends TurboModule {
  // Socket Management
  createSocket(options: UdpSocketOptionsSpec): Promise<{socketId: string}>; // Returns socket ID as string
  bind(socketId: string, port: number, address: string): Promise<BindInfoSpec>;
  close(socketId: string): Promise<void>;
  closeAllSockets(): Promise<{ closed: number }>;

  // Data Transmission
  send(socketId: string, base64Data: string, port: number, address: string, options?: SendOptionsSpec): Promise<void>;
  sendFromArrayBuffer(socketId: string, bufferId: number, offset: number, length: number, port: number, address: string, options?: SendOptionsSpec): Promise<void>;

  // Buffer Management (for zero-copy)
  createSharedArrayBuffer(size: number): Promise<{ bufferId: number }>; // Returns an object with the bufferId
  releaseSharedArrayBuffer(bufferId: number): Promise<void>;
  getSharedBufferObject?(bufferId: number): Promise<ArrayBuffer>; // For receiving data - using ArrayBuffer for React Native compatibility

  // Network Information
  getLocalIPAddresses(): string[]; // Returns array of local IP addresses
  address(socketId: string): Promise<{ address: string; port: number; family: string; bound?: boolean }>;

  // Socket Options
  setBroadcast(socketId: string, flag: boolean): Promise<void>;
  setTTL(socketId: string, ttl: number): Promise<void>;
  setMulticastTTL(socketId: string, ttl: number): Promise<void>;
  setMulticastLoopback(socketId: string, flag: boolean): Promise<void>;
  setMulticastInterface(socketId: string, multicastInterfaceAddress: string): Promise<void>;
  
  // Multicast Operations
  addMembership(socketId: string, multicastAddress: string, interfaceAddress: string): Promise<void>;
  dropMembership(socketId: string, multicastAddress: string, interfaceAddress: string): Promise<void>;
  
  // Event Handling
  setDataEventHandler(socketId: string): Promise<void>;
  
  // Optional: For releasing ports if needed
  forciblyReleasePort?(port: number): Promise<{ released: boolean; closedCount: number }>;

  // Event Emitter support (Native -> JS)
  addListener(eventName: string): void;
  removeListeners(count: number): void;
  
  // Constants
  getConstants(): {
    VERSION: string;
    TURBO_ENABLED: boolean;
  };
}

// Export the TurboModule
export default TurboModuleRegistry.get<Spec>('UDPDirectModule'); 
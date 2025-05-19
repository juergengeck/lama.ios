import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * UDPDirectModule interface for zero-copy buffer access in React Native.
 * Provides high-performance UDP socket operations with direct buffer manipulation.
 */
export interface Spec extends TurboModule {
  // Direct Buffer Methods
  createDirectBuffer: (size: number) => object;
  releaseDirectBuffer: (buffer: object) => void;
  
  // Socket Management
  createSocket: (options: {
    ipv6?: boolean;
    v6Only?: boolean;
    broadcast?: boolean;
    recvBufferSize?: number;
  }) => Promise<number>;
  
  closeSocket: (socketId: number) => Promise<boolean>;
  bind: (socketId: number, port: number, address: string) => Promise<boolean>;
  
  // Buffer Management
  createSharedArrayBuffer: (size: number) => Promise<number>;
  releaseSharedArrayBuffer: (bufferId: number) => Promise<boolean>;
  writeToSharedArrayBuffer: (bufferId: number, data: any, offset: number) => Promise<number>;
  
  // UDP Operations
  sendFromArrayBuffer: (
    socketId: number,
    bufferId: number,
    offset: number,
    length: number,
    port: number,
    address: string
  ) => Promise<number>;
  
  // Multicast Support
  joinMulticastGroup: (socketId: number, address: string) => Promise<boolean>;
  leaveMulticastGroup: (socketId: number, address: string) => Promise<boolean>;
  setBroadcast: (socketId: number, enable: boolean) => Promise<boolean>;
  
  // Debugging
  getDiagnostics: () => Promise<object>;
  
  // Constants
  getConstants: () => {
    VERSION: string;
    TURBO_ENABLED: boolean;
  };
}

// Get the TurboModule implementation
export default TurboModuleRegistry.getEnforcing<Spec>('UDPDirectModule'); 
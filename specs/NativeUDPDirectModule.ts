/**
 * UDPDirectModule TurboModule Specification
 * 
 * This file defines the TypeScript interface for the UDPDirectModule TurboModule.
 * It's used by React Native's codegen to generate the necessary C++ code for
 * TurboModule integration.
 */

import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Interface for the UDPDirectModule TurboModule
 */
export interface Spec extends TurboModule {
  // Constants - defined as synchronous method to comply with TurboModule spec
  readonly getConstants: () => {
    VERSION: string;
    TURBO_ENABLED: boolean;
  };
  
  // Socket management
  readonly createSocket: (options: Object) => Promise<number>;
  readonly closeSocket: (socketId: number) => Promise<void>;
  readonly bind: (socketId: number, port: number, address: string) => Promise<void>;
  
  // Data transmission
  readonly send: (socketId: number, buffer: string, port: number, address: string) => Promise<void>;
  readonly sendFromArrayBuffer: (socketId: number, bufferId: number, offset: number, length: number, port: number, address: string) => Promise<void>;
  
  // Multicast functions
  readonly joinMulticastGroup: (socketId: number, address: string) => Promise<void>;
  readonly leaveMulticastGroup: (socketId: number, address: string) => Promise<void>;
  readonly setBroadcast: (socketId: number, enable: boolean) => Promise<void>;
  
  // Buffer management
  readonly createBuffer: (size: number) => number;
  readonly releaseBuffer: (bufferId: number) => void;
  readonly writeToBuffer: (bufferId: number, data: string, offset: number) => boolean;
  readonly readBuffer: (bufferId: number, offset: number, length: number) => string;
  readonly getBufferSize: (bufferId: number) => number;
  readonly listBuffers: () => string;
}

/**
 * Enforce that the module is available for the TurboModule system
 */
export default TurboModuleRegistry.getEnforcing<Spec>('UDPDirectModule'); 
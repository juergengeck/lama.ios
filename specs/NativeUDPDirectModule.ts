import type {TurboModule} from 'react-native/Libraries/TurboModule/RCTExport';
import * as TurboModuleRegistry from 'react-native/Libraries/TurboModule/TurboModuleRegistry';

export interface Spec extends TurboModule {
  // Socket management methods
  createSocket(options: {
    type: string;
    reuseAddr?: boolean;
    broadcast?: boolean;
    debug?: boolean;
    debugLabel?: string;
    direct?: boolean;
  }): Promise<{socketId: string}>;
  
  bind(socketId: string, port: number, address: string): Promise<void>;
  close(socketId: string): Promise<void>;
  send(socketId: string, data: string, port: number, address: string, options: {}): Promise<void>;
  
  // Configuration methods
  setBroadcast(socketId: string, flag: boolean): Promise<void>;
  setDataEventHandler(socketId: string): Promise<void>;
  
  // Event emitter methods (required for RCTEventEmitter)
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

export default TurboModuleRegistry.getEnforcing<Spec>('UDPDirectModule'); 
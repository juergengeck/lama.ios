import type {TurboModule} from 'react-native/Libraries/TurboModule/RCTExport';
import * as TurboModuleRegistry from 'react-native/Libraries/TurboModule/TurboModuleRegistry';
import type {EventEmitter} from 'react-native/Libraries/Types/CodegenTypes';

export type UdpMessageEvent = {
  socketId: string;
  data: string;
  address: string;
  port: number;
  family: string;
};

export type UdpErrorEvent = {
  socketId: string;
  message: string;
};

export type UdpCloseEvent = {
  socketId: string;
};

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
  
  // Event emitters
  readonly onMessage: EventEmitter<UdpMessageEvent>;
  readonly onError: EventEmitter<UdpErrorEvent>;
  readonly onClose: EventEmitter<UdpCloseEvent>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('UDPDirectModule'); 
declare module '@refinio/one.models/lib/models/ConnectionsModel.js' {
  interface ConnectionsModel {
    [key: string]: any;
  }
  const ConnectionsModel: any;
  export default ConnectionsModel;
}

declare module '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js' {
  export interface Invitation {
    token: string;
    publicKey: string;
    url: string;
    [key: string]: any;
  }
}

declare module '@refinio/one.models/lib/misc/OEvent.js' {
  export class OEvent<T extends (...args: any[]) => void> {
    listen(callback: T): { remove?: () => void };
    emit(...args: Parameters<T>): void;
  }
} 
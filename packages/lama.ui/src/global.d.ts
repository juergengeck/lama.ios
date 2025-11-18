/**
 * Global type declarations for lama.ui
 */

// Electron API types
interface ElectronAPI {
  invoke(channel: string, ...args: any[]): Promise<any>;
  on(channel: string, callback: (...args: any[]) => void): void;
  send(channel: string, ...args: any[]): void;
}

// Extend Window interface
declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};

import { createSocket, UDPSocket } from '@refinio/one.core/lib/system/UDPModule';
import Debug from 'debug';

const debug = Debug('one:udp:singleton');

/**
 * UDP singleton for Expo implementation
 * 
 * This provides UDP socket functionality for the application and registers
 * with one.core to make the implementation available across the system.
 * 
 * It handles native expo-specific UDP implementation details that can't
 * be moved to one.core directly.
 */
class UDPSingleton {
  private static instance: UDPSingleton | null = null;
  private _initialized = false;
  private _nativeUDPAvailable = false;
  private _udpInitError: Error | null = null;

  private constructor() {
    debug('UDPSingleton created');
  }

  public static getInstance(): UDPSingleton {
    if (!UDPSingleton.instance) {
      UDPSingleton.instance = new UDPSingleton();
    }
    return UDPSingleton.instance;
  }

  public async initialize(): Promise<void> {
    if (this._initialized) {
      debug('UDPSingleton already initialized');
      return;
    }

    try {
      debug('Initializing UDPSingleton');
      
      // Test if UDP is available by creating a test socket
      try {
        const testSocket = createSocket({ debug: true });
        if (testSocket) {
          this._nativeUDPAvailable = true;
          debug('Native UDP functionality is available');
          
          // Close the test socket
          try {
            await testSocket.close();
            debug('Test socket closed successfully');
          } catch (closeError) {
            debug('Error closing test socket:', closeError);
          }
        }
      } catch (socketError) {
        this._nativeUDPAvailable = false;
        this._udpInitError = socketError instanceof Error ? socketError : new Error(String(socketError));
        debug('Native UDP is not available:', this._udpInitError);
        
        // Try dynamic import as an alternative approach
        try {
          debug('Attempting to dynamically import UDP module');
          const UDPModule = await import('@refinio/one.core/lib/system/UDPModule');
          if (UDPModule && typeof UDPModule.createSocket === 'function') {
            this._nativeUDPAvailable = true;
            debug('Successfully imported UDP module dynamically');
          }
        } catch (importError) {
          debug('Dynamic import of UDP module failed:', importError);
        }
      }

      this._initialized = true;
      debug('UDPSingleton initialized successfully. Native UDP available:', this._nativeUDPAvailable);
    } catch (error) {
      debug('Failed to initialize UDPSingleton:', error);
      this._udpInitError = error instanceof Error ? error : new Error(String(error));
      throw error;
    }
  }

  /**
   * Create a UDP socket with the Expo implementation
   * This method ensures we're using our native implementation
   */
  public createSocket(options?: { type?: string; debug?: boolean }): UDPSocket {
    if (!this._initialized) {
      debug('Warning: createSocket called before initialization');
      this.initialize().catch(err => {
        debug('Background initialization failed:', err);
      });
    }

    if (!this._nativeUDPAvailable) {
      debug('Warning: Native UDP is not available, socket may not work correctly');
    }
    
    return createSocket(options);
  }

  public isInitialized(): boolean {
    return this._initialized;
  }
  
  public isNativeUDPAvailable(): boolean {
    return this._nativeUDPAvailable;
  }
  
  public getInitError(): Error | null {
    return this._udpInitError;
  }
}

export default UDPSingleton; 
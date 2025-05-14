/**
 * DirectBuffer.ts
 * 
 * This module provides a managed interface to the 
 * native UDPDirectModule's shared memory buffer pool.
 * 
 * It allows for efficient zero-copy handling of binary data
 * between JavaScript and native code.
 */

import { NativeModules, Platform } from 'react-native';
import Debug from 'debug';

// Set up debug logging
const debug = Debug('one:network:directbuffer');
const log = (message: string, ...args: any[]) => {
  debug(message, ...args);
};

// Try to get the UDPDirectModule
let UDPDirectModule: any;
try {
  UDPDirectModule = NativeModules.UDPDirectModule;
  log('UDPDirectModule loaded:', !!UDPDirectModule);
} catch (error) {
  log('UDPDirectModule not available:', error);
  UDPDirectModule = null;
}

/**
 * Check if direct buffer functionality is available on this platform
 */
export function isDirectBufferSupported(): boolean {
  return !!UDPDirectModule;
}

/**
 * Direct Buffer class for efficient memory handling
 * 
 * This class manages a shared memory buffer that can be used
 * for zero-copy operations with native code.
 */
export class DirectBuffer {
  private bufferId: number;
  private size: number;
  private view: Uint8Array | null = null;
  
  /**
   * Create a direct buffer of the specified size
   * 
   * @param sizeOrBufferId Either the size for a new buffer or an existing buffer ID
   * @param existingBuffer Whether this is an existing buffer ID
   */
  private constructor(sizeOrBufferId: number, existingBuffer: boolean = false) {
    if (existingBuffer) {
      // Using an existing buffer
      this.bufferId = sizeOrBufferId;
      this.size = 0; // Size will be retrieved from native code
      log(`Wrapping existing buffer ${this.bufferId}`);
    } else {
      // Creating a new buffer
      this.bufferId = -1; // Will be set by allocate()
      this.size = sizeOrBufferId;
      log(`Creating new buffer of size ${this.size}`);
    }
  }
  
  /**
   * Create a new direct buffer
   * 
   * @param size Size of the buffer in bytes
   * @returns New DirectBuffer instance
   */
  public static async create(size: number): Promise<DirectBuffer> {
    if (!UDPDirectModule) {
      throw new Error('UDPDirectModule not available');
    }
    
    const buffer = new DirectBuffer(size);
    await buffer.allocate();
    return buffer;
  }
  
  /**
   * Wrap an existing buffer ID in a DirectBuffer object
   * 
   * @param bufferId ID of the existing buffer
   * @returns DirectBuffer instance wrapping the existing buffer
   */
  public static fromId(bufferId: number): DirectBuffer {
    if (!UDPDirectModule) {
      throw new Error('UDPDirectModule not available');
    }
    
    return new DirectBuffer(bufferId, true);
  }
  
  /**
   * Allocate the native buffer
   */
  private async allocate(): Promise<void> {
    if (this.bufferId !== -1) {
      // Buffer already allocated
      return;
    }
    
    if (!UDPDirectModule) {
      throw new Error('UDPDirectModule not available');
    }
    
    try {
      const bufferId = await UDPDirectModule.createDirectBuffer(this.size);
      this.bufferId = bufferId;
      log(`Buffer ${bufferId} allocated with size ${this.size}`);
    } catch (error) {
      log('Error allocating buffer:', error);
      throw new Error(`Failed to allocate direct buffer: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Release the buffer
   */
  public async release(): Promise<boolean> {
    if (this.bufferId === -1) {
      // Already released
      return true;
    }
    
    if (!UDPDirectModule) {
      throw new Error('UDPDirectModule not available');
    }
    
    try {
      const result = await UDPDirectModule.releaseDirectBuffer(this.bufferId);
      if (result) {
        this.bufferId = -1;
        this.view = null;
      }
      log(`Buffer ${this.bufferId} released: ${result}`);
      return result;
    } catch (error) {
      log('Error releasing buffer:', error);
      throw new Error(`Failed to release direct buffer: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Get the buffer ID
   */
  public getId(): number {
    return this.bufferId;
  }
  
  /**
   * Get the buffer size
   */
  public async getSize(): Promise<number> {
    if (this.size > 0) {
      return this.size;
    }
    
    if (!UDPDirectModule || this.bufferId === -1) {
      throw new Error('Buffer not available');
    }
    
    try {
      this.size = await UDPDirectModule.getDirectBufferSize(this.bufferId);
      return this.size;
    } catch (error) {
      log('Error getting buffer size:', error);
      throw new Error(`Failed to get direct buffer size: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Get a view of the buffer data
   * 
   * Note: Changes to this view are reflected in the native buffer
   */
  public async getView(): Promise<Uint8Array> {
    if (this.view) {
      return this.view;
    }
    
    if (!UDPDirectModule || this.bufferId === -1) {
      throw new Error('Buffer not available');
    }
    
    try {
      const bufferView = await UDPDirectModule.getDirectBufferView(this.bufferId);
      
      if (!bufferView) {
        throw new Error('Failed to get buffer view - received null');
      }
      
      this.view = bufferView;
      return bufferView;
    } catch (error) {
      log('Error getting buffer view:', error);
      throw new Error(`Failed to get direct buffer view: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Write data to the buffer
   * 
   * @param data Data to write
   * @param offset Offset in the buffer (optional)
   */
  public async write(data: Uint8Array | string, offset: number = 0): Promise<number> {
    if (!UDPDirectModule || this.bufferId === -1) {
      throw new Error('Buffer not available');
    }
    
    try {
      const bufferData = typeof data === 'string' ? 
        Buffer.from(data, 'utf-8') : 
        data;
      
      const bytesWritten = await UDPDirectModule.writeToDirectBuffer(
        this.bufferId, 
        bufferData, 
        offset
      );
      
      log(`Wrote ${bytesWritten} bytes to buffer ${this.bufferId} at offset ${offset}`);
      return bytesWritten;
    } catch (error) {
      log('Error writing to buffer:', error);
      throw new Error(`Failed to write to direct buffer: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Read data from the buffer
   * 
   * @param length Length to read (default: entire buffer)
   * @param offset Offset in the buffer (optional)
   */
  public async read(length?: number, offset: number = 0): Promise<Uint8Array> {
    if (!UDPDirectModule || this.bufferId === -1) {
      throw new Error('Buffer not available');
    }
    
    try {
      const size = await this.getSize();
      const readLength = length !== undefined ? length : size - offset;
      
      if (offset + readLength > size) {
        throw new Error(`Read beyond buffer bounds: offset ${offset} + length ${readLength} > size ${size}`);
      }
      
      const data = await UDPDirectModule.readFromDirectBuffer(
        this.bufferId, 
        readLength, 
        offset
      );
      
      if (!data) {
        throw new Error('Failed to read from buffer - received null');
      }
      
      log(`Read ${data.length} bytes from buffer ${this.bufferId} at offset ${offset}`);
      return data;
    } catch (error) {
      log('Error reading from buffer:', error);
      throw new Error(`Failed to read from direct buffer: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

/**
 * Check if the platform supports DirectBuffer functionality
 */
export function checkDirectBufferSupport(): boolean {
  return isDirectBufferSupported();
}

/**
 * Create a new DirectBuffer
 * 
 * @param size Size of the buffer in bytes
 */
export async function createDirectBuffer(size: number): Promise<DirectBuffer> {
  return DirectBuffer.create(size);
}

/**
 * Release a DirectBuffer
 * 
 * @param buffer Buffer to release
 */
export async function releaseDirectBuffer(buffer: DirectBuffer): Promise<boolean> {
  return buffer.release();
}

export default {
  DirectBuffer,
  createDirectBuffer,
  releaseDirectBuffer,
  isDirectBufferSupported,
  checkDirectBufferSupport
}; 
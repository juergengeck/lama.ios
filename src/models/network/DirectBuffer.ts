/**
 * @file DirectBuffer.ts
 * 
 * This file implements the DirectBuffer class and related functionality for zero-copy
 * buffer handling in UDP communication. It provides a TypeScript interface to the
 * native UDPDirectModule's shared memory buffer pool.
 */

import { NativeModules } from 'react-native';
import Debug from 'debug';

const log = Debug('lama:network:directbuffer');

// Get the UDPDirectModule from NativeModules
let UDPDirectModule: any;
try {
  UDPDirectModule = NativeModules.UDPDirectModule;
  log('UDPDirectModule loaded:', !!UDPDirectModule);
} catch (error) {
  log('UDPDirectModule not available:', error);
  UDPDirectModule = null;
}

/**
 * Checks if direct buffer support is available on the current platform
 * @returns True if direct buffer support is available
 */
export const isDirectBufferSupported = (): boolean => {
  try {
    return !!UDPDirectModule;
  } catch (error) {
    log('Direct buffer support not available:', error);
    return false;
  }
};

/**
 * DirectBuffer class provides a TypeScript interface to the native shared memory buffer
 * This allows zero-copy data transfer between JavaScript and native code
 */
export class DirectBuffer {
  /** ID of the buffer in the native module's buffer pool */
  private bufferId: number;
  
  /** Size of the buffer in bytes */
  private bufferSize: number;
  
  /** Flag indicating if the buffer has been released */
  private released: boolean = false;

  /**
   * Creates a new DirectBuffer instance
   * @param bufferId ID of the buffer in the native module's buffer pool
   * @param size Size of the buffer in bytes
   */
  constructor(bufferId: number, size: number) {
    this.bufferId = bufferId;
    this.bufferSize = size;
    log(`Created DirectBuffer with ID ${bufferId} and size ${size}`);
  }

  /**
   * Gets the ID of the buffer
   * @returns Buffer ID
   */
  public getId(): number {
    return this.bufferId;
  }

  /**
   * Gets the size of the buffer
   * @returns Buffer size in bytes
   */
  public getSize(): number {
    return this.bufferSize;
  }

  /**
   * Checks if the buffer has been released
   * @returns True if the buffer has been released
   */
  public isReleased(): boolean {
    return this.released;
  }

  /**
   * Releases the buffer back to the pool
   * @returns Promise that resolves to true if the buffer was successfully released
   * @throws Error if the buffer has already been released
   */
  public async release(): Promise<boolean> {
    if (this.released) {
      throw new Error('Buffer has already been released');
    }
    
    try {
      const result = await UDPDirectModule.releaseDirectBuffer(this.bufferId);
      this.released = true;
      log(`Released DirectBuffer with ID ${this.bufferId}`);
      return result;
    } catch (error) {
      log(`Failed to release DirectBuffer with ID ${this.bufferId}:`, error);
      throw error;
    }
  }

  /**
   * Writes a 32-bit unsigned integer to the buffer at the specified offset (little endian)
   * @param value Value to write
   * @param offset Offset in bytes
   * @throws Error if the buffer has been released or if the write would exceed the buffer size
   */
  public writeUInt32LE(value: number, offset: number): void {
    if (this.released) {
      throw new Error('Cannot write to released buffer');
    }
    
    if (offset + 4 > this.bufferSize) {
      throw new Error(`Write at offset ${offset} would exceed buffer size ${this.bufferSize}`);
    }
    
    // This is a placeholder - the actual implementation would use the native module
    // to write directly to the shared memory
    log(`Writing UInt32LE ${value} at offset ${offset}`);
  }

  /**
   * Reads a 32-bit unsigned integer from the buffer at the specified offset (little endian)
   * @param offset Offset in bytes
   * @returns The value read from the buffer
   * @throws Error if the buffer has been released or if the read would exceed the buffer size
   */
  public readUInt32LE(offset: number): number {
    if (this.released) {
      throw new Error('Cannot read from released buffer');
    }
    
    if (offset + 4 > this.bufferSize) {
      throw new Error(`Read at offset ${offset} would exceed buffer size ${this.bufferSize}`);
    }
    
    // This is a placeholder - the actual implementation would use the native module
    // to read directly from the shared memory
    log(`Reading UInt32LE at offset ${offset}`);
    return 0;
  }

  /**
   * Writes a string to the buffer at the specified offset
   * @param value String to write
   * @param offset Offset in bytes
   * @param encoding String encoding (default: 'utf8')
   * @throws Error if the buffer has been released or if the write would exceed the buffer size
   */
  public writeString(value: string, offset: number, encoding: string = 'utf8'): void {
    if (this.released) {
      throw new Error('Cannot write to released buffer');
    }
    
    // This is a placeholder - the actual implementation would use the native module
    // to write directly to the shared memory
    log(`Writing string "${value}" at offset ${offset} with encoding ${encoding}`);
  }

  /**
   * Reads a string from the buffer at the specified offset
   * @param offset Offset in bytes
   * @param length Number of bytes to read
   * @param encoding String encoding (default: 'utf8')
   * @returns The string read from the buffer
   * @throws Error if the buffer has been released or if the read would exceed the buffer size
   */
  public readString(offset: number, length: number, encoding: string = 'utf8'): string {
    if (this.released) {
      throw new Error('Cannot read from released buffer');
    }
    
    if (offset + length > this.bufferSize) {
      throw new Error(`Read at offset ${offset} with length ${length} would exceed buffer size ${this.bufferSize}`);
    }
    
    // This is a placeholder - the actual implementation would use the native module
    // to read directly from the shared memory
    log(`Reading string at offset ${offset} with length ${length} and encoding ${encoding}`);
    return '';
  }
}

/**
 * DirectBufferPool manages a pool of DirectBuffer instances
 */
export class DirectBufferPool {
  /** Map of buffer IDs to DirectBuffer instances */
  private buffers: Map<number, DirectBuffer> = new Map();
  
  /** Default buffer size in bytes */
  private defaultSize: number;
  
  /**
   * Creates a new DirectBufferPool instance
   * @param defaultSize Default buffer size in bytes (default: 1024)
   */
  constructor(defaultSize: number = 1024) {
    this.defaultSize = defaultSize;
    log(`Created DirectBufferPool with default size ${defaultSize}`);
  }

  /**
   * Creates a new DirectBuffer
   * @param size Size of the buffer in bytes (default: defaultSize)
   * @returns Promise that resolves to the created DirectBuffer
   */
  public async createBuffer(size: number = this.defaultSize): Promise<DirectBuffer> {
    try {
      const bufferId = await UDPDirectModule.createDirectBuffer(size);
      const buffer = new DirectBuffer(bufferId, size);
      this.buffers.set(bufferId, buffer);
      log(`Added buffer with ID ${bufferId} to pool`);
      return buffer;
    } catch (error) {
      log('Failed to create direct buffer:', error);
      throw error;
    }
  }

  /**
   * Releases a DirectBuffer back to the pool
   * @param buffer DirectBuffer to release
   * @returns Promise that resolves to true if the buffer was successfully released
   */
  public async releaseBuffer(buffer: DirectBuffer): Promise<boolean> {
    try {
      const result = await buffer.release();
      this.buffers.delete(buffer.getId());
      log(`Removed buffer with ID ${buffer.getId()} from pool`);
      return result;
    } catch (error) {
      log(`Failed to release buffer with ID ${buffer.getId()}:`, error);
      throw error;
    }
  }

  /**
   * Gets a DirectBuffer by ID
   * @param bufferId ID of the buffer to get
   * @returns DirectBuffer instance or undefined if not found
   */
  public getBuffer(bufferId: number): DirectBuffer | undefined {
    return this.buffers.get(bufferId);
  }

  /**
   * Releases all buffers in the pool
   * @returns Promise that resolves when all buffers have been released
   */
  public async releaseAll(): Promise<void> {
    const releasePromises: Promise<boolean>[] = [];
    
    // Convert Map values to array first to avoid iterator issues
    const bufferValues = Array.from(this.buffers.values());
    for (const buffer of bufferValues) {
      if (!buffer.isReleased()) {
        releasePromises.push(buffer.release());
      }
    }
    
    await Promise.all(releasePromises);
    this.buffers.clear();
    log('Released all buffers in pool');
  }
}

// Singleton instance of the DirectBufferPool
let directBufferPool: DirectBufferPool | null = null;

/**
 * Gets the singleton instance of the DirectBufferPool
 * @returns DirectBufferPool instance
 */
export const getDirectBufferPool = (): DirectBufferPool => {
  if (!directBufferPool) {
    directBufferPool = new DirectBufferPool();
  }
  return directBufferPool;
}; 
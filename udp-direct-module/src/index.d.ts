/**
 * @file UDPDirectModule TypeScript declarations
 * 
 * This file provides TypeScript type definitions for the UDPDirectModule.
 */

import { DirectBuffer } from '../../src/models/network/DirectBuffer';

/**
 * Interface for the UDPDirectModule native module
 */
export interface UDPDirectModuleInterface {
  /**
   * Constants exposed by the native module
   */
  readonly Constants: {
    /** Maximum buffer size supported by the native module */
    MAX_BUFFER_SIZE: number;
    /** Default buffer pool size */
    DEFAULT_POOL_SIZE: number;
  };

  /**
   * Creates a direct buffer of the specified size
   * @param size Size of the buffer to create in bytes
   * @returns Buffer ID that can be used to reference this buffer
   */
  createDirectBuffer(size: number): Promise<number>;

  /**
   * Releases a direct buffer back to the pool
   * @param bufferId ID of the buffer to release
   * @returns True if the buffer was successfully released
   */
  releaseDirectBuffer(bufferId: number): Promise<boolean>;

  /**
   * Sends data using a direct buffer
   * @param socketId ID of the socket to send data on
   * @param bufferId ID of the buffer containing the data
   * @param length Length of data to send
   * @param host Destination host
   * @param port Destination port
   * @returns Number of bytes sent
   */
  sendDirect(
    socketId: number,
    bufferId: number,
    length: number,
    host: string,
    port: number
  ): Promise<number>;

  /**
   * Registers a socket to receive direct buffer messages
   * @param socketId ID of the socket to register
   * @returns True if registration was successful
   */
  registerDirectMessages(socketId: number): Promise<boolean>;

  /**
   * Unregisters a socket from receiving direct buffer messages
   * @param socketId ID of the socket to unregister
   * @returns True if unregistration was successful
   */
  unregisterDirectMessages(socketId: number): Promise<boolean>;

  /**
   * Adds an event listener for direct message events
   * @param eventName Name of the event to listen for
   * @param listener Callback function to invoke when the event occurs
   */
  addListener(eventName: string, listener: (event: any) => void): void;

  /**
   * Removes an event listener
   * @param eventName Name of the event to stop listening for
   * @param listener Callback function to remove
   */
  removeListener(eventName: string, listener: (event: any) => void): void;
}

/**
 * UDPDirectModule native module
 */
export const UDPDirectModule: UDPDirectModuleInterface; 
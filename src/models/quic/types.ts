/**
 * UDP Socket Types
 * 
 * This file defines the types used by the UDP socket implementation.
 */

// Import the Buffer type from one.core
import type { Buffer as OneBuffer } from '@refinio/one.core/lib/system/expo/buffer-types.js';
import { Buffer } from 'buffer';

/**
 * UDP Socket options
 */
export interface UDPSocketOptions {
  type?: 'udp4' | 'udp6';
  reuseAddr?: boolean;
  broadcast?: boolean;
  debug?: boolean;
  debugLabel?: string;
}

/**
 * Information about the remote endpoint
 */
export interface UDPRemoteInfo {
  address: string;
  family: string;
  port: number;
  size: number;
}

/**
 * UDP Socket event types
 */
export type UDPSocketEventType = 'message' | 'listening' | 'close' | 'error';

/**
 * UDP Socket interface
 * 
 * This interface provides a Promise-based API for UDP socket operations.
 */
export interface UDPSocket {
  /**
   * Internal socket ID
   */
  id?: number;
  
  /**
   * Socket options
   */
  options?: UDPSocketOptions;
  
  /**
   * Event handlers
   * Each event type can have either a single handler function or an array of handler functions
   */
  _events: Record<string, ((...args: any[]) => void) | Array<((...args: any[]) => void)>>;
  
  /**
   * Bind the socket to a port and address
   * @param port The port to bind to (defaults to 0 for a random port)
   * @param address The address to bind to (defaults to 0.0.0.0 for all interfaces)
   * @returns A Promise that resolves when the socket is bound
   */
  bind(port?: number, address?: string): Promise<void>;
  
  /**
   * Send data to a specific destination
   * @param msg The message to send (Buffer, string, or Uint8Array)
   * @param port The destination port
   * @param address The destination address
   * @returns A Promise that resolves when the data has been sent
   */
  send(msg: Buffer | string | Uint8Array, port: number, address: string): Promise<void>;
  
  /**
   * Close the socket
   * @returns A Promise that resolves when the socket is closed
   */
  close(): Promise<void>;
  
  /**
   * Add membership to a multicast group
   * @param multicastAddress The multicast group address
   * @param interfaceAddress The network interface address (optional)
   * @returns A Promise that resolves when the membership is added
   */
  addMembership(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  
  /**
   * Drop membership from a multicast group
   * @param multicastAddress The multicast group address
   * @param interfaceAddress The network interface address (optional)
   * @returns A Promise that resolves when the membership is dropped
   */
  dropMembership(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  
  /**
   * Set broadcast mode
   * @param flag Whether to enable broadcast mode
   * @returns A Promise that resolves when the broadcast mode is set
   */
  setBroadcast(flag: boolean): Promise<void>;
  
  /**
   * Register an event listener
   */
  on(event: 'message', listener: (msg: Buffer, rinfo: UDPRemoteInfo) => void): this;
  on(event: 'listening' | 'close', listener: () => void): this;
  on(event: 'error', listener: (err: Error) => void): this;
  
  /**
   * Add an event listener (alias for on)
   */
  addListener(event: 'message', listener: (msg: Buffer, rinfo: UDPRemoteInfo) => void): this;
  addListener(event: 'listening' | 'close', listener: () => void): this;
  addListener(event: 'error', listener: (err: Error) => void): this;
  
  /**
   * Remove an event listener
   */
  removeListener(event: UDPSocketEventType | string, listener: (...args: any[]) => void): this;
  
  /**
   * Register a one-time event listener
   */
  once(event: 'message', listener: (msg: Buffer, rinfo: UDPRemoteInfo) => void): this;
  once(event: 'listening' | 'close', listener: () => void): this;
  once(event: 'error', listener: (err: Error) => void): this;
  
  /**
   * Get the address information for the bound socket
   * @returns The address information or null if not bound
   */
  address(): { address: string; port: number; family: string } | null;
  
  /**
   * Set the Time-To-Live (TTL)
   * @param ttl The TTL value
   * @returns A Promise that resolves when the TTL is set
   */
  setTTL(ttl: number): Promise<void>;
  
  /**
   * Set the multicast Time-To-Live (TTL)
   * @param ttl The multicast TTL value
   * @returns A Promise that resolves when the multicast TTL is set
   */
  setMulticastTTL(ttl: number): Promise<void>;
  
  /**
   * Set multicast loopback
   * @param flag Whether to enable multicast loopback
   * @returns A Promise that resolves when the multicast loopback is set
   */
  setMulticastLoopback(flag: boolean): Promise<void>;

  /**
   * Emit an event
   * @param event The event name
   * @param args The event arguments
   */
  emit(event: UDPSocketEventType | string, ...args: any[]): boolean;
} 
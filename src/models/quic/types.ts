/**
 * UDP Socket Types
 * 
 * This file defines the types used by the UDP socket implementation.
 */

// Import the Buffer type from one.core
import type { Buffer as OneBuffer } from '@refinio/one.core/lib/system/expo/buffer-types.js';

/**
 * UDP Socket options
 */
export interface UDPSocketOptions {
  type?: 'udp4' | 'udp6';
  debug?: boolean;
  debugLabel?: string;
}

/**
 * Information about the remote endpoint
 */
export interface RemoteInfo {
  address: string;
  port: number;
  family: string;
  size: number;
}

/**
 * UDP Socket interface
 * 
 * This interface matches the one.core UDPModule socket interface.
 */
export interface UDPSocket {
  /**
   * Bind the socket to a port and address
   */
  bind(port: number, address?: string): Promise<void>;
  
  /**
   * Send data to a specific destination
   */
  send(data: string | OneBuffer, port: number, address: string): Promise<void>;
  
  /**
   * Close the socket
   */
  close(): Promise<void>;
  
  /**
   * Add membership to a multicast group
   */
  addMembership(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  
  /**
   * Drop membership from a multicast group
   */
  dropMembership(multicastAddress: string, interfaceAddress?: string): Promise<void>;
  
  /**
   * Set broadcast mode
   */
  setBroadcast(flag: boolean): Promise<void>;
  
  /**
   * Register an event listener
   */
  on(event: 'message' | 'listening' | 'close' | 'error', listener: Function): this;
  
  /**
   * Add an event listener (alias for on)
   */
  addListener(event: 'message' | 'listening' | 'close' | 'error', listener: Function): this;
  
  /**
   * Remove an event listener
   */
  removeListener(event: 'message' | 'listening' | 'close' | 'error', listener: Function): this;
  
  /**
   * Register a one-time event listener
   */
  once(event: 'message' | 'listening' | 'close' | 'error', listener: Function): this;
  
  /**
   * Get the address information for the bound socket
   */
  address(): { address: string; port: number; family: string } | null;
  
  /**
   * Set the Time-To-Live (TTL)
   */
  setTTL(ttl: number): Promise<void>;
  
  /**
   * Set the multicast Time-To-Live (TTL)
   */
  setMulticastTTL(ttl: number): Promise<void>;
  
  /**
   * Set multicast loopback
   */
  setMulticastLoopback(flag: boolean): Promise<void>;
} 
/**
 * StubChannelManager.ts
 * 
 * A stub implementation of ChannelManager that resolves immediately for operations
 * that might otherwise hang, particularly createChannel.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';

// In-memory store for our channels and objects
interface MemoryChannel {
  id: string;
  name: string;
  objects: Array<{
    type: string;
    obj: any;
    channelEntryHash: string;
  }>;
}

/**
 * StubChannelManager - a non-hanging replacement for ChannelManager
 * This implementation uses in-memory storage instead of whatever persistence
 * mechanism the real ChannelManager uses that causes it to hang
 */
export default class StubChannelManager {
  public readonly onUpdated = new OEvent<() => void>();
  private _channels: MemoryChannel[] = [];
  private _nextChannelId = 1;
  private _initialized = false;
  
  constructor(private leuteModel: LeuteModel) {
    console.log('[StubChannelManager] Created with leuteModel');
  }
  
  /**
   * Initialize the channel manager
   */
  async init(): Promise<void> {
    console.log('[StubChannelManager] Initializing');
    this._initialized = true;
    console.log('[StubChannelManager] Initialized successfully');
    return Promise.resolve();
  }
  
  /**
   * Shut down the channel manager
   */
  async shutdown(): Promise<void> {
    console.log('[StubChannelManager] Shutting down');
    this._initialized = false;
    return Promise.resolve();
  }
  
  /**
   * Create a new channel
   * This is a key method that was hanging in the original implementation
   */
  async createChannel(name: string): Promise<string> {
    console.log(`[StubChannelManager] Creating channel: ${name}`);
    
    // Check if a channel with this name already exists
    const existingChannel = this._channels.find(c => c.name === name);
    if (existingChannel) {
      console.log(`[StubChannelManager] Channel ${name} already exists with ID: ${existingChannel.id}`);
      return Promise.resolve(existingChannel.id);
    }
    
    // Create a new channel with a unique ID
    const id = `channel-${name}-${this._nextChannelId++}`;
    this._channels.push({
      id,
      name,
      objects: []
    });
    
    console.log(`[StubChannelManager] Created channel ${name} with ID: ${id}`);
    
    // Emit the onUpdated event
    setTimeout(() => {
      console.log(`[StubChannelManager] Emitting onUpdated event for new channel: ${name}`);
      this.onUpdated.emit();
    }, 10);
    
    return Promise.resolve(id);
  }
  
  /**
   * Get channels matching the given options
   */
  async channels(options?: Record<string, any>): Promise<any[]> {
    console.log(`[StubChannelManager] Getting channels with options:`, options);
    
    if (!options) {
      return Promise.resolve(this._channels.map(c => ({ id: c.id, name: c.name })));
    }
    
    // Filter channels based on options
    let result = [...this._channels];
    
    // Filter by type if provided
    if (options.type) {
      result = result.filter(c => c.name === options.type);
    }
    
    // Filter by channelId if provided
    if (options.channelId) {
      result = result.filter(c => c.id === options.channelId || c.name === options.channelId);
    }
    
    console.log(`[StubChannelManager] Found ${result.length} channels matching options`);
    return Promise.resolve(result.map(c => ({ id: c.id, name: c.name })));
  }
  
  /**
   * Create an async iterator for objects in a channel
   */
  async objectIterator(options: Record<string, any>): Promise<AsyncIterator<any>> {
    console.log(`[StubChannelManager] Creating object iterator with options:`, options);
    
    // Find the channel
    const channelObj = options.channel;
    if (!channelObj) {
      console.warn('[StubChannelManager] No channel provided for objectIterator');
      // Return an empty iterator
      const iterator = {
        next: async () => ({ done: true, value: undefined }),
        // Add Symbol.asyncIterator method to satisfy TypeScript
        [Symbol.asyncIterator]() { return this; }
      };
      return iterator;
    }
    
    const channelId = typeof channelObj === 'string' ? channelObj : channelObj.id;
    const channel = this._channels.find(c => c.id === channelId);
    
    if (!channel) {
      console.warn(`[StubChannelManager] Channel not found: ${channelId}`);
      const iterator = {
        next: async () => ({ done: true, value: undefined }),
        // Add Symbol.asyncIterator method to satisfy TypeScript
        [Symbol.asyncIterator]() { return this; }
      };
      return iterator;
    }
    
    // Filter objects by type if provided
    let objects = [...channel.objects];
    if (options.type) {
      objects = objects.filter(o => o.obj.$type$ === options.type);
    }
    
    console.log(`[StubChannelManager] Found ${objects.length} objects matching criteria`);
    
    // Create and return an iterator
    let index = 0;
    const iterator = {
      next: async () => {
        if (index >= objects.length) {
          return { done: true, value: undefined };
        }
        const object = objects[index++];
        return {
          done: false,
          value: {
            channelEntryHash: object.channelEntryHash,
            obj: object.obj
          }
        };
      },
      // Add Symbol.asyncIterator method to satisfy TypeScript
      [Symbol.asyncIterator]() { return this; }
    };
    return iterator;
  }
  
  /**
   * Get objects of a specific type
   */
  async getObjectsWithType<T = any>(type: string, options?: Record<string, any>): Promise<T[]> {
    console.log(`[StubChannelManager] Getting objects with type: ${type} and options:`, options);
    
    const results: T[] = [];
    for (const channel of this._channels) {
      const matchingObjects = channel.objects
        .filter(o => o.obj.$type$ === type)
        .map(o => o.obj);
      
      results.push(...matchingObjects as T[]);
    }
    
    console.log(`[StubChannelManager] Found ${results.length} objects of type ${type}`);
    return Promise.resolve(results);
  }
  
  /**
   * Store an object in a channel
   */
  async storeObject<T>(obj: T, channelId: string): Promise<void> {
    console.log(`[StubChannelManager] Storing object in channel: ${channelId}`);
    
    const channel = this._channels.find(c => c.id === channelId);
    if (!channel) {
      console.warn(`[StubChannelManager] Channel not found: ${channelId}`);
      return Promise.reject(new Error(`Channel not found: ${channelId}`));
    }
    
    // Generate a unique hash for this object
    const channelEntryHash = `entry-${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
    
    // Store the object
    channel.objects.push({
      type: (obj as any).$type$ || 'unknown',
      obj,
      channelEntryHash
    });
    
    console.log(`[StubChannelManager] Object stored successfully in channel ${channelId}`);
    
    // Emit the onUpdated event
    setTimeout(() => {
      console.log(`[StubChannelManager] Emitting onUpdated event for stored object`);
      this.onUpdated.emit();
    }, 10);
    
    return Promise.resolve();
  }
  
  /**
   * Get a channel by ID
   */
  async getChannel(channelId: string): Promise<any> {
    console.log(`[StubChannelManager] Getting channel with ID: ${channelId}`);
    
    const channel = this._channels.find(c => c.id === channelId);
    if (!channel) {
      console.warn(`[StubChannelManager] Channel not found: ${channelId}`);
      return Promise.reject(new Error(`Channel not found: ${channelId}`));
    }
    
    return Promise.resolve({ id: channel.id, name: channel.name });
  }
  
  /**
   * Post an object to a channel by name
   * (This is a convenience method that's not in the original ChannelManager interface
   * but is used by some of our application code)
   */
  async postToChannel(channelName: string, obj: any): Promise<void> {
    console.log(`[StubChannelManager] Posting to channel: ${channelName}`);
    
    // Find or create the channel
    let channelId: string;
    const existingChannel = this._channels.find(c => c.name === channelName);
    
    if (existingChannel) {
      channelId = existingChannel.id;
    } else {
      channelId = await this.createChannel(channelName);
    }
    
    // Store the object
    await this.storeObject(obj, channelId);
    
    return Promise.resolve();
  }
} 
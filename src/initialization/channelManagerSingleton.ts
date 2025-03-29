/**
 * ChannelManager Singleton Implementation
 * 
 * This file provides a singleton instance of ChannelManager to ensure that
 * only one instance is used throughout the application, preventing cache-storage
 * synchronization issues and inconsistencies.
 */

import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { v4 as uuidv4 } from 'uuid';

// Singleton ChannelManager instance
let channelManagerInstance: ChannelManager | null = null;

// Track a unique instance ID for debugging
let instanceId: string | null = null;

/**
 * Create the ChannelManager instance
 * 
 * This should only be called once during application initialization.
 * Requires a fully initialized LeuteModel with myMainIdentity set.
 * 
 * @param leuteModel The LeuteModel instance (must be fully initialized with myMainIdentity)
 * @returns The ChannelManager instance
 */
export function createChannelManager(leuteModel: LeuteModel): ChannelManager {
  if (channelManagerInstance) {
    console.log(`[ChannelManagerSingleton] Using existing ChannelManager instance ${instanceId}`);
    return channelManagerInstance;
  }

  // Verify LeuteModel has myMainIdentity to prevent the "Cannot read property 'myMainIdentity' of null" error
  if (!leuteModel || !leuteModel.myMainIdentity) {
    throw new Error('[ChannelManagerSingleton] LeuteModel must be fully initialized with myMainIdentity before creating ChannelManager');
  }

  // Generate a unique ID for tracking this instance
  instanceId = uuidv4().substring(0, 8);
  console.log(`[ChannelManagerSingleton] Creating new ChannelManager instance with ID: ${instanceId}`);
  
  // Create the instance with the verified LeuteModel
  channelManagerInstance = new ChannelManager(leuteModel);
  
  // Enable debug logging with instance ID if methods are available
  if ('enableDebug' in channelManagerInstance) {
    (channelManagerInstance as any).enableDebug(true);
  }
  if ('setDebugPrefix' in channelManagerInstance) {
    (channelManagerInstance as any).setDebugPrefix(`[ChannelManager ${instanceId}]`);
  }
  
  return channelManagerInstance;
}

/**
 * Get the singleton ChannelManager instance if it exists
 * 
 * This will return the existing instance or null if none has been created yet.
 * IMPORTANT: This will NOT create a new instance if one doesn't exist.
 * Use createChannelManager with a fully initialized LeuteModel to create the instance.
 * 
 * @returns The ChannelManager instance or null if not created yet
 */
export function getChannelManager(): ChannelManager | null {
  return channelManagerInstance;
}

/**
 * Get the ChannelManager instance ID
 * This is useful for debugging and tracing which instance is being used
 * 
 * @returns The instance ID or null if not initialized
 */
export function getChannelManagerInstanceId(): string | null {
  return instanceId;
}

/**
 * Check if the ChannelManager singleton has been created
 * 
 * @returns true if the singleton exists, false otherwise
 */
export function hasChannelManager(): boolean {
  return channelManagerInstance !== null;
}

/**
 * Clear the singleton instance for testing purposes
 * This should only be used in testing scenarios
 */
export function clearChannelManagerInstance(): void {
  channelManagerInstance = null;
  instanceId = null;
} 
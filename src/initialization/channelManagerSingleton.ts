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

// Track initialization state to prevent multiple init() calls
let isInitialized: boolean = false;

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
 * Initialize the ChannelManager singleton if not already initialized
 * 
 * This method ensures that init() is only called once per instance lifecycle.
 * It's safe to call this multiple times - subsequent calls will be ignored.
 * 
 * @returns Promise<void> that resolves when initialization is complete
 */
export async function initializeChannelManager(): Promise<void> {
  if (!channelManagerInstance) {
    throw new Error('[ChannelManagerSingleton] ChannelManager instance must be created before initialization. Call createChannelManager() first.');
  }
  
  if (isInitialized) {
    console.log(`[ChannelManagerSingleton] ChannelManager ${instanceId} already initialized, skipping init()`);
    return;
  }
  
  console.log(`[ChannelManagerSingleton] Initializing ChannelManager ${instanceId}...`);
  await channelManagerInstance.init();
  isInitialized = true;
  console.log(`[ChannelManagerSingleton] ChannelManager ${instanceId} initialized successfully`);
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
 * Check if the ChannelManager singleton has been initialized
 * 
 * @returns true if the singleton is initialized, false otherwise
 */
export function isChannelManagerInitialized(): boolean {
  return isInitialized;
}

/**
 * Clear the singleton instance for testing purposes or logout scenarios
 * This should only be used in testing scenarios or during logout cleanup
 */
export function clearChannelManagerInstance(): void {
  if (channelManagerInstance) {
    console.log(`[ChannelManagerSingleton] Clearing ChannelManager instance ${instanceId}`);
    // Shutdown the instance if possible
    if (typeof channelManagerInstance.shutdown === 'function') {
      channelManagerInstance.shutdown().catch((error: any) => {
        console.warn(`[ChannelManagerSingleton] Error during ChannelManager shutdown:`, error);
      });
    }
  }
  
  channelManagerInstance = null;
  instanceId = null;
  isInitialized = false;
  console.log(`[ChannelManagerSingleton] ChannelManager instance cleared`);
} 
/**
 * Channel Diagnostics
 * 
 * Non-invasive diagnostic tools for monitoring channel operations.
 * Focused on diagnosing channel storage/retrieval issues, particularly for LLM objects.
 * 
 * IMPORTANT: These diagnostics respect channel implementation as a time-sorted Merkle tree
 * and avoid altering behavior that could affect CRDT-like operations.
 */

import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';
import { createMessageBus } from '@refinio/one.core/lib/message-bus';
import * as MessageBus from '@refinio/one.core/lib/message-bus';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { LLMManager } from '../models/ai/LLMManager';
import type { ChannelInfo } from '@refinio/one.models/lib/recipes/ChannelRecipes.js';
import type { LLM } from '../@OneObjectInterfaces';

// Create a dedicated message bus for channel diagnostics
const diagnosticBus = createMessageBus('channelDiagnostics');

/**
 * Enable debug output for channel diagnostics
 */
export function enableDebugOutput() {
  // Use type assertion to avoid TS errors for methods that may exist at runtime
  const messageBusAny = MessageBus as any;
  if (typeof messageBusAny.createTrace === 'function') {
    messageBusAny.createTrace(['channel', 'storage', 'object'], { verbose: true });
  }
  
  // Enable debug for object events if supported
  const objectEventsAny = objectEvents as any;
  if (objectEventsAny && typeof objectEventsAny.enableDebug === 'function') {
    objectEventsAny.enableDebug();
  }
}

/**
 * Track channel operations for a specific channel
 * This does NOT modify behavior, only observes
 */
export function monitorChannel(channelManager: any, channelId: string) {
  console.log(`[CHANNEL_DIAGNOSTICS] Starting monitoring for channel: ${channelId}`);
  
  // Create timestamp for this monitoring session
  const sessionStartTime = new Date().toISOString();
  
  // Create a log for this session
  const log = (msg: string, data?: any) => {
    const timestamp = new Date().toISOString();
    const logData = data ? JSON.stringify(data, null, 2) : '';
    console.log(`[CHANNEL_DIAGNOSTICS ${timestamp}] ${msg} ${logData}`);
    
    // Also send to message bus
    diagnosticBus.send('log', { timestamp, msg, data });
  };
  
  // Add hash tracking to channel operations
  const trackChannelOperation = async (operation: string, details: any = {}) => {
    try {
      // Get channel hash details
      const channelInfoIdHash = await getChannelInfoIdHash(channelManager, channelId);
      const cachedHeadPointer = await getCachedHeadPointer(channelManager, channelId);
      const storedHeadPointer = await getStoredHeadPointer(channelManager, channelId);
      
      log(`${operation} - Channel: ${channelId}`, {
        ...details,
        hashes: {
          channelInfoIdHash,
          cachedHeadPointer,
          storedHeadPointer,
          mismatch: cachedHeadPointer !== storedHeadPointer
        }
      });
    } catch (err) {
      log(`Error tracking ${operation}`, { error: String(err) });
    }
  };
  
  // Helper to get channel info hash
  const getChannelInfoIdHash = async (manager: any, cId: string): Promise<string | null> => {
    try {
      if (!manager.channelInfoCache) return null;
      
      for (const [hash, info] of manager.channelInfoCache.entries()) {
        if (info && info.id === cId) {
          return hash;
        }
      }
      return null;
    } catch (err) {
      return null;
    }
  };
  
  // Helper to get cached head pointer
  const getCachedHeadPointer = async (manager: any, cId: string): Promise<string | null> => {
    try {
      if (!manager.channelInfoCache) return null;
      
      for (const [hash, info] of manager.channelInfoCache.entries()) {
        if (info && info.id === cId) {
          return info.head;
        }
      }
      return null;
    } catch (err) {
      return null;
    }
  };
  
  // Helper to get stored head pointer
  const getStoredHeadPointer = async (manager: any, cId: string): Promise<string | null> => {
    try {
      if (typeof manager._getHeadPointerForChannel === 'function') {
        return await manager._getHeadPointerForChannel(cId);
      } else if (typeof manager.getHeadPointerForChannel === 'function') {
        return await manager.getHeadPointerForChannel(cId);
      }
      return null;
    } catch (err) {
      return null;
    }
  };
  
  // Track the initial state with full hash details
  trackChannelOperation('Initial state');
  
  captureChannelState(channelManager, channelId)
    .then(state => {
      log(`Initial state for channel ${channelId}:`, {
        exists: state.exists,
        objectCount: state.objectCount,
        inCache: state.inCache,
        llmObjectsFound: state.llmObjectsFound,
        hashes: state.hashes
      });
    })
    .catch(error => {
      log(`Error capturing initial state for channel ${channelId}:`, { error: String(error) });
    });
  
  // Set up listeners without modifying behavior
  try {
    if (channelManager.onUpdated) {
      const disconnect = channelManager.onUpdated.listen(
        (channelInfoIdHash: string, cId: string, channelOwner: any, time: Date) => {
          if (cId === channelId) {
            log(`Update event for channel ${channelId}`, {
              channelInfoIdHash,
              time: time?.toISOString(),
              channelOwner
            });
            
            // Track detailed hash information after update
            trackChannelOperation('Channel updated');
            
            // Capture state after update
            setTimeout(() => {
              captureChannelState(channelManager, channelId)
                .then(state => {
                  log(`Post-update state for channel ${channelId}:`, {
                    objectCount: state.objectCount,
                    llmObjectsFound: state.llmObjectsFound,
                    hashes: state.hashes
                  });
                })
                .catch(err => {
                  log(`Error capturing post-update state:`, { error: String(err) });
                });
            }, 100);
          }
        }
      );
      
      log(`Registered update listener for channel ${channelId}`);
      return disconnect;
    } else {
      log(`No onUpdated event available on channelManager`);
    }
  } catch (error) {
    log(`Error setting up channel monitoring:`, { error: String(error) });
  }
  
  return () => {
    log(`Monitoring ended for channel ${channelId}`);
  };
}

/**
 * Capture the current state of a channel
 * This is a read-only operation and doesn't modify state
 */
export async function captureChannelState(channelManager: any, channelId: string) {
  console.log(`[CHANNEL_DIAGNOSTICS] Capturing state for channel: ${channelId}`);
  
  const result = {
    channelId,
    timestamp: new Date().toISOString(),
    exists: false,
    inCache: false,
    objectCount: 0,
    llmObjectsFound: 0,
    errors: [] as string[],
    objects: [] as any[],
    cache: null as any,
    hashes: {
      channelInfoIdHash: null as string | null,
      headPointer: null as string | null,
      storedHeadPointer: null as string | null,
      objectHashes: [] as string[]
    }
  };
  
  try {
    // Check if channel exists in cache
    if (channelManager.channelInfoCache) {
      // Check if we can find an entry for this channel
      let channelInfoIdHash = null;
      
      // This is just for diagnostic purposes - we'll iterate the cache manually
      for (const [hash, info] of channelManager.channelInfoCache.entries()) {
        if (info && info.id === channelId) {
          result.inCache = true;
          channelInfoIdHash = hash;
          result.cache = {
            hash,
            id: info.id,
            owner: info.owner,
            head: info.head
          };
          
          // Store hash information
          result.hashes.channelInfoIdHash = hash;
          result.hashes.headPointer = info.head;
          
          // Log hash information
          console.log(`[CHANNEL_DIAGNOSTICS] Channel ${channelId} hash details:`, {
            channelInfoIdHash: hash,
            headPointer: info.head
          });
          
          break;
        }
      }
      
      if (result.inCache) {
        console.log(`[CHANNEL_DIAGNOSTICS] Channel ${channelId} found in cache with hash ${channelInfoIdHash}`);
      } else {
        console.log(`[CHANNEL_DIAGNOSTICS] Channel ${channelId} NOT found in channel cache`);
      }
    }
    
    // Try to get the stored head pointer directly (to diagnose cache/storage mismatches)
    try {
      // Direct head pointer check if possible
      if (typeof channelManager._getHeadPointerForChannel === 'function') {
        const storedHead = await channelManager._getHeadPointerForChannel(channelId);
        result.hashes.storedHeadPointer = storedHead;
        console.log(`[CHANNEL_DIAGNOSTICS] Channel ${channelId} stored head pointer:`, storedHead);
      } else if (typeof channelManager.getHeadPointerForChannel === 'function') {
        const storedHead = await channelManager.getHeadPointerForChannel(channelId);
        result.hashes.storedHeadPointer = storedHead;
        console.log(`[CHANNEL_DIAGNOSTICS] Channel ${channelId} stored head pointer:`, storedHead);
      } else {
        console.log(`[CHANNEL_DIAGNOSTICS] No method available to directly check stored head pointer`);
      }
    } catch (err) {
      console.log(`[CHANNEL_DIAGNOSTICS] Error checking stored head pointer:`, err);
    }
    
    // Try to get objects regardless of cache state
    try {
      // Use both methods to ensure we're checking all ways data could be stored
      const objects = await channelManager.getObjects({ channelId });
      result.exists = true;
      result.objectCount = objects.length;
      
      // Log all object hashes
      const objectHashes = objects.map((obj: any) => {
        // Object must exist
        if (!obj) {
          throw new Error('Object is undefined or null');
        }
        
        // Check for actual hash identifiers - no fallbacks
        if (obj.data && obj.data.$type$ === 'LLM') {
          // If this is an LLM, try to get the hash from the LLMManager
          const llmManager = getLLMManager();
          
          // Get the hash from the objectHashes map if possible
          let hash = null;
          if (llmManager && obj.data.name) {
            // Access the private objectHashes map - for diagnostics only
            const objectHashes = (llmManager as any).objectHashes;
            if (objectHashes && objectHashes instanceof Map) {
              const storedHashes = objectHashes.get(obj.data.name);
              if (storedHashes && storedHashes.idHash) {
                hash = storedHashes.idHash;
              }
            }
          }
          
          // If we couldn't get from manager, look for standard paths
          if (!hash) {
            hash = obj.idHash || obj.hash || obj.data.hash || obj.data.idHash;
          }
          
          // If we still don't have a hash, generate a fallback for diagnostics
          // This is only for diagnostics and shouldn't be used for real operations
          if (!hash || !/^[0-9a-f]{64}$/.test(hash)) {
            console.warn(`[CHANNEL_DIAGNOSTICS] Missing proper hash for LLM "${obj.data.name || 'unknown'}", using fallback for diagnostics`);
            // Use a deterministic hash based on the name (for diagnostics only)
            hash = `diagnostic_fallback_${obj.data.name}_${Date.now()}`.padEnd(64, '0');
          }
          
          return hash;
        }
        
        // All other objects must also have proper SHA-256 hashes
        const hash = obj.idHash || obj.hash || obj.$hash$ || 
                    (obj.data && (obj.data.hash || obj.data.idHash));
        
        if (!hash || !/^[0-9a-f]{64}$/.test(hash)) {
          throw new Error(`Object missing required hash identifier: ${JSON.stringify(obj.$type$ || 'unknown')}`);
        }
        
        return hash;
      });
      result.hashes.objectHashes = objectHashes;
      console.log(`[CHANNEL_DIAGNOSTICS] Channel ${channelId} object hashes:`, objectHashes);
      
      // Count LLM objects
      for (const obj of objects) {
        if (obj.data && obj.data.$type$ === 'LLM') {
          result.llmObjectsFound++;
          
          // Get hash using the same fallback logic
          let hash = null;
          // Try to get from LLMManager first
          const llmManager = getLLMManager();
          if (llmManager && obj.data.name) {
            const objectHashes = (llmManager as any).objectHashes;
            if (objectHashes && objectHashes instanceof Map) {
              const storedHashes = objectHashes.get(obj.data.name);
              if (storedHashes && storedHashes.idHash) {
                hash = storedHashes.idHash;
              }
            }
          }
          
          // Try standard paths next
          if (!hash) {
            hash = obj.idHash || obj.hash || obj.data.hash || obj.data.idHash;
          }
          
          // Use fallback for diagnostics if needed
          if (!hash) {
            hash = `diagnostic_fallback_${obj.data.name}_${Date.now()}`.padEnd(64, '0');
          }
          
          result.objects.push({
            name: obj.data.name,
            $type$: obj.data.$type$,
            modelType: obj.data.modelType,
            timestamp: obj.timestamp || obj.creationTime,
            hash: hash
          });
        }
      }
      
      console.log(`[CHANNEL_DIAGNOSTICS] Found ${result.objectCount} objects in channel ${channelId}, including ${result.llmObjectsFound} LLM objects`);
    } catch (error) {
      result.errors.push(`Error getting objects: ${String(error)}`);
      console.error(`[CHANNEL_DIAGNOSTICS] Error getting objects from channel ${channelId}:`, error);
    }
    
    // Log complete hash summary
    console.log(`[CHANNEL_DIAGNOSTICS] Channel ${channelId} hash summary:`, {
      channelInfoIdHash: result.hashes.channelInfoIdHash,
      cachedHeadPointer: result.hashes.headPointer,
      storedHeadPointer: result.hashes.storedHeadPointer,
      objectCount: result.objectCount,
      objectHashes: result.hashes.objectHashes.length > 0 ? result.hashes.objectHashes : 'none'
    });
  } catch (error) {
    result.errors.push(`Error capturing state: ${String(error)}`);
    console.error(`[CHANNEL_DIAGNOSTICS] Error capturing channel state:`, error);
  }
  
  return result;
}

/**
 * Monitor LLMManager's interactions with its channel
 * This captures the critical operations without modifying behavior
 */
export function monitorLLMManager(llmManager: LLMManager) {
  console.log(`[CHANNEL_DIAGNOSTICS] Starting LLMManager monitoring`);
  
  // Use reflection to get private fields (for diagnostic purposes only)
  const channelId = (llmManager as any)._llmChannelId || 'llm';
  const channelManager = (llmManager as any).channelManager;
  
  if (!channelManager) {
    console.error(`[CHANNEL_DIAGNOSTICS] LLMManager has no channelManager`);
    return () => {}; // No-op disconnect
  }
  
  // Start monitoring the LLM channel
  const disconnectChannelMonitor = monitorChannel(channelManager, channelId);
  
  // Monitor operations related to LLM objects
  const operationLog: Array<{operation: string, timestamp: string, data: any}> = [];
  
  // Set up event listeners
  const disconnectImported: any = llmManager.onModelImported.listen((model: LLM) => {
    const entry = {
      operation: 'import',
      timestamp: new Date().toISOString(),
      data: {
        name: model.name,
        type: model.$type$,
        modelType: model.modelType
      }
    };
    operationLog.push(entry);
    console.log(`[CHANNEL_DIAGNOSTICS] LLM model imported:`, entry);
    
    // Check if it exists in storage after import
    setTimeout(async () => {
      try {
        const state = await captureChannelState(channelManager, channelId);
        const found = state.objects.some(obj => obj.name === model.name);
        console.log(`[CHANNEL_DIAGNOSTICS] Post-import check: Model ${model.name} ${found ? 'FOUND' : 'NOT FOUND'} in channel`);
      } catch (err) {
        console.error(`[CHANNEL_DIAGNOSTICS] Error in post-import check:`, err);
      }
    }, 500);
  });
  
  const disconnectStateChanged: any = llmManager.onModelStateChanged.listen((model: LLM) => {
    const entry = {
      operation: 'stateChange',
      timestamp: new Date().toISOString(),
      data: {
        name: model.name,
        active: model.active,
        deleted: model.deleted,
        modelLoaded: model.modelLoaded
      }
    };
    operationLog.push(entry);
    console.log(`[CHANNEL_DIAGNOSTICS] LLM model state changed:`, entry);
  });
  
  // Return cleanup function that safely calls all disconnects
  return () => {
    // Cleanup - Make sure disconnects exist before calling
    if (typeof disconnectChannelMonitor === 'function') {
      disconnectChannelMonitor();
    }
    
    if (typeof disconnectImported === 'function') {
      disconnectImported();
    }
    
    if (typeof disconnectStateChanged === 'function') {
      disconnectStateChanged();
    }
    
    console.log(`[CHANNEL_DIAGNOSTICS] LLMManager monitoring stopped. Operations logged: ${operationLog.length}`);
  };
}

/**
 * Create a test LLM object and attempt to store/retrieve it
 * This is a simple validation test
 */
export async function validateChannelStorage(llmManager: LLMManager): Promise<boolean> {
  console.log(`[CHANNEL_DIAGNOSTICS] Running channel storage validation test`);
  
  try {
    // Create a test LLM object with unique name
    const testId = `test-llm-${Date.now()}`;
    const testLLM: LLM = {
      $type$: 'LLM',
      name: testId,
      filename: `${testId}.bin`,
      modelType: 'local',
      active: false,
      deleted: false,
      capabilities: ['test'],
      parameters: {},
      creator: 'diagnostics-tool'
    };
    
    // Calculate proper hash for the LLM object
    let objectHash = '';
    let objectIdHash = '';
    
    try {
      // Get reference to hash calculation from one.core
      const { calculateHashOfObj, calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
      
      // Calculate hashes but don't assign to object for validation test
      objectHash = await calculateHashOfObj(testLLM);
      objectIdHash = await calculateIdHashOfObj(testLLM);
      
      console.log(`[CHANNEL_DIAGNOSTICS] Created test LLM object with proper hashes: ${testId}`);
      console.log(`[CHANNEL_DIAGNOSTICS] Hash: ${objectHash}`);
      console.log(`[CHANNEL_DIAGNOSTICS] ID Hash: ${objectIdHash}`);
      
      // Store the hashes separately in the manager's hash map if possible
      if (llmManager) {
        console.log(`[CHANNEL_DIAGNOSTICS] Storing hashes in LLMManager's objectHashes map`);
        const objectHashes = (llmManager as any).objectHashes;
        if (objectHashes instanceof Map) {
          objectHashes.set(testId, { hash: objectHash, idHash: objectIdHash });
          console.log(`[CHANNEL_DIAGNOSTICS] Hashes stored successfully in map`);
        } else {
          console.warn(`[CHANNEL_DIAGNOSTICS] objectHashes map not available`);
        }
      }
    } catch (error: any) {
      throw new Error(`Failed to calculate proper hash for test LLM: ${error.message}`);
    }
    
    // Store the test object
    try {
      // Use the actual storeModel method
      console.log(`[CHANNEL_DIAGNOSTICS] Calling storeModel for test LLM: ${testId}`);
      await (llmManager as any).storeModel(testLLM);
      console.log(`[CHANNEL_DIAGNOSTICS] Successfully stored test LLM: ${testId}`);
    } catch (error) {
      console.error(`[CHANNEL_DIAGNOSTICS] Error storing test LLM:`, error);
      return false;
    }
    
    // Wait a moment to ensure storage completes
    await new Promise(resolve => setTimeout(resolve, 500));
    
    // Try to retrieve the models list
    try {
      const models = await llmManager.listModels();
      const found = models.some(m => m.name === testId);
      
      console.log(`[CHANNEL_DIAGNOSTICS] Test LLM ${testId} ${found ? 'FOUND' : 'NOT FOUND'} in listModels result`);
      console.log(`[CHANNEL_DIAGNOSTICS] Retrieved ${models.length} models total`);
      
      if (!found) {
        console.log(`[CHANNEL_DIAGNOSTICS] Test FAILED - model not found after storage`);
        
        // Try to capture the channel state for diagnostics
        const channelManager = (llmManager as any).channelManager;
        const channelId = (llmManager as any)._llmChannelId || 'llm';
        
        if (channelManager && channelId) {
          const state = await captureChannelState(channelManager, channelId);
          console.log(`[CHANNEL_DIAGNOSTICS] Channel state:`, state);
        }
        
        return false;
      }
      
      // If storage validation passed, also test loading
      console.log(`[CHANNEL_DIAGNOSTICS] Storage test PASSED - now testing model loading`);
      
      // Test loading the model we just created
      const loadResult = await testLLMLoad(llmManager, testId);
      console.log(`[CHANNEL_DIAGNOSTICS] Load test ${loadResult.success ? 'PASSED' : 'FAILED'}`);
      
      // Return combined result (true only if both tests pass)
      return found && loadResult.success;
    } catch (error) {
      console.error(`[CHANNEL_DIAGNOSTICS] Error retrieving models:`, error);
      return false;
    }
  } catch (error) {
    console.error(`[CHANNEL_DIAGNOSTICS] Validation test failed:`, error);
    return false;
  }
}

/**
 * Test LLM loading functionality and diagnose any issues
 * This function attempts to load an LLM model and tracks the entire process
 * @param llmManager The LLMManager instance
 * @param modelName Optional model name to load, defaults to the first available model
 */
export async function testLLMLoad(llmManager: LLMManager, modelName?: string): Promise<{
  success: boolean;
  stages: Array<{stage: string, status: string, timestamp: string, details?: any}>;
  model?: LLM;
}> {
  console.log(`[CHANNEL_DIAGNOSTICS] Testing LLM model loading functionality`);
  
  // Track each stage of the loading process
  const stages: Array<{stage: string, status: string, timestamp: string, details?: any}> = [];
  
  const addStage = (stage: string, status: string, details?: any) => {
    const timestamp = new Date().toISOString();
    console.log(`[CHANNEL_DIAGNOSTICS] LLM Load ${stage}: ${status}`);
    stages.push({ stage, status, timestamp, details });
  };
  
  // Get channel manager from LLMManager for diagnostics
  const channelManager = (llmManager as any).channelManager;
  const channelId = (llmManager as any)._llmChannelId || 'llm';
  
  try {
    // 1. List available models
    addStage('initialization', 'started');
    const models = await llmManager.listModels();
    addStage('list_models', 'complete', { count: models.length, models: models.map(m => m.name) });
    
    if (models.length === 0) {
      addStage('model_selection', 'failed', { error: 'No models available' });
      return { success: false, stages, model: undefined };
    }
    
    // 2. Select model to load
    const modelToLoad = modelName 
      ? models.find(m => m.name === modelName) 
      : models[0] || {
          $type$: 'LLM',
          name: `test-load-${Date.now()}`,
          filename: `test-load.bin`,
          modelType: 'local',
          active: false,
          deleted: false,
          capabilities: ['test'],
          parameters: {},
          creator: 'diagnostics-tool'
        };
    
    if (!modelToLoad) {
      addStage('model_selection', 'failed', { 
        error: `Model "${modelName}" not found`,
        availableModels: models.map(m => m.name)
      });
      return { success: false, stages, model: undefined };
    }
    
    addStage('model_selection', 'complete', { 
      selectedModel: modelToLoad.name,
      modelType: modelToLoad.modelType
    });
    
    // 3. Check storage state before loading
    let storageState;
    if (channelManager) {
      try {
        const state = await captureChannelState(channelManager, channelId);
        storageState = {
          channelExists: state.exists,
          objectCount: state.objectCount,
          llmObjectsFound: state.llmObjectsFound,
          modelInChannel: state.objects.some(obj => obj.name === modelToLoad.name)
        };
      } catch (err) {
        storageState = { error: String(err) };
      }
    }
    addStage('check_storage', 'complete', storageState);
    
    // 4. Attempt to load the model
    addStage('model_load', 'started', { modelName: modelToLoad.name });
    
    try {
      // Use type assertions to work around TypeScript restrictions
      const llmManagerAny = llmManager as any;
      
      // Some LLMManager implementations might use loadModel, others might use activateModel
      // We'll try both patterns
      if (typeof llmManagerAny.loadModel === 'function') {
        await llmManagerAny.loadModel(modelToLoad.name);
        addStage('model_load', 'complete', { method: 'loadModel' });
      } else if (typeof llmManagerAny.activateModel === 'function') {
        await llmManagerAny.activateModel(modelToLoad.name);
        addStage('model_load', 'complete', { method: 'activateModel' });
      } else {
        // Look for any method that might load a model
        const potentialLoadMethods = Object.getOwnPropertyNames(Object.getPrototypeOf(llmManager))
          .filter(name => name.toLowerCase().includes('load') || name.toLowerCase().includes('activate'));
        
        addStage('model_load', 'failed', { 
          error: 'No standard load method found',
          potentialMethods: potentialLoadMethods
        });
        return { success: false, stages, model: modelToLoad };
      }
    } catch (error) {
      addStage('model_load', 'failed', { error: String(error) });
      return { success: false, stages, model: modelToLoad };
    }
    
    // 5. Verify model state after loading
    try {
      const updatedModels = await llmManager.listModels();
      const loadedModel = updatedModels.find(m => m.name === modelToLoad.name);
      
      if (!loadedModel) {
        addStage('verify_load', 'failed', { error: 'Model not found after loading' });
        return { success: false, stages, model: modelToLoad };
      }
      
      const modelState = {
        name: loadedModel.name,
        active: loadedModel.active,
        modelLoaded: loadedModel.modelLoaded || false,
        deleted: loadedModel.deleted || false
      };
      
      const loadSuccess = loadedModel.active === true || loadedModel.modelLoaded === true;
      addStage('verify_load', loadSuccess ? 'complete' : 'failed', modelState);
      
      // 6. Check storage state after loading (for comparison)
      if (channelManager) {
        try {
          const state = await captureChannelState(channelManager, channelId);
          const afterLoadState = {
            channelExists: state.exists,
            objectCount: state.objectCount,
            llmObjectsFound: state.llmObjectsFound,
            modelInChannel: state.objects.some(obj => obj.name === modelToLoad.name)
          };
          addStage('check_storage_after_load', 'complete', afterLoadState);
        } catch (err) {
          addStage('check_storage_after_load', 'failed', { error: String(err) });
        }
      }
      
      return {
        success: loadSuccess,
        stages,
        model: loadedModel
      };
    } catch (error) {
      addStage('verify_load', 'failed', { error: String(error) });
      return { success: false, stages, model: modelToLoad };
    }
  } catch (error) {
    addStage('unexpected_error', 'failed', { error: String(error) });
    return { success: false, stages };
  }
}

/**
 * Start comprehensive channel diagnostics
 * This combines all the diagnostic tools
 */
export function startChannelDiagnostics(
  appModel: any,
  options = { validateStorage: true }
) {
  console.log(`[CHANNEL_DIAGNOSTICS] Starting comprehensive channel diagnostics`);
  
  // Enable debug output
  enableDebugOutput();
  
  // Get instances
  const channelManager = appModel.channelManager || appModel._channelManager;
  const llmManager = appModel._llmManager || appModel.getModelManager();
  
  if (!channelManager) {
    console.error(`[CHANNEL_DIAGNOSTICS] No ChannelManager available`);
    return null;
  }
  
  // Track disconnects
  const disconnects: Array<() => void> = [];
  
  // Monitor each critical component
  if (llmManager) {
    console.log(`[CHANNEL_DIAGNOSTICS] Setting up LLMManager monitoring`);
    const disconnect = monitorLLMManager(llmManager);
    if (typeof disconnect === 'function') {
      disconnects.push(disconnect);
    }
    
    // Run validation test if requested
    if (options.validateStorage) {
      setTimeout(async () => {
        try {
          const success = await validateChannelStorage(llmManager);
          console.log(`[CHANNEL_DIAGNOSTICS] Storage validation ${success ? 'PASSED' : 'FAILED'}`);
        } catch (error) {
          console.error(`[CHANNEL_DIAGNOSTICS] Error in validation test:`, error);
        }
      }, 2000);
    }
  } else {
    console.warn(`[CHANNEL_DIAGNOSTICS] No LLMManager available for monitoring`);
  }
  
  // Return cleanup function
  return () => {
    for (const disconnect of disconnects) {
      try {
        if (typeof disconnect === 'function') {
          disconnect();
        }
      } catch (error) {
        console.error(`[CHANNEL_DIAGNOSTICS] Error disconnecting:`, error);
      }
    }
    console.log(`[CHANNEL_DIAGNOSTICS] Diagnostics stopped`);
  };
}

// Export main entry point
export default {
  startChannelDiagnostics,
  monitorChannel,
  captureChannelState,
  monitorLLMManager,
  validateChannelStorage,
  enableDebugOutput,
  testLLMLoad,
  runDiagnosticCommand,
  createAndLoadTestModel
};

/**
 * Run a diagnostic command manually
 * This provides a way to trigger different diagnostic tools from the app
 * 
 * @param appModel The AppModel instance
 * @param command The diagnostic command to run
 * @param options Optional parameters for the command
 * @returns The result of the diagnostic command
 */
export async function runDiagnosticCommand(
  appModel: any, 
  command: 'test-load' | 'validate-storage' | 'capture-state' | 'monitor' | 'list' | 'create-model',
  options: {
    modelName?: string,
    channelId?: string,
    duration?: number
  } = {}
): Promise<any> {
  console.log(`[CHANNEL_DIAGNOSTICS] Running diagnostic command: ${command}`);
  
  // Get required components from appModel
  const llmManager = appModel._llmManager || appModel.getModelManager();
  const channelManager = appModel.channelManager || appModel._channelManager;
  
  if (!llmManager) {
    return { success: false, error: 'LLMManager not available' };
  }
  
  if (!channelManager && ['capture-state', 'monitor'].includes(command)) {
    return { success: false, error: 'ChannelManager not available' };
  }
  
  try {
    switch (command) {
      case 'list':
        // List available LLM models
        const models = await llmManager.listModels();
        return {
          success: true,
          command,
          models: models.map((m: LLM) => ({
            name: m.name,
            modelType: m.modelType,
            active: m.active,
            modelLoaded: m.modelLoaded
          }))
        };
        
      case 'test-load':
        // Test loading a model
        return {
          success: true,
          command,
          result: await testLLMLoad(llmManager, options.modelName)
        };
        
      case 'validate-storage':
        // Run the full storage validation test
        const validationResult = await validateChannelStorage(llmManager);
        return {
          success: true,
          command,
          validationPassed: validationResult
        };
        
      case 'create-model':
        // Create and load a test model
        const createResult = await createAndLoadTestModel(llmManager);
        return {
          success: true,
          command,
          result: createResult
        };
        
      case 'capture-state':
        // Capture the state of a specific channel
        const channelId = options.channelId || (llmManager as any)._llmChannelId || 'llm';
        const state = await captureChannelState(channelManager, channelId);
        return {
          success: true,
          command,
          channelId,
          state
        };
        
      case 'monitor':
        // Set up monitoring for a specific duration
        const monitorChannelId = options.channelId || (llmManager as any)._llmChannelId || 'llm';
        const disconnect = monitorChannel(channelManager, monitorChannelId);
        
        // If duration is specified, schedule cleanup
        if (options.duration && options.duration > 0) {
          setTimeout(() => {
            if (typeof disconnect === 'function') {
              disconnect();
              console.log(`[CHANNEL_DIAGNOSTICS] Monitoring stopped after ${options.duration}ms`);
            }
          }, options.duration);
        }
        
        return {
          success: true,
          command,
          channelId: monitorChannelId,
          monitoring: true,
          duration: options.duration || 'indefinite',
          message: options.duration 
            ? `Monitoring started for ${options.duration}ms` 
            : 'Monitoring started indefinitely, call cleanup function to stop'
        };
        
      default:
        return {
          success: false,
          error: `Unknown command: ${command}`
        };
    }
  } catch (error) {
    console.error(`[CHANNEL_DIAGNOSTICS] Error executing command ${command}:`, error);
    return {
      success: false,
      command,
      error: String(error)
    };
  }
}

/**
 * Create and load a test LLM model for diagnostic purposes
 * This creates a valid model that passes schema validation
 * @param llmManager The LLMManager instance
 * @returns The created and loaded model
 */
export async function createAndLoadTestModel(llmManager: LLMManager): Promise<{
  success: boolean;
  model: LLM;
  message: string;
}> {
  console.log('[CHANNEL_DIAGNOSTICS] Creating and loading test model');
  
  try {
    // Create a test model that matches schema requirements
    const testId = `test-model-${Date.now()}`;
    const testModel: LLM = {
      $type$: 'LLM',
      name: testId,
      filename: `${testId}.bin`,
      modelType: 'local', // Must be 'local' or 'cloud' per schema validation
      active: false,
      deleted: false,
      capabilities: ['conversation', 'completion'],
      parameters: {
        contextLength: 4096,
        temperature: 0.7
      },
      creator: 'diagnostics-tool' // Required by schema validation
    };
    
    // Calculate proper hash for the LLM object
    let objectHash = '';
    let objectIdHash = '';
    
    try {
      // Get reference to hash calculation from one.core
      const { calculateHashOfObj, calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
      
      // Calculate hashes but don't assign to object
      objectHash = await calculateHashOfObj(testModel);
      objectIdHash = await calculateIdHashOfObj(testModel);
      
      console.log(`[CHANNEL_DIAGNOSTICS] Created test model with proper hashes: ${testId}`);
      console.log(`[CHANNEL_DIAGNOSTICS] Hash: ${objectHash}`);
      console.log(`[CHANNEL_DIAGNOSTICS] ID Hash: ${objectIdHash}`);
      
      // Store the hashes separately in the manager's hash map if possible
      if (llmManager) {
        console.log(`[CHANNEL_DIAGNOSTICS] Storing hashes in LLMManager's objectHashes map`);
        const objectHashes = (llmManager as any).objectHashes;
        if (objectHashes instanceof Map) {
          objectHashes.set(testId, { hash: objectHash, idHash: objectIdHash });
          console.log(`[CHANNEL_DIAGNOSTICS] Hashes stored successfully in map for ${testId}`);
        } else {
          console.warn(`[CHANNEL_DIAGNOSTICS] objectHashes map not available in LLMManager`);
        }
      } else {
        console.warn(`[CHANNEL_DIAGNOSTICS] LLMManager not properly accessible for hash storage`);
      }
    } catch (error: any) {
      throw new Error(`Failed to calculate proper hash for test model: ${error.message}`);
    }
    
    // Store the model
    const llmManagerAny = llmManager as any;
    if (typeof llmManagerAny.storeModel === 'function') {
      await llmManagerAny.storeModel(testModel);
      console.log(`[CHANNEL_DIAGNOSTICS] Successfully stored test model: ${testId}`);
      
      // Wait a moment for storage operations to complete
      await new Promise(resolve => setTimeout(resolve, 500));
      
      // Verify the model is in the list
      const models = await llmManager.listModels();
      const modelFound = models.some(m => m.name === testId);
      
      if (!modelFound) {
        console.error(`[CHANNEL_DIAGNOSTICS] Model not found after storage: ${testId}`);
        return {
          success: false,
          model: testModel,
          message: 'Model was stored but not found in listModels result'
        };
      }
      
      // Try to load the model
      console.log(`[CHANNEL_DIAGNOSTICS] Attempting to load model: ${testId}`);
      if (typeof llmManagerAny.loadModel === 'function') {
        await llmManagerAny.loadModel(testId);
        console.log(`[CHANNEL_DIAGNOSTICS] Model loaded successfully: ${testId}`);
      } else if (typeof llmManagerAny.activateModel === 'function') {
        await llmManagerAny.activateModel(testId);
        console.log(`[CHANNEL_DIAGNOSTICS] Model activated successfully: ${testId}`);
      } else {
        console.error(`[CHANNEL_DIAGNOSTICS] No load or activate method found on LLMManager`);
        return {
          success: false,
          model: testModel,
          message: 'No load or activate method found on LLMManager'
        };
      }
      
      return {
        success: true,
        model: testModel,
        message: `Model ${testId} created and loaded successfully`
      };
    } else {
      console.error(`[CHANNEL_DIAGNOSTICS] No storeModel method found on LLMManager`);
      return {
        success: false,
        model: testModel,
        message: 'No storeModel method found on LLMManager'
      };
    }
  } catch (error) {
    console.error(`[CHANNEL_DIAGNOSTICS] Error creating and loading test model:`, error);
    return {
      success: false,
      model: null as any,
      message: `Error: ${String(error)}`
    };
  }
}

// Add global diagnostic accessor for console access
// This lets us run diagnostics from the developer console
if (typeof window !== 'undefined') {
  (window as any).channelDiagnostics = {
    /**
     * Run a diagnostic command from the console
     * Usage examples:
     * 
     * // List all available models:
     * window.channelDiagnostics.run('list')
     * 
     * // Test loading a specific model:
     * window.channelDiagnostics.run('test-load', {modelName: 'example-model'})
     * 
     * // Validate storage:
     * window.channelDiagnostics.run('validate-storage')
     * 
     * // Monitor a channel for 2 minutes:
     * window.channelDiagnostics.run('monitor', {channelId: 'llm', duration: 120000})
     * 
     * // Capture current state of llm channel:
     * window.channelDiagnostics.run('capture-state', {channelId: 'llm'})
     * 
     * // Create and load a test model:
     * window.channelDiagnostics.run('create-model')
     * // or use the shorthand:
     * window.channelDiagnostics.createTestModel()
     */
    run: async (command: string, options: any = {}) => {
      const { getAppModelInstance } = require('../models/AppModel');
      const appModel = getAppModelInstance();
      if (!appModel) {
        console.error('[CHANNEL_DIAGNOSTICS] AppModel not available');
        return {success: false, error: 'AppModel not available'};
      }
      
      try {
        const result = await runDiagnosticCommand(
          appModel, 
          command as any, 
          options
        );
        console.log(`[CHANNEL_DIAGNOSTICS] Command result:`, result);
        return result;
      } catch (error) {
        console.error(`[CHANNEL_DIAGNOSTICS] Error running command:`, error);
        return {success: false, error: String(error)};
      }
    },
    
    /**
     * List available LLM models
     */
    listModels: async () => {
      return (window as any).channelDiagnostics.run('list');
    },
    
    /**
     * Test loading a model
     */
    testLoad: async (modelName?: string) => {
      return (window as any).channelDiagnostics.run('test-load', {modelName});
    },
    
    /**
     * Validate channel storage
     */
    validateStorage: async () => {
      return (window as any).channelDiagnostics.run('validate-storage');
    },
    
    /**
     * Create and load a test model
     */
    createTestModel: async () => {
      const { getAppModelInstance } = require('../models/AppModel');
      const appModel = getAppModelInstance();
      if (!appModel) {
        console.error('[CHANNEL_DIAGNOSTICS] AppModel not available');
        return {success: false, error: 'AppModel not available'};
      }
      
      try {
        const llmManager = appModel._llmManager;
        if (!llmManager) {
          console.error('[CHANNEL_DIAGNOSTICS] LLMManager not available');
          return {success: false, error: 'LLMManager not available'};
        }
        
        const result = await createAndLoadTestModel(llmManager);
        console.log(`[CHANNEL_DIAGNOSTICS] Create test model result:`, result);
        return result;
      } catch (error) {
        console.error(`[CHANNEL_DIAGNOSTICS] Error creating test model:`, error);
        return {success: false, error: String(error)};
      }
    },
    
    /**
     * Run all diagnostics and return results
     */
    runAll: async () => {
      const { getAppModelInstance } = require('../models/AppModel');
      const appModel = getAppModelInstance();
      if (!appModel) {
        console.error('[CHANNEL_DIAGNOSTICS] AppModel not available');
        return {success: false, error: 'AppModel not available'};
      }
      
      const results: any = {
        timestamp: new Date().toISOString(),
        listModels: null,
        captureState: null,
        validateStorage: null
      };
      
      try {
        // List models
        results.listModels = await runDiagnosticCommand(appModel, 'list');
        
        // Capture channel state
        results.captureState = await runDiagnosticCommand(
          appModel, 
          'capture-state', 
          {channelId: 'llm'}
        );
        
        // Validate storage
        results.validateStorage = await runDiagnosticCommand(
          appModel, 
          'validate-storage'
        );
        
        // Overall success is determined by all tests passing
        results.success = results.listModels.success && 
                          results.captureState.success &&
                          results.validateStorage.success &&
                          results.validateStorage.validationPassed;
        
        console.log(`[CHANNEL_DIAGNOSTICS] All diagnostics complete. Overall ${results.success ? 'SUCCESS' : 'FAILURE'}`);
        return results;
      } catch (error) {
        console.error(`[CHANNEL_DIAGNOSTICS] Error running all diagnostics:`, error);
        results.error = String(error);
        results.success = false;
        return results;
      }
    }
  };
  
  console.log('[CHANNEL_DIAGNOSTICS] Global diagnostics interface registered. Access via window.channelDiagnostics.run()');
}

/**
 * Helper function to get the LLMManager instance
 */
function getLLMManager(): any {
  try {
    // Try to get app model from available global objects in a safer way
    let appObject: any = null;
    
    // Check for window first (browser context)
    if (typeof window !== 'undefined') {
      appObject = (window as any).app;
    } 
    // Check for self (worker context)
    else if (typeof self !== 'undefined') {
      appObject = (self as any).app;
    }
    // Try globalThis (modern environments)
    else if (typeof globalThis !== 'undefined') {
      appObject = (globalThis as any).app;
    }
    
    // Return model manager if available
    if (appObject?.getModelManager) {
      return appObject.getModelManager();
    }
    
    return null;
  } catch (e) {
    console.warn('[CHANNEL_DIAGNOSTICS] Error getting LLMManager:', e);
    return null;
  }
} 
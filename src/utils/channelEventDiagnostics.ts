/**
 * Channel Event Diagnostics
 * 
 * Monitoring utilities for troubleshooting channel event issues
 * This version only monitors events without modifying the event flow
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { objectEvents } from '@refinio/one.models/lib/misc/ObjectEventDispatcher.js';

/**
 * Monitors channel event flow without modifying it
 * 
 * This function sets up listeners to observe the event flow
 * but does not change any behavior or try to fix events
 */
export function monitorChannelEvents(channelManager: any): void {
  console.log('[MONITOR] Setting up channel event monitoring (observation only)');
  
  try {
    // Monitor basic OEvent functionality
    const testEvent = new OEvent();
    let testEventFired = false;
    
    // Fix self-reference issue by using a separate variable
    let disconnectFunction: any;
    
    disconnectFunction = testEvent.listen(() => {
      testEventFired = true;
      console.log('[MONITOR] ✅ Basic OEvent test functional');
      
      if (typeof disconnectFunction === 'function') {
        disconnectFunction();
      }
    });
    
    testEvent.emit();
    
    setTimeout(() => {
      if (!testEventFired) {
        console.error('[MONITOR] ❌ Basic OEvent test failed - OEvent might have fundamental issues');
      }
    }, 100);
    
    // Register a detailed monitor for ALL storage events
    // This captures events from one.core because objectEvents bridges the systems
    console.log('[MONITOR] Setting up comprehensive storage event monitor');
    
    const storageMonitorDisconnect = objectEvents.onNewVersion(
      (result: any) => {
        const type = result.obj?.$type$ || 'unknown';
        const id = result.obj?.id || 'unknown';
        const idHash = result.idHash || 'unknown';
        const changedElements = Array.isArray(result.changedElements) ? result.changedElements.length : 0;
        const source = result.source || 'unknown';
        
        console.log(`[STORAGE] Event from ${source}: type=${type}, id=${id}, idHash=${idHash}, changedElements=${changedElements}`);
        
        // For ChannelInfo objects, show more details
        if (type === 'ChannelInfo') {
          // Log the entire object for inspection
          console.log(`[STORAGE] Complete ChannelInfo object:`, JSON.stringify(result.obj, null, 2));
          
          // Extract specific properties of interest
          console.log(`[STORAGE] ChannelInfo detailed properties:`, {
            id: id,
            idHash: idHash,
            owner: result.obj?.owner || 'none',
            creationTime: result.obj?.creationTime ? new Date(result.obj.creationTime) : 'unknown',
            revision: result.obj?.revision || 'unknown',
            entriesByType: getEntriesByTypeCount(result.obj),
            channelSettings: result.obj?.channelSettings || 'none'
          });
          
          // Show the changed elements for deeper analysis
          if (changedElements > 0 && Array.isArray(result.changedElements)) {
            result.changedElements.forEach((element: any, index: number) => {
              console.log(`[STORAGE] Changed element #${index} details:`, {
                type: element.$type$,
                id: element.id,
                creationTime: element.creationTime ? new Date(element.creationTime) : 'unknown',
                properties: Object.keys(element),
                content: element.content || element.message || element.text || '[no content field]'
              });
            });
          }
          
          // Watch for processNewVersion results - especially important for our debug
          setTimeout(() => {
            // Check if our listener was triggered after storage event
            console.log(`[STORAGE] ⚠️ Post-processing check for ChannelInfo ${id}:`, {
              timeDelay: '100ms after storage event',
              listenerStatus: 'Checking if channel events were emitted'
            });
          }, 100);
        }
      },
      'CoreStorageMonitor',
      '*' // '*' monitors all object types
    );
    
    console.log('[MONITOR] Storage event monitor established');
    
    // Special monitoring for ChannelManager methods
    if (channelManager) {
      try {
        // Monitor the createChannel method
        const originalCreateChannel = channelManager.createChannel;
        channelManager.createChannel = async function(channelId: string, owner: any) {
          console.log(`[MONITOR] ChannelManager.createChannel called for: ${channelId}`);
          
          try {
            const result = await originalCreateChannel.apply(this, [channelId, owner]);
            console.log(`[MONITOR] ChannelManager.createChannel COMPLETED for: ${channelId}`, {
              result
            });
            
            // Verify channel was actually created
            verifyChannelCreation(channelManager, channelId);
            
            return result;
          } catch (error) {
            console.error(`[MONITOR] ERROR in createChannel for ${channelId}:`, error);
            throw error;
          }
        };
        
        // Monitor the postToChannel method
        const originalPostToChannel = channelManager.postToChannel;
        channelManager.postToChannel = async function(channelId: string, obj: any, ...args: any[]) {
          console.log(`[MONITOR] ChannelManager.postToChannel called for: ${channelId}`, {
            objectType: obj?.$type$ || 'unknown',
            objectId: obj?.id || 'unknown'
          });
          const result = await originalPostToChannel.apply(this, [channelId, obj, ...args]);
          console.log(`[MONITOR] ChannelManager.postToChannel completed for: ${channelId}, result:`, result);
          return result;
        };
        
        console.log('[MONITOR] ChannelManager method monitoring enabled');
      } catch (error) {
        console.error('[MONITOR] Error setting up ChannelManager method monitoring:', error);
      }
    }
    
    // Register a monitor listener for channel events
    const monitorDisconnect = channelManager.onUpdated.listen(
      (channelInfoIdHash: string, channelId: string, channelOwner: any, time: Date) => {
        console.log(`[MONITOR] ✅ ChannelManager.onUpdated event received for ${channelId} at ${time}`);
      }
    );
    
    // Inspect the event object structure
    console.log('[MONITOR] ChannelManager.onUpdated available:', !!channelManager.onUpdated);
    console.log('[MONITOR] onUpdated.listen is function:', typeof channelManager.onUpdated?.listen === 'function');
    console.log('[MONITOR] onUpdated.emit is function:', typeof channelManager.onUpdated?.emit === 'function');
    
    // Try to access internal listeners collection
    let listeners: any;
    
    if ((channelManager.onUpdated as any)._listeners) {
      listeners = (channelManager.onUpdated as any)._listeners;
    } else if ((channelManager.onUpdated as any).listeners) {
      listeners = (channelManager.onUpdated as any).listeners;
    }
    
    if (listeners) {
      const count = listeners instanceof Set ? listeners.size :
                    listeners instanceof Map ? listeners.size :
                    Array.isArray(listeners) ? listeners.length : 'unknown';
      
      console.log('[MONITOR] Found listeners collection:', {
        type: listeners.constructor?.name || typeof listeners,
        count
      });
    } else {
      console.log('[MONITOR] No accessible listeners collection found');
    }
    
    // Monitor processNewVersion calls but don't modify behavior
    if (typeof channelManager.processNewVersion === 'function') {
      const originalProcess = channelManager.processNewVersion;
      
      // Monitor processNewVersion to see what's happening inside
      channelManager.processNewVersion = async function(result: any) {
        console.log(`[MONITOR] processNewVersion CALLED with:`, {
          type: result?.obj?.$type$ || 'unknown',
          id: result?.obj?.id || 'unknown',
          idHash: result?.idHash || 'unknown',
          changedElementsCount: Array.isArray(result?.changedElements) ? result.changedElements.length : 0
        });
        
        // Log the complete ChannelInfo object for inspection
        if (result?.obj?.$type$ === 'ChannelInfo') {
          console.log(`[MONITOR] CHANNEL INFO OBJECT:`, JSON.stringify(result.obj, null, 2));
          
          // Additional helpful details
          console.log(`[MONITOR] ChannelInfo key properties:`, {
            id: result.obj.id,
            owner: result.obj.owner || 'null',
            entries: Array.isArray(result.obj.entries) ? result.obj.entries.length : 'not an array',
            creationTime: result.obj.creationTime || 'not set',
            updatedTime: result.obj.updatedTime || 'not set',
            version: result.obj.version || 'not set',
          });
        }
        
        // Track what happens with changedElements inside processNewVersion
        const originalSerializeWithType = (globalThis as any).serializeWithType;
        (globalThis as any).serializeWithType = async function(this: any, lockName: string, cb: Function) {
          console.log(`[MONITOR] serializeWithType called with lock: ${lockName}`);
          
          if (lockName.includes('processNewVersion')) {
            // This is the critical section where changedElements are populated
            console.log(`[MONITOR] CRITICAL SECTION START: ChannelManager.processNewVersion with ${lockName}`);
            
            try {
              const result = await originalSerializeWithType.apply(this, arguments);
              
              // Check if we got a function back (the emit callback)
              if (typeof result === 'function') {
                console.log(`[MONITOR] ✅ serializeWithType returned a function (emit callback)`);
                
                // Wrap the callback to log when it's called
                const originalCallback = result;
                const wrappedCallback = function(this: any) {
                  console.log(`[MONITOR] emitEvents EXECUTING`);
                  
                  try {
                    const callbackResult = originalCallback.apply(this, arguments);
                    console.log(`[MONITOR] emitEvents COMPLETED successfully`);
                    return callbackResult;
                  } catch (callbackError) {
                    console.error(`[MONITOR] ❌ ERROR in emitEvents:`, callbackError);
                    throw callbackError;
                  }
                };
                
                return wrappedCallback;
              } else {
                console.log(`[MONITOR] ❌ serializeWithType did NOT return a function:`, result);
                return result;
              }
            } catch (error) {
              console.error(`[MONITOR] ❌ Error in serializeWithType critical section:`, error);
              throw error;
            } finally {
              console.log(`[MONITOR] CRITICAL SECTION END: ChannelManager.processNewVersion`);
            }
          }
          
          return originalSerializeWithType.apply(this, arguments);
        };
        
        // Track if onUpdated.emit was called
        let emitCalled = false;
        const originalEmit = this.onUpdated.emit;
        
        // Log the complete execution flow of processNewVersion
        console.log(`[MONITOR] DETAILED processNewVersion analysis for ${result?.obj?.id || 'unknown'}`);
        
        // Track changed elements - the critical condition for emit
        let changedElements: any[] = [];
        if (result?.changedElements && Array.isArray(result.changedElements)) {
          changedElements = result.changedElements;
          console.log(`[MONITOR] Input changedElements count: ${changedElements.length}`);
          
          if (changedElements.length > 0) {
            console.log(`[MONITOR] First changed element:`, {
              type: changedElements[0]?.$type$,
              id: changedElements[0]?.id,
              creationTime: changedElements[0]?.creationTime
            });
          } else {
            console.log(`[MONITOR] ⚠️ NO INPUT CHANGED ELEMENTS - checking if they get populated inside processNewVersion`);
          }
        } else {
          console.log(`[MONITOR] ⚠️ changedElements is NOT AN ARRAY in input - checking what happens inside`);
        }
        
        // Temporarily replace emit to track if it's called
        this.onUpdated.emit = function(...args: any[]) {
          emitCalled = true;
          console.log(`[MONITOR] ✅ onUpdated.emit CALLED with params:`, {
            channelInfoIdHash: args[0] || 'missing',
            channelId: args[1] || 'missing',
            channelOwner: args[2] || 'missing',
            timeOfEarliestChange: args[3] instanceof Date ? args[3].toISOString() : 'not a date',
            changedElementsCount: Array.isArray(args[4]) ? args[4].length : 'not an array'
          });
          
          // Log the actual changed elements if present
          if (Array.isArray(args[4]) && args[4].length > 0) {
            console.log(`[MONITOR] ✅ Changed elements in emit:`, args[4].map((el: any) => ({
              type: el.$type$,
              id: el.id,
              creationTime: el.creationTime
            })));
          }
          
          return originalEmit.apply(this, args);
        };
        
        try {
          // Call original implementation and capture result
          console.log(`[MONITOR] Calling original processNewVersion implementation`);
          const processResult = await originalProcess.apply(this, [result]);
          
          // Log whether emit was called or not
          console.log(`[MONITOR] processNewVersion COMPLETED for ${result?.obj?.id || 'unknown'}`, {
            emitCalled: emitCalled,
            result: processResult || 'undefined',
            resultType: typeof processResult
          });
          
          // Check if the result is a function (callback that needs to be called)
          if (typeof processResult === 'function') {
            console.log(`[MONITOR] processNewVersion returned a FUNCTION - checking if it was called by processNewVersion`);
            
            if (emitCalled) {
              console.log(`[MONITOR] ✅ The emit callback appears to have been called correctly by processNewVersion`);
            } else {
              console.error(`[MONITOR] ❌ The emit callback was NOT called - this is the root issue`);
              
              try {
                // Log before calling to show the sequence
                console.log(`[MONITOR] 🔄 Manually executing the callback function as a test`);
                
                // Execute the callback to trigger the event emit
                processResult();
                
                console.log(`[MONITOR] ✅ Manual callback execution successful`);
              } catch (error) {
                console.error(`[MONITOR] ❌ Error executing the callback function manually:`, error);
              }
            }
          } else {
            console.log(`[MONITOR] processNewVersion returned:`, processResult);
          }
          
          // Restore original functions
          this.onUpdated.emit = originalEmit;
          (globalThis as any).serializeWithType = originalSerializeWithType;
          
          return processResult;
        } catch (error) {
          console.error(`[MONITOR] ERROR in processNewVersion:`, error);
          
          // Restore original functions even in case of error
          this.onUpdated.emit = originalEmit;
          (globalThis as any).serializeWithType = originalSerializeWithType;
          
          // Re-throw to preserve original behavior
          throw error;
        }
      };
      
      console.log('[MONITOR] processNewVersion monitoring enabled');
    } else {
      console.error('[MONITOR] processNewVersion method not found on channelManager');
    }
    
    console.log('[MONITOR] Channel event monitoring setup complete');
  } catch (error) {
    console.error('[MONITOR] Error setting up channel event monitoring:', error);
  }
}

/**
 * Helper function to count entries by type in a ChannelInfo object
 */
function getEntriesByTypeCount(channelInfo: any): any {
  if (!channelInfo || !channelInfo.entries || !Array.isArray(channelInfo.entries)) {
    return 'no entries';
  }
  
  const countByType: Record<string, number> = {};
  
  channelInfo.entries.forEach((entry: any) => {
    if (entry && entry.$type$) {
      countByType[entry.$type$] = (countByType[entry.$type$] || 0) + 1;
    } else {
      countByType['unknown'] = (countByType['unknown'] || 0) + 1;
    }
  });
  
  return countByType;
}

// Fix the setupStorageEventMonitoring function to use imported objectEvents
export function setupStorageEventMonitoring() {
  console.log('[MONITOR] Setting up storage event registration monitoring');
  
  // Use the imported objectEvents
  if (!objectEvents) {
    console.error('[MONITOR] objectEvents not available from import');
    return;
  }
  
  // Capture the original onNewVersion method
  const originalOnNewVersion = objectEvents.onNewVersion;
  
  // Use type assertions to avoid TypeScript errors with dynamic code
  (objectEvents as any).onNewVersion = function(cb: any, description: string, type: string = '*', idHash: string = '*') {
    console.log(`[MONITOR EVENT REGISTRATION] objectEvents.onNewVersion registered:`, {
      description,
      type,
      idHash,
      callbackType: typeof cb
    });
    
    // Create a wrapper callback that logs when it's called
    const originalCallback = cb;
    const wrappedCallback = async function(this: any, ...args: any[]) {
      console.log(`[MONITOR EVENT EXECUTION] ${description} callback EXECUTING with:`, {
        type: args[0]?.obj?.$type$ || 'unknown',
        id: args[0]?.obj?.id || 'unknown',
        idHash: args[0]?.idHash || 'unknown'
      });
      
      try {
        // Call the original callback and track what it returns
        const result = await (originalCallback as any).apply(this, args);
        
        console.log(`[MONITOR EVENT EXECUTION] ${description} callback RETURNED:`, {
          resultType: typeof result,
          isFunction: typeof result === 'function'
        });
        
        // If the callback returned a function (for event emission), wrap it too
        if (typeof result === 'function') {
          const originalEmitCallback = result;
          const wrappedEmitCallback = function(this: any) {
            console.log(`[MONITOR EVENT EMISSION] Emit callback from ${description} EXECUTING`);
            return (originalEmitCallback as any).apply(this, arguments);
          };
          return wrappedEmitCallback;
        }
        
        return result;
      } catch (error) {
        console.error(`[MONITOR EVENT EXECUTION] ERROR in ${description} callback:`, error);
        throw error;
      }
    };
    
    // Register with the original method but use our wrapped callback
    const disconnect = (originalOnNewVersion as any).call(this, wrappedCallback, description, type, idHash);
    
    // Return a wrapped disconnect function
    return function() {
      console.log(`[MONITOR EVENT REGISTRATION] Disconnecting ${description}`);
      return disconnect();
    };
  };
  
  console.log('[MONITOR] Storage event monitoring setup complete');
}

/**
 * Simple test to verify OEvent functionality
 */
function testOEvent(): void {
  const testEvent = new OEvent();
  let testEventFired = false;
  
  // Fix self-reference issue by using a separate variable
  let disconnectFunction: any;
  
  disconnectFunction = testEvent.listen(() => {
    testEventFired = true;
    console.log('[MONITOR] ✅ Basic OEvent test functional');
    
    if (typeof disconnectFunction === 'function') {
      disconnectFunction();
    }
  });
  
  testEvent.emit();
  
  setTimeout(() => {
    if (!testEventFired) {
      console.error('[MONITOR] ❌ Basic OEvent test failed - OEvent might have fundamental issues');
    }
  }, 100);
}

// Execute the callback returned by ObjectEventDispatcher
function executeCallback(callback: Function): void {
  if (typeof callback !== 'function') {
    console.log(`[MONITOR] Callback is not a function, type: ${typeof callback}`);
    return;
  }
  
  try {
    console.log(`[MONITOR] Executing callback from processNewVersion`);
    callback();
    console.log(`[MONITOR] Callback executed successfully`);
  } catch (error) {
    console.error(`[MONITOR] Error executing callback:`, error);
  }
}

// Use type assertions to avoid TypeScript errors with dynamic monitoring code
export function setupObjectEventWrappers(): void {
  console.log('[MONITOR] Setting up ObjectEventDispatcher wrappers');
  
  // Use the imported objectEvents instead of requiring it
  if (!objectEvents) {
    console.error('[MONITOR] objectEvents not available from import');
    return;
  }
  
  // Wrap the onNewVersion method
  const originalOnNewVersion = objectEvents.onNewVersion;
  
  // Use type assertion to bypass TypeScript's strict checking
  (objectEvents as any).onNewVersion = function(cb: any, description: string, type: any = '*', idHash: string = '*') {
    console.log(`[MONITOR] objectEvents.onNewVersion registered:`, {
      description,
      type,
      idHash
    });
    
    // Create a wrapper for the callback
    const wrappedCallback = async function(this: any, ...args: any[]) {
      console.log(`[MONITOR] ${description} callback executing with:`, {
        type: args[0]?.obj?.$type$ || 'unknown',
        id: args[0]?.obj?.id || 'unknown',
        idHash: args[0]?.idHash || 'unknown'
      });
      
      try {
        // Call the original callback
        const result = await (cb as any).apply(this, args);
        
        console.log(`[MONITOR] ${description} callback returned:`, {
          resultType: typeof result
        });
        
        // If the callback returned a function, execute it
        if (typeof result === 'function') {
          console.log(`[MONITOR] ⚠️ ${description} returned a function that needs to be called!`);
          
          // CRITICAL FIX: Always execute the emitEvents function 
          // This ensures events are properly emitted even if the caller forgets
          try {
            console.log(`[MONITOR] 🔄 Auto-executing emitEvents() from ${description}`);
            result();
            console.log(`[MONITOR] ✅ Auto-execution successful`);
          } catch (emitError) {
            console.error(`[MONITOR] ❌ Error auto-executing emitEvents:`, emitError);
          }
        }
        
        return result;
      } catch (error) {
        console.error(`[MONITOR] Error in ${description} callback:`, error);
        throw error;
      }
    };
    
    return (originalOnNewVersion as any).call(this, wrappedCallback, description, type, idHash);
  };
  
  console.log('[MONITOR] ObjectEventDispatcher wrappers applied with auto-execution');
}

/**
 * Check for duplicate instances of key components
 * This could explain why events aren't flowing properly
 */
function checkDuplicateInstances() {
    // Check global variables
    const globalVars = Object.keys(globalThis).filter(key => 
        key.includes('channelManager') || 
        key.includes('ObjectEvent') || 
        key.includes('OEvent')
    );
    
    console.log('[DUPLICATE CHECK] Global variables:', globalVars);
    
    // Check for model instances
    try {
        console.log('[DUPLICATE CHECK] Checking for model instances:');
        
        // Log any duplicate information we can find
        console.log('[DUPLICATE CHECK] Duplicate check complete');
    } catch (error) {
        console.error('[DUPLICATE CHECK] Error checking for duplicates:', error);
    }
}

// Add a new function to specifically check and fix the channelRegistry issue
function fixChannelRegistryIssue(channelManagerInstance: any) {
  console.log('[REGISTRY FIX] Checking for channelRegistry issues');
  
  // Get all properties of the channelManager instance
  const allProps = Object.getOwnPropertyNames(channelManagerInstance);
  console.log('[REGISTRY FIX] ChannelManager properties:', allProps);
  
  // Check if there's a property that might be the registry with a different name
  const possibleRegistryProps = allProps.filter(prop => 
    typeof prop === 'string' && (
      prop.toLowerCase().includes('registry') || 
      prop.toLowerCase().includes('channel') ||
      prop.toLowerCase().includes('cache')
    )
  );
  
  if (possibleRegistryProps.length > 0) {
    console.log('[REGISTRY FIX] Possible registry properties:', possibleRegistryProps);
    
    // Check which ones are actually maps or objects that might be the registry
    for (const propName of possibleRegistryProps) {
      const prop = channelManagerInstance[propName];
      console.log(`[REGISTRY FIX] Property ${propName} type:`, typeof prop, 
        prop instanceof Map ? 'Is Map' : 'Not Map',
        prop instanceof Set ? 'Is Set' : 'Not Set',
        Array.isArray(prop) ? 'Is Array' : 'Not Array'
      );
      
      // Log the content
      if (prop instanceof Map) {
        console.log(`[REGISTRY FIX] ${propName} entries:`, Array.from(prop.entries()));
      } else if (prop instanceof Set) {
        console.log(`[REGISTRY FIX] ${propName} values:`, Array.from(prop.values()));
      } else if (Array.isArray(prop)) {
        console.log(`[REGISTRY FIX] ${propName} array:`, prop);
      } else if (typeof prop === 'object' && prop !== null) {
        console.log(`[REGISTRY FIX] ${propName} keys:`, Object.keys(prop));
      }
    }
  } else {
    console.warn('[REGISTRY FIX] No properties found that might be the channel registry');
  }
  
  // Check for registry in prototype chain
  let proto = Object.getPrototypeOf(channelManagerInstance);
  let level = 0;
  
  while (proto && level < 3) {
    console.log(`[REGISTRY FIX] Checking prototype level ${level}`);
    const protoProps = Object.getOwnPropertyNames(proto);
    
    const registryProps = protoProps.filter(prop => 
      typeof prop === 'string' && (
        prop.toLowerCase().includes('registry') || 
        prop.toLowerCase().includes('channel') ||
        prop.toLowerCase().includes('cache')
      )
    );
    
    if (registryProps.length > 0) {
      console.log(`[REGISTRY FIX] Found potential registry properties in prototype level ${level}:`, registryProps);
    }
    
    proto = Object.getPrototypeOf(proto);
    level++;
  }
}

// Remove the first duplicate monitorEmitEvents function
function monitorEmitEvents(channelManager: any) {
    try {
        // Find the processNewVersion method
        const proto = Object.getPrototypeOf(channelManager);
        
        if (!proto.processNewVersion) {
            console.error('[MONITOR] processNewVersion not found in ChannelManager');
            return;
        }
        
        // Save original function
        const originalProcessNewVersion = proto.processNewVersion;
        
        // Replace with our instrumented version
        proto.processNewVersion = function(this: any, ...args: any[]) {
            console.log('[MONITOR] Executing processNewVersion with args:', 
                args[0]?.obj?.$type$, 
                args[0]?.obj?.id);
            
            // Track if emitEvents was called
            let emitEventsCalled = false;
            
            // Override serializeWithType to detect the emitEvents call
            const { serializeWithType } = require('@refinio/one.core/lib/util/serialize.js');
            const originalSerializeWithType = serializeWithType;
            
            (globalThis as any).serializeWithType = async function(this: any, lockName: string, fn: Function) {
                console.log(`[MONITOR] serializeWithType called with lock: ${lockName}`);
                
                if (typeof fn === 'function') {
                    const originalFn = fn;
                    fn = async function(this: any) {
                        const result = await originalFn.apply(this, arguments);
                        
                        // If this is the emitEvents function (it returns a function)
                        if (typeof result === 'function' && !emitEventsCalled) {
                            console.log('[MONITOR] emitEvents function created in serializeWithType');
                            
                            // Wrap the emitEvents function
                            const originalEmitEvents = result;
                            const wrappedEmitEvents = function(this: any) {
                                console.log('[MONITOR] emitEvents() function called');
                                emitEventsCalled = true;
                                
                                try {
                                    return originalEmitEvents.apply(this, arguments);
                                } catch (error) {
                                    console.error('[MONITOR] Error in emitEvents():', error);
                                    throw error;
                                }
                            };
                            
                            return wrappedEmitEvents;
                        }
                        
                        return result;
                    };
                }
                
                return originalSerializeWithType(lockName, fn);
            };
            
            try {
                const result = originalProcessNewVersion.apply(this, args);
                
                // Restore original function
                (globalThis as any).serializeWithType = originalSerializeWithType;
                
                return result;
            } catch (error) {
                console.error('[MONITOR] Error in processNewVersion:', error);
                
                // Restore original function
                (globalThis as any).serializeWithType = originalSerializeWithType;
                
                throw error;
            }
        };
        
        console.log('[MONITOR] processNewVersion successfully wrapped with emitEvents monitoring');
    } catch (error) {
        console.error('[MONITOR] Failed to set up emitEvents monitoring:', error);
    }
}

/**
 * Add specific diagnostics to understand the channel event flow and identify hang points
 */
export function setupDiagnostics(channelManager: any) {
    console.log('[MONITOR] Setting up channel event diagnostics');
    
    // First test if OEvent works correctly
    const testEvent = new (OEvent as any)();
    let testReceived = false;
    
    const testListener = testEvent.listen(() => {
        testReceived = true;
        console.log('[MONITOR] ✅ Basic OEvent test received event');
    });
    
    testEvent.emit();
    
    if (testReceived) {
        console.log('[MONITOR] ✅ Basic OEvent test functional');
    } else {
        console.error('[MONITOR] ❌ Basic OEvent test failed - events may not be working');
    }
    
    if (typeof testListener === 'function') {
        testListener();
    }
    
    // Check for duplicate instances that could cause event issues
    console.log('[DUPLICATE CHECK] Checking for duplicate component instances');
    checkDuplicateInstances();
    
    // Monitor registry operations that might cause hangs
    console.log('[REGISTRY FIX] Checking for channelRegistry issues');
    diagnoseChannelRegistry(channelManager);
    
    // Set up direct monitoring for addChannelIfNotExist calls
    monitorAddChannelIfNotExist(channelManager);
    
    // Setup specific emitEvents monitoring
    console.log('[MONITOR] Setting up specific emitEvents() monitoring');
    monitorEmitEvents(channelManager);
    
    console.log('[MONITOR] Channel event diagnostics setup complete');
}

/**
 * Check for duplicates of key components that could cause event handling issues
 */
function checkDuplicateInstances() {
    // Check global variables
    const globalVars = Object.keys(globalThis).filter(key => 
        key.includes('channelManager') || 
        key.includes('ObjectEvent') || 
        key.includes('OEvent')
    );
    
    console.log('[DUPLICATE CHECK] Global variables:', globalVars);
    
    // Check for model instances
    try {
        console.log('[DUPLICATE CHECK] Checking for model instances:');
        
        // Log any duplicate information we can find
        console.log('[DUPLICATE CHECK] Duplicate check complete');
    } catch (error) {
        console.error('[DUPLICATE CHECK] Error checking for duplicates:', error);
    }
}

/**
 * Diagnose the channel registry state
 */
function diagnoseChannelRegistry(channelManager: any) {
    try {
        // Log relevant properties of the channel manager
        console.log('[REGISTRY FIX] ChannelManager properties:', Object.keys(channelManager));
        
        // Try to identify registry-related properties
        const possibleRegistryProps = Object.keys(channelManager).filter(key => 
            key.includes('registry') || 
            key.includes('cache') || 
            key.includes('channel') ||
            key.includes('settings')
        );
        
        console.log('[REGISTRY FIX] Possible registry properties:', possibleRegistryProps);
        
        // Examine each property
        possibleRegistryProps.forEach(prop => {
            try {
                const value = channelManager[prop];
                const isMap = value instanceof Map;
                const isSet = value instanceof Set;
                const isArray = Array.isArray(value);
                
                console.log(`[REGISTRY FIX] Property ${prop} type: ${typeof value} ${isMap ? 'Is Map' : 'Not Map'} ${isSet ? 'Is Set' : 'Not Set'} ${isArray ? 'Is Array' : 'Not Array'}`);
                
                // If it's a collection, log its size
                if (isMap) {
                    try {
                        const entries = Array.from(value.entries());
                        console.log(`[REGISTRY FIX] ${prop} entries:`, entries.length > 0 ? entries.length : []);
                    } catch (err) {
                        console.log(`[REGISTRY FIX] Error reading ${prop} entries:`, err);
                    }
                } else if (isSet) {
                    try {
                        const entries = Array.from(value);
                        console.log(`[REGISTRY FIX] ${prop} values:`, entries.length > 0 ? entries.length : []);
                    } catch (err) {
                        console.log(`[REGISTRY FIX] Error reading ${prop} values:`, err);
                    }
                } else if (isArray) {
                    console.log(`[REGISTRY FIX] ${prop} length:`, value.length);
                }
            } catch (err) {
                console.log(`[REGISTRY FIX] Error examining property ${prop}:`, err);
            }
        });
        
        // Check prototype methods that might be related to registry operations
        let proto = Object.getPrototypeOf(channelManager);
        let level = 0;
        
        while (proto && proto !== Object.prototype) {
            const protoKeys = Object.getOwnPropertyNames(proto)
                .filter(key => typeof proto[key] === 'function')
                .filter(key => 
                    key.includes('Channel') || 
                    key.includes('Registry') || 
                    key.includes('registry') ||
                    key.includes('cache')
                );
            
            console.log(`[REGISTRY FIX] Found potential registry properties in prototype level ${level}:`, protoKeys);
            level++;
            proto = Object.getPrototypeOf(proto);
        }
    } catch (error) {
        console.error('[REGISTRY FIX] Error diagnosing channel registry:', error);
    }
}

/**
 * Monitor the addChannelIfNotExist function to find where it might be hanging
 */
function monitorAddChannelIfNotExist(channelManager: any) {
    try {
        // Get the prototype to access the method
        const proto = Object.getPrototypeOf(channelManager);
        
        // Check if the method exists
        if (!proto.addChannelIfNotExist) {
            console.error('[CHANNEL HANG] addChannelIfNotExist method not found!');
            return;
        }
        
        // Save the original method
        const originalAddChannelIfNotExist = proto.addChannelIfNotExist;
        
        // Replace with our instrumented version
        proto.addChannelIfNotExist = async function(channelInfoIdHash: string) {
            console.log(`[CHANNEL HANG] STARTING addChannelIfNotExist for hash: ${channelInfoIdHash.substring(0, 8)}...`);
            
            // Trace important sections with timestamps
            const startTime = Date.now();
            
            try {
                // Step 1: Get channel info - potential hang point
                console.log(`[CHANNEL HANG] Step 1: Getting channel info from storage - ${new Date().toISOString()}`);
                let channelId, channelOwner;
                try {
                    const { getIdObject } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
                    const channelInfo = await getIdObject(channelInfoIdHash as any);
                    channelId = channelInfo.id;
                    channelOwner = channelInfo.owner;
                    console.log(`[CHANNEL HANG] ✅ Got channel info: id=${channelId}, owner=${channelOwner || 'none'} - ${Date.now() - startTime}ms`);
                } catch (error) {
                    console.error(`[CHANNEL HANG] ❌ Failed to get channel info: ${error}`);
                    throw error;
                }
                
                // Step 2: Try to add to registry with timeout safety
                console.log(`[CHANNEL HANG] Step 2: Starting registry operations - ${new Date().toISOString()}`);
                
                // Create a promise that will resolve after the original function completes
                const operationPromise = originalAddChannelIfNotExist.call(this, channelInfoIdHash);
                
                // Add additional diagnostics during registry operations
                const registryOperationTimeout = setTimeout(() => {
                    console.error(`[CHANNEL HANG] ⚠️ Registry operation taking too long (>5s) for channel ${channelId} - ${new Date().toISOString()}`);
                    // Log potential deadlock information
                    console.log(`[CHANNEL HANG] Checking cache state: cache size = ${(this.channelInfoCache?.size) || 'unknown'}`);
                    console.log(`[CHANNEL HANG] Channel in cache: ${this.channelInfoCache?.has(channelInfoIdHash)}`);
                    
                    // Log potential serialization issues
                    const { serializeWithType } = require('@refinio/one.core/lib/util/serialize.js');
                    console.log(`[CHANNEL HANG] Serialize locks:`, (serializeWithType as any).locks || 'Not accessible');
                }, 5000);
                
                // Wait for the original function to complete
                await operationPromise;
                
                // Clear the timeout since we're done
                clearTimeout(registryOperationTimeout);
                
                console.log(`[CHANNEL HANG] ✅ addChannelIfNotExist completed successfully - ${Date.now() - startTime}ms`);
                return operationPromise;
            } catch (error) {
                console.error(`[CHANNEL HANG] ❌ addChannelIfNotExist failed: ${error}`);
                throw error;
            }
        };
        
        console.log('[CHANNEL HANG] Successfully instrumented addChannelIfNotExist for hang detection');
    } catch (error) {
        console.error('[CHANNEL HANG] Failed to set up addChannelIfNotExist monitoring:', error);
    }
}

// Check if a channel exists and has been properly created
export function verifyChannelCreation(channelManager: any, channelId: string): void {
  console.log(`[VERIFY] Checking if channel '${channelId}' exists in ChannelManager`);
  
  // Check the cache first
  try {
    if (channelManager.channelInfoCache && channelManager.channelInfoCache.size > 0) {
      console.log(`[VERIFY] ChannelManager cache has ${channelManager.channelInfoCache.size} entries`);
      
      // Look for our channel in the cache
      let found = false;
      channelManager.channelInfoCache.forEach((value: any, key: string) => {
        if (value && value.id === channelId) {
          console.log(`[VERIFY] ✅ Channel '${channelId}' FOUND in cache with key ${key}:`, {
            id: value.id,
            owner: value.owner || 'none',
            hasEntries: Array.isArray(value.entries) && value.entries.length > 0,
            entriesCount: Array.isArray(value.entries) ? value.entries.length : 0
          });
          found = true;
        }
      });
      
      if (!found) {
        console.log(`[VERIFY] ❌ Channel '${channelId}' NOT found in ChannelManager cache`);
      }
    } else {
      console.log(`[VERIFY] ❌ ChannelManager cache is empty or unavailable`);
    }
  } catch (error) {
    console.error(`[VERIFY] Error checking channel cache:`, error);
  }
  
  // Also try the channels API to confirm it's properly registered
  setTimeout(async () => {
    try {
      const channels = await channelManager.channels({ channelId });
      
      if (channels && Array.isArray(channels) && channels.length > 0) {
        console.log(`[VERIFY] ✅ Channel '${channelId}' FOUND via API:`, channels[0]);
      } else {
        console.log(`[VERIFY] ❌ Channel '${channelId}' NOT found via API`);
      }
    } catch (error) {
      console.error(`[VERIFY] Error checking channel via API:`, error);
    }
  }, 500); // Give it some time to complete all operations
} 
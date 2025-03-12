/**
 * channelManagerFix.ts
 * 
 * This utility file provides a way to replace the original ChannelManager with
 * our StubChannelManager without modifying the original source code.
 * 
 * It can be imported early in the app's initialization sequence to ensure
 * the fix is applied before any ChannelManager instances are created.
 */

import StubChannelManager from '../models/stubs/StubChannelManager';

/**
 * Apply the ChannelManager fix by monkey-patching the module system
 * This replaces the original ChannelManager constructor with our StubChannelManager
 * 
 * @returns {boolean} True if the fix was applied successfully
 */
export function applyChannelManagerFix(): boolean {
  try {
    console.log('[channelManagerFix] Applying StubChannelManager fix...');
    
    // Get the module cache
    const moduleCache = (global as any).__r?.getModules?.();
    if (!moduleCache) {
      console.warn('[channelManagerFix] Module cache not found, fix cannot be applied');
      return false;
    }
    
    // Find the ChannelManager module in the cache
    let channelManagerModuleId: number | null = null;
    for (const [id, module] of Object.entries(moduleCache)) {
      if (typeof module === 'object' && module !== null) {
        // Check if this module exports ChannelManager
        const path = (module as any)?.path || '';
        if (path.includes('one.models/lib/models/ChannelManager')) {
          channelManagerModuleId = Number(id);
          break;
        }
      }
    }
    
    if (channelManagerModuleId === null) {
      console.warn('[channelManagerFix] ChannelManager module not found in cache');
      return false;
    }
    
    // Get the original ChannelManager module
    const originalModule = moduleCache[channelManagerModuleId];
    
    // Replace the default export with our StubChannelManager
    if (originalModule && originalModule.exports) {
      // Store the original export for reference/debugging
      const originalExport = originalModule.exports.default;
      
      // Replace with our StubChannelManager
      originalModule.exports.default = StubChannelManager;
      
      console.log('[channelManagerFix] Successfully replaced ChannelManager with StubChannelManager');
      return true;
    } else {
      console.warn('[channelManagerFix] Unable to replace ChannelManager, module exports not found');
      return false;
    }
  } catch (error) {
    console.error('[channelManagerFix] Error applying fix:', error);
    return false;
  }
}

/**
 * Initialize the fix - can be called at app startup
 */
export function initChannelManagerFix(): void {
  // Apply the fix with some retry logic
  let attempts = 0;
  const maxAttempts = 3;
  
  const attemptFix = () => {
    attempts++;
    console.log(`[channelManagerFix] Attempt ${attempts} to apply fix...`);
    
    if (applyChannelManagerFix()) {
      console.log('[channelManagerFix] Fix applied successfully');
    } else if (attempts < maxAttempts) {
      console.log(`[channelManagerFix] Fix failed, will retry in 500ms (attempt ${attempts}/${maxAttempts})`);
      setTimeout(attemptFix, 500);
    } else {
      console.warn('[channelManagerFix] Failed to apply fix after multiple attempts');
    }
  };
  
  // Start the first attempt
  attemptFix();
}

// Automatically initialize the fix when this module is imported
// Remove this line if you want to control when the fix is applied
initChannelManagerFix(); 
/**
 * Phase 1 preloading to prevent circular dependency issues with chum-sync.js
 * 
 * This file ensures that critical dependencies are loaded in the correct order
 * to prevent circular dependency issues during boot.
 * 
 * UPDATE: The main circular dependency issue has been fixed directly in one.core
 * by patching chum-sync.ts to defer the initAccessManager() call.
 */

// CRITICAL: Import ConnectionsModel in phase 1 to ensure proper module loading order
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';

console.log('[Preload] Phase 1 preloading completed - ConnectionsModel imported');
console.log('[Preload] ✅ Circular dependency fix applied directly in one.core/src/chum-sync.ts'); 
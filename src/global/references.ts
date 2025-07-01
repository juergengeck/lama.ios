// Import our debug configuration first - MUST be before any other imports
import '../config/one-core-debug';

/**
 * Global References & Polyfills
 * 
 * Provides polyfills for missing browser APIs and a single source of truth 
 * for critical dependencies like StateMachine.
 * Prevents issues with circular dependencies and module initialization order.
 * 
 * IMPORTANT: This file MUST be imported first in the application
 * to ensure polyfills and StateMachine are loaded before any other code.
 */

// CRITICAL: Add SharedArrayBuffer polyfill for React Native
// The chum protocol in one.models tries to access globalThis.SharedArrayBuffer directly
// which throws ReferenceError in React Native. We need to provide a minimal polyfill
// to prevent the error, even though the actual functionality won't work.
if (typeof globalThis.SharedArrayBuffer === 'undefined') {
  console.log('[GlobalReferences] Adding SharedArrayBuffer polyfill for React Native compatibility');
  
  // Create a minimal SharedArrayBuffer polyfill that prevents ReferenceError
  // This is just to prevent the error - actual SharedArrayBuffer functionality won't work
  class SharedArrayBufferPolyfill {
    constructor(length: number) {
      // Return a regular ArrayBuffer instead
      return new ArrayBuffer(length) as any;
    }
  }
  
  // Add to globalThis to prevent ReferenceError
  (globalThis as any).SharedArrayBuffer = SharedArrayBufferPolyfill;
  
  console.log('[GlobalReferences] SharedArrayBuffer polyfill installed successfully');
}

// Direct imports to force eager loading
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { Model as ModelModule } from '@refinio/one.models/lib/models/Model.js';

/**
 * Global StateMachine reference to prevent circular dependencies
 * 
 * This ensures all modules use the same StateMachine instance and prevents
 * issues with modules importing StateMachine in different orders.
 */
export const GlobalStateMachine = StateMachine;

/**
 * Global OEvent reference for event handling
 */
export const GlobalOEvent = OEvent;

/**
 * Global Model reference for base model functionality
 */
export const GlobalModel = ModelModule;

/**
 * Utility function to get the global StateMachine instance
 * 
 * This is the recommended way to access StateMachine to ensure
 * consistent usage across the entire application.
 */
export function getStateMachine() {
  return StateMachine;
}

/**
 * Utility function to get the global OEvent class
 */
export function getOEvent() {
  return OEvent;
}

/**
 * Utility function to get the global Model class
 */
export function getModel() {
  return ModelModule;
}

console.log('[GlobalReferences] Loaded core references - StateMachine, OEvent, Model');
console.log('[GlobalReferences] Using one.core buffer system for proper Expo compatibility'); 
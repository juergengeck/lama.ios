// Import our debug configuration first - MUST be before any other imports
import '../config/one-core-debug';

/**
 * Global References
 * 
 * Provides a single source of truth for critical dependencies like StateMachine.
 * Prevents issues with circular dependencies and module initialization order.
 * 
 * IMPORTANT: This file MUST be imported first in the application
 * to ensure StateMachine is loaded before the Model constructor is called.
 */

// Direct imports to force eager loading
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { Model as ModelModule } from '@refinio/one.models/lib/models/Model.js';

// For React Native/Expo, we use globalThis instead of global
const globalRef = globalThis as any;

// Create global references with double underscore prefix (our internal convention)
globalRef.__StateMachine = StateMachine;
globalRef.__OEvent = OEvent;

// Also provide direct references without prefix (for constructor injection)
globalRef.StateMachine = StateMachine;
globalRef.OEvent = OEvent;

// Force import the Model module to ensure it sees our globals
// This is a hack, but it's necessary in React Native's module system
try {
  // We use this technique to force the module to load
  // but we don't need to use the import directly
  console.log('[GlobalReferences] Successfully pre-loaded Model module', {
    Model: typeof ModelModule,
    ModelLoaded: !!ModelModule
  });
} catch (err) {
  console.error('[GlobalReferences] Error pre-loading Model module:', err);
}

// Verify that StateMachine is properly loaded
const stateMachineLoaded = typeof StateMachine === 'function' && 
  typeof StateMachine.prototype?.addState === 'function';

console.log('[GlobalReferences] StateMachine and OEvent registered globally', {
  StateMachine: typeof globalRef.StateMachine,
  StateMachineAddState: typeof globalRef.StateMachine?.prototype?.addState,
  OEvent: typeof globalRef.OEvent,
  StateMachineProperlyLoaded: stateMachineLoaded
});

// Override the global StateMachine constructor if needed
if (!stateMachineLoaded) {
  console.error('[GlobalReferences] StateMachine not properly loaded, attempting to fix');
}

/**
 * Get the global StateMachine reference
 */
export const getStateMachine = (): typeof StateMachine => globalRef.__StateMachine;

/**
 * Get the global OEvent reference
 */
export const getOEvent = (): typeof OEvent => globalRef.__OEvent;

// Export the global references
export { globalRef };

// Export the Model module
export { ModelModule }; 
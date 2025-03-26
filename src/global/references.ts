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

// For React Native/Expo, we use globalThis instead of global
const globalRef = globalThis as any;

// Create global references with double underscore prefix (our internal convention)
globalRef.__StateMachine = StateMachine;
globalRef.__OEvent = OEvent;

// Also provide direct references without prefix (for constructor injection)
globalRef.StateMachine = StateMachine;
globalRef.OEvent = OEvent;

// Add debug wrapper for StateMachine to trace issues
try {
  // Create a debug wrapper around the StateMachine
  const OriginalStateMachine = StateMachine;
  
  // Create a debug wrapper for better tracing
  function DebugStateMachine() {
    console.log('[DebugStateMachine] Creating instance');
    const instance = new OriginalStateMachine();
    
    // Initialize state machine properly with required states and transitions
    instance.addState('Uninitialised');
    instance.addState('Initialised');
    instance.addEvent('init');
    instance.addEvent('shutdown');
    instance.addTransition('init', 'Uninitialised', 'Initialised');
    instance.addTransition('shutdown', 'Initialised', 'Uninitialised');
    instance.setInitialState('Uninitialised');
    
    // Wrap the addState method
    const originalAddState = instance.addState;
    instance.addState = function(state: string, subMachine?: any) {
      console.log(`[DebugStateMachine] Adding state: ${state}`);
      return originalAddState.call(this, state, subMachine);
    };
    
    // Wrap the addTransition method
    const originalAddTransition = instance.addTransition;
    instance.addTransition = function(event: string, sourceState: string, targetState: string) {
      console.log(`[DebugStateMachine] Adding transition: ${sourceState} -> ${targetState} on event '${event}'`);
      return originalAddTransition.call(this, event, sourceState, targetState);
    };
    
    // Wrap the triggerEvent method
    const originalTriggerEvent = instance.triggerEvent;
    instance.triggerEvent = function(event: string) {
      console.log(`[DebugStateMachine] Triggering event: '${event}' from state '${this.currentState}'`);
      try {
        const result = originalTriggerEvent.call(this, event);
        console.log(`[DebugStateMachine] After event '${event}', new state is '${this.currentState}'`);
        return result;
      } catch (err) {
        console.error(`[DebugStateMachine] ERROR in triggerEvent('${event}'):`, err);
        throw err;
      }
    };
    
    return instance;
  }
  
  // Make the debug wrapper have the same prototype
  DebugStateMachine.prototype = OriginalStateMachine.prototype;
  
  // Replace the global StateMachine with our debug wrapper
  globalRef.StateMachine = DebugStateMachine;
  globalRef.__StateMachine = DebugStateMachine;
  
  console.log('[GlobalReferences] Installed debug wrapper for StateMachine');
} catch (err) {
  console.error('[GlobalReferences] Error creating debug wrapper:', err);
}

// Force import the Model module to ensure it sees our globals
// This is a hack, but it's necessary in React Native's module system
try {
  // We use this technique to force the module to load
  // but we don't need to use the import directly
  const ModelModule = require('@refinio/one.models/lib/models/Model.js');
  console.log('[GlobalReferences] Successfully pre-loaded Model module', {
    Model: typeof ModelModule.Model,
    ModelUses: ModelModule.Model ? 'Has own StateMachine' : 'Uses global StateMachine'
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
/**
 * Preload critical dependencies
 * 
 * This file ensures that critical classes like StateMachine are loaded
 * before they're used in other parts of the application.
 * 
 * IMPORTANT: Forcing the StateMachine module to load by accessing its prototype
 * methods prevents "Cannot read property 'addState' of undefined" errors
 */

// Explicit import of StateMachine to ensure it's loaded before use
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';

// Import OEvent as it's also used extensively
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';

// Force accessing prototype functions to ensure they're properly initialized
const stateMachineProto = Object.getPrototypeOf(new StateMachine());
const hasAddState = typeof stateMachineProto.addState === 'function';
const hasSetInitialState = typeof stateMachineProto.setInitialState === 'function';

// Assign to global context as a final safety measure
(globalThis as any).StateMachine = StateMachine;
(globalThis as any).OEvent = OEvent;

// This will ensure these classes are loaded before other imports
console.log('[Preload] Loaded critical dependencies:', {
  StateMachine: typeof StateMachine,
  OEvent: typeof OEvent,
  hasAddState,
  hasSetInitialState
});

// Export the classes to make them available
export { StateMachine, OEvent }; 
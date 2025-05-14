/**
 * @refinio/UDPModule main entry point
 * 
 * This file exports the native UDP module for use in the application.
 */

import UDPModule from './js/NativeUdpModule';

// Log whether the module was found
if (UDPModule) {
  console.log('[UDPModule] Native module successfully loaded');
} else {
  console.error('[UDPModule] Native module not found');
}

export default UDPModule;

// Also export the TypeScript types
export * from './js/NativeUdpModule'; 
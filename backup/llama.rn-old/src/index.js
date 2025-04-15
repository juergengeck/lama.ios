/**
 * @author REFINIO GmbH
 * @copyright REFINIO GmbH 2024
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 *
 * Bridge module for llama-rn
 *
 * This module serves as a bridge between the native implementation and the JavaScript interface.
 * It re-exports the native module methods to make them available for importing.
 */

import { NativeModules, Platform } from 'react-native';

const LINKING_ERROR =
  `The package 'llama-rn' doesn't seem to be linked. Make sure: \n\n` +
  Platform.select({ ios: "- You have run 'pod install'\n", default: '' }) +
  '- You rebuilt the app after installing the package\n' +
  '- You are not using Expo Go\n';

// Get the native module implementation
const RNLlama = NativeModules.RNLlama
  ? NativeModules.RNLlama
  : new Proxy(
      {},
      {
        get() {
          throw new Error(LINKING_ERROR);
        },
      }
    );

// Export the native module directly
export default RNLlama; 
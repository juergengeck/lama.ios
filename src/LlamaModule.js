import { NativeModules, Platform } from 'react-native';

const { LlamaModule } = NativeModules;

export default {
  /**
   * Example method that calls the native module
   * @param {string} name - Name to greet
   * @returns {Promise<string>} - Promise resolving to the greeting
   */
  sayHello: (name) => {
    // On iOS, call the native module
    if (Platform.OS === 'ios' && LlamaModule) {
      return LlamaModule.sayHello(name);
    }
    
    // Fallback for Android or when module is not available
    return Promise.resolve(`Hello, ${name}! (JavaScript implementation)`);
  }
}; 
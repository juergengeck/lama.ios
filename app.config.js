const withUDPModule = require('./udp-module-plugin');
const withUDPDirectModule = require('./udp-direct-module-plugin');
const withLlamaRNModule = require('./llama-module-plugin');

// Export a function that receives the config from Expo
module.exports = function({ config }) {
  // Apply the UDPModule plugin to the config
  let updatedConfig = withUDPModule(config);
  
  // Then apply the UDPDirectModule plugin
  updatedConfig = withUDPDirectModule(updatedConfig);
  
  // Apply the LlamaRN plugin
  updatedConfig = withLlamaRNModule(updatedConfig);
  
  // Add camera plugin
  if (!updatedConfig.plugins) {
    updatedConfig.plugins = [];
  }
  
  // Make sure we don't add the plugin twice
  if (!updatedConfig.plugins.includes('expo-camera')) {
    updatedConfig.plugins.push('expo-camera');
  }
  
  return updatedConfig;
}; 
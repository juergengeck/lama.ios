const withUDPModule = require('./udp-module-plugin');

// Export a function that receives the config from Expo
module.exports = function({ config }) {
  // Apply the UDPModule plugin to the config
  return withUDPModule(config);
}; 
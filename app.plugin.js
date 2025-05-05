// @ts-check

const { withPlugins } = require("expo/config-plugins");
const withLlamaRnFix = require('./ios-custom-modules/llama-rn-plugin');
const withLlamaFix = require('./plugins/withLlamaFix');

/** @type {import('expo/config-plugins').ConfigPlugin} */
const config = (config) => {
  return withPlugins(config, [
    // First apply our llama-rn fix to remove tvOS directories
    withLlamaRnFix,
    
    // Apply withLlamaFix plugin to fix header issues
    withLlamaFix,
    
    // Then apply any other plugins
    // ... existing code ...
  ]);
};

module.exports = config; 
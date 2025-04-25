// @ts-check

const { withPlugins } = require("expo/config-plugins");
const withLlamaRnFix = require('./ios-custom-modules/llama-rn-plugin');

/** @type {import('expo/config-plugins').ConfigPlugin} */
const config = (config) => {
  return withPlugins(config, [
    // First apply our llama-rn fix to remove tvOS directories
    withLlamaRnFix,
    
    // Then apply any other plugins
    // ... existing code ...
  ]);
};

module.exports = config; 
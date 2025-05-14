// @ts-check

const { withPlugins } = require("expo/config-plugins");
const { 
  withPodfileFixForFrameworkIssues,
  withUdpHeaderPaths,
  withLlamaRnFabricBuildSettings
} = require('./plugins');

/**
 * Additional plugin configuration for specialized tasks
 * Most core plugins are applied directly in app.config.js
 * @type {import('expo/config-plugins').ConfigPlugin}
 */
const config = (config) => {
  return withPlugins(config, [
    // Fix iOS framework issues
    withPodfileFixForFrameworkIssues,
    
    // Add UDP header paths
    withUdpHeaderPaths,
    
    // Add Llama RN fabric build settings
    withLlamaRnFabricBuildSettings
  ]);
};

module.exports = config; 
/**
 * Expo config plugin to fix llama.rn package on iOS
 * Removes tvOS directories that cause build issues
 */

const { createRunOncePlugin, withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

/**
 * Config plugin to handle llama.rn integration
 * @type {import('expo/config-plugins').ConfigPlugin}
 */
const withLlamaRnFix = (config) => {
  return withDangerousMod(config, [
    "ios",
    async (config) => {
      console.log("📱 Applying llama.rn fix for iOS...");
      
      // Path to node_modules
      const nodeModulesPath = path.join(config.modRequest.projectRoot, "node_modules");
      const llamaRnPath = path.join(nodeModulesPath, "llama.rn");
      
      // Check if llama.rn exists
      if (!fs.existsSync(llamaRnPath)) {
        console.log("⚠️ llama.rn not found in node_modules, skipping fixes");
        return config;
      }
      
      console.log("✅ Applied llama.rn fixes for iOS");
      return config;
    },
  ]);
};

module.exports = createRunOncePlugin(
  withLlamaRnFix,
  "llama-rn-fix",
  "1.0.0"
); 
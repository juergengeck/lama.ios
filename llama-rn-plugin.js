/**
 * Custom Expo plugin for llama.rn configuration
 * This plugin ensures llama.rn is completely disabled in favor of our custom LlamaRNModule
 */

// Track if we've already run once in this process
let hasRun = false;

// Find and modify expo-build-properties to remove llama.rn references
const modifyExtraPods = (config) => {
  if (!config.plugins) return config;
  
  for (let i = 0; i < config.plugins.length; i++) {
    const plugin = config.plugins[i];
    
    // Handle both array format [name, options] and string format
    if (Array.isArray(plugin) && plugin[0] === 'expo-build-properties' && plugin[1]?.ios?.extraPods) {
      // Skip verbose logging on repeat runs
      if (!hasRun) {
        console.log('[llama-rn-plugin] Cleaning llama.rn from expo-build-properties extraPods');
      }
      
      // Process extraPods to remove any llama-rn entries
      if (typeof plugin[1].ios.extraPods === 'string') {
        try {
          // Parse the JSON string
          const extraPods = JSON.parse(plugin[1].ios.extraPods);
          // Filter out llama-rn entries
          const filteredPods = extraPods.filter(pod => pod.name !== 'llama-rn');
          // Stringify back to JSON
          plugin[1].ios.extraPods = JSON.stringify(filteredPods);
        } catch (error) {
          if (!hasRun) {
            console.warn('[llama-rn-plugin] Error processing extraPods JSON string:', error);
          }
        }
      } else if (Array.isArray(plugin[1].ios.extraPods)) {
        // Direct array filtering
        plugin[1].ios.extraPods = plugin[1].ios.extraPods.filter(pod => pod.name !== 'llama-rn');
      }
    }
  }
  
  return config;
};

// Main plugin function 
const withLlamaRn = (config) => {
  // Only show main message once
  if (!hasRun) {
    console.log('[llama-rn-plugin] Disabling llama.rn for custom LlamaRNModule');
    hasRun = true;
  }
  
  // Apply all our modifications
  config = modifyExtraPods(config);
  
  // Add ios.excludedModules if it doesn't exist
  if (!config.ios) config.ios = {};
  if (!config.ios.excludedModules) config.ios.excludedModules = [];
  
  // Ensure llama.rn is excluded
  if (!config.ios.excludedModules.includes('llama.rn')) {
    config.ios.excludedModules.push('llama.rn');
  }
  
  return config;
};

module.exports = withLlamaRn; 
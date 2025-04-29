# Expo Config Plugins

This directory contains custom Expo Config Plugins used to enhance and fix various aspects of the application build process.

## Available Plugins

### withLlamaFix.js

A plugin that resolves common build issues with the llama.rn package:
- Fixes duplicate header file errors during iOS builds
- Adds necessary React header search paths
- Ensures compatibility across local development and EAS builds

See [llama.rn.md](./llama.rn.md) for detailed documentation about llama.rn integration.

### withBarcodeScannerFix.js

A plugin that resolves header issues with the expo-barcode-scanner module:
- Fixes the missing `ExpoModulesCore/EXBarcodeScannerInterface.h` error
- Adds necessary header search paths to locate ExpoModulesCore headers
- Works with both expo-barcode-scanner and EXBarCodeScanner target names

See [barcode-scanner.md](./barcode-scanner.md) for detailed documentation about expo-barcode-scanner integration.

## Using Plugins

Plugins in this directory are automatically applied during the build process as they are included in the `plugins` array in `app.json`.

## Creating New Plugins

To create a new plugin:

1. Create a new JavaScript file in this directory
2. Export a function that accepts and returns a modified Expo config object
3. Add the plugin to the `plugins` array in `app.json`

Example:

```javascript
// plugins/withMyFix.js
const { withDangerousMod } = require('@expo/config-plugins');

const withMyFix = (config) => {
  return withDangerousMod(config, [
    'ios',
    async (config) => {
      // Modify the iOS project here
      return config;
    },
  ]);
};

module.exports = withMyFix;
```

Then in app.json:

```json
{
  "expo": {
    "plugins": [
      // ... other plugins
      "./plugins/withMyFix.js"
    ]
  }
}
``` 
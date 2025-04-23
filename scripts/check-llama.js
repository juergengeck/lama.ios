#!/usr/bin/env node

/**
 * Script to check llama.rn native module status
 * To run: node scripts/check-llama.js
 */

// Since we can't use React Native imports directly in Node.js,
// this script simply outputs instructions for debugging

console.log('\n=== Llama.rn Module Troubleshooting Guide ===\n');

console.log('1. Check native module installation:');
console.log('   • Verify that llama.rn is properly installed in package.json');
console.log('   • Run "npm list llama.rn" to check the installed version');

console.log('\n2. Check native module linking:');
console.log('   • For iOS: Check that the framework is correctly linked in Xcode');
console.log('   • For Android: Check that the module is properly referenced in settings.gradle and MainApplication.java');

console.log('\n3. Check module import in your app:');
console.log('   • Modify src/utils/llama.js to include detailed logging:');
console.log(`
// Add this to the top of src/utils/llama.js
import { NativeModules } from 'react-native';
console.log('Available native modules:', Object.keys(NativeModules).join(', '));

// Add this to your import section
try {
  const rawModule = require('llama.rn');
  console.log('Raw module type:', typeof rawModule);
  console.log('Module keys:', Object.keys(rawModule));
  
  if (rawModule.default) {
    console.log('Default export keys:', Object.keys(rawModule.default));
  }
  
  // Try both styles of import
  LlamaRN = rawModule.default || rawModule;
} catch (error) {
  console.error('Import error details:', error);
}
`);

console.log('\n4. Use the LlamaDiagnostics component:');
console.log('   • Add <LlamaDiagnostics /> to your app to see detailed diagnostics');
console.log('   • Check the logs for error messages');

console.log('\n5. Common issues:');
console.log('   • Module structure changed between versions - check if you need to access methods differently');
console.log('   • Native module not properly linked - reinstall and relink');
console.log('   • If using Expo, ensure the module is compatible with Expo');

console.log('\n6. If all else fails:');
console.log('   • Add a patch for llama.rn in your package.json patch-package section');
console.log('   • Consider downgrading to a known working version');
console.log('   • Check the GitHub repo issues for similar problems');

console.log('\nGood luck debugging!\n'); 
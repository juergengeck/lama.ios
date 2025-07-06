// Import one.core expo platform and feature detection - includes comprehensive SharedArrayBuffer polyfills
console.log('🚀 Loading one.core expo platform with feature detection...');

// Load feature detection first (includes comprehensive polyfills with logging)
import '@refinio/one.core/lib/util/feature-detection';

// Load expo platform (includes additional expo-specific polyfills)
import '@refinio/one.core/lib/system/load-expo';

console.log('✅ one.core platform and feature detection loaded successfully');

// Import expo-router entry point
console.log('📦 Loading expo-router...');
import 'expo-router/entry'; 
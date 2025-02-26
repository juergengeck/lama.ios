// Import load-expo.js first to initialize platform
import '@refinio/one.core/lib/system/load-expo';

// Initialize platform-specific code
import './src/platform';

import { registerRootComponent } from 'expo';
import App from './App';

// Register the root component
registerRootComponent(App);

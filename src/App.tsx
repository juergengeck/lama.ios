/**
 * App entry point with Expo Router
 */

// CRITICAL: Import message bus configuration FIRST before any other imports
import './utils/message-bus.js';

import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

// ... existing code ... 
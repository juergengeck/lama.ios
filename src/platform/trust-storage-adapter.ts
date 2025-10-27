/**
 * React Native AsyncStorage adapter for trust.core
 *
 * Provides platform-specific persistence for trust relationships
 * using React Native's AsyncStorage API.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TrustStorageAdapter } from '@trust/core/types/trust-types.js';

/**
 * AsyncStorage implementation of TrustStorageAdapter
 *
 * Uses @react-native-async-storage/async-storage for persistence.
 */
export const asyncStorageTrustAdapter: TrustStorageAdapter = {
    async getItem(key: string): Promise<string | null> {
        try {
            return await AsyncStorage.getItem(key);
        } catch (error) {
            console.error('[AsyncStorageTrustAdapter] Error getting item:', error);
            return null;
        }
    },

    async setItem(key: string, value: string): Promise<void> {
        try {
            await AsyncStorage.setItem(key, value);
        } catch (error) {
            console.error('[AsyncStorageTrustAdapter] Error setting item:', error);
            throw error;
        }
    },

    async removeItem(key: string): Promise<void> {
        try {
            await AsyncStorage.removeItem(key);
        } catch (error) {
            console.error('[AsyncStorageTrustAdapter] Error removing item:', error);
            throw error;
        }
    }
};

/**
 * ChumTestService - Test service to verify CHUM module loading
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { DeviceEventEmitter } from 'react-native';

export class ChumTestService {
  public static async testChumImport(): Promise<void> {
    console.log('[ChumTestService] 🧪 Testing CHUM module import...');
    
    try {
      // Test 0: Check if DeviceEventEmitter is available (this might be causing the addListener undefined error)
      console.log('[ChumTestService] 🧪 Step 0: Checking DeviceEventEmitter availability...');
      if (DeviceEventEmitter) {
        console.log('[ChumTestService] ✅ Step 0: DeviceEventEmitter is available');
        console.log('[ChumTestService] 🔍 DeviceEventEmitter type:', typeof DeviceEventEmitter);
        console.log('[ChumTestService] 🔍 DeviceEventEmitter.addListener type:', typeof DeviceEventEmitter?.addListener);
      } else {
        console.error('[ChumTestService] ❌ Step 0: DeviceEventEmitter is NOT available');
      }
      
      // Test 1: Try to import the chum-sync module
      console.log('[ChumTestService] 🧪 Step 1: Importing chum-sync module...');
      const chumSyncModule = await import('@refinio/one.core/lib/chum-sync.js');
      console.log('[ChumTestService] ✅ Step 1: chum-sync module imported successfully');
      console.log('[ChumTestService] 🔍 Module keys:', Object.keys(chumSyncModule));
      console.log('[ChumTestService] 🔍 createChum function type:', typeof chumSyncModule.createChum);
      
      // Test 2: Verify createChum function exists and is callable
      console.log('[ChumTestService] 🧪 Step 2: Checking createChum function...');
      
      if (typeof chumSyncModule.createChum === 'function') {
        console.log('[ChumTestService] ✅ Step 2: createChum function found as named export');
        console.log('[ChumTestService] 🔍 createChum type:', typeof chumSyncModule.createChum);
      } else {
        console.error('[ChumTestService] ❌ Step 2: createChum function NOT found or not a function');
        throw new Error('createChum is not a function');
      }
      
      // Test 3: Try calling createChum function (should work but fail gracefully with no connection)
      console.log('[ChumTestService] 🧪 Step 3: Testing createChum function call...');
      try {
        // This should work but fail gracefully since we don't have a real connection
        // Note: createChum expects a ChumSyncOptions object
        const result = chumSyncModule.createChum({ 
          connection: null as any, // This will cause it to fail but tests the function call
          localPersonId: 'dummy-person-id' as SHA256IdHash<Person>,
          remotePersonId: 'dummy-person-id' as SHA256IdHash<Person>,
          chumName: 'test-chum',
          localInstanceName: 'test-local',
          remoteInstanceName: 'test-remote'
        });
        console.log('[ChumTestService] 🔍 createChum call result type:', typeof result);
        console.log('[ChumTestService] 🔍 createChum result keys:', result ? Object.keys(result) : 'null');
      } catch (error) {
        console.log('[ChumTestService] 🔍 createChum call failed as expected (due to null connection):', (error as Error).message);
      }
      
      console.log('[ChumTestService] ✅ CHUM module test completed successfully');
      
    } catch (error) {
      console.error('[ChumTestService] ❌ CHUM module test failed:', error);
      throw error;
    }
  }
} 
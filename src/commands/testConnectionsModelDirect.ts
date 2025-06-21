/**
 * Test Command: Direct ConnectionsModel Integration (Task 162)
 * 
 * This command enables test mode to validate that one.models ConnectionsModel
 * can work directly in the Expo environment without our custom transport stack.
 * 
 * Usage: Call this before app initialization to enable test mode
 */

import { getAppModelInstance } from '../models/AppModel';

export async function testConnectionsModelDirect(): Promise<void> {
    console.log('🧪 [Test Command] Enabling direct ConnectionsModel integration test (Task 162)');
    
    const appModel = getAppModelInstance();
    if (!appModel) {
        console.error('❌ [Test Command] AppModel not available');
        return;
    }
    
    // Enable test mode BEFORE initialization
    appModel.setTestDirectConnectionsModel(true);
    
    console.log('✅ [Test Command] Direct ConnectionsModel test mode enabled');
    console.log('   Next app initialization will use standard one.models ConnectionsModel');
    console.log('   instead of our custom transport stack');
}

/**
 * Disable the test mode and return to standard transport stack
 */
export async function disableConnectionsModelTest(): Promise<void> {
    console.log('🔄 [Test Command] Disabling direct ConnectionsModel test mode');
    
    const appModel = getAppModelInstance();
    if (!appModel) {
        console.error('❌ [Test Command] AppModel not available');
        return;
    }
    
    appModel.setTestDirectConnectionsModel(false);
    console.log('✅ [Test Command] Test mode disabled - will use standard transport stack');
} 
#!/usr/bin/env node

/**
 * ConnectionsModel Configuration Issue Test
 * Reproduce the establishOutgoingConnections configuration problem
 */

console.log('🧪 CONNECTIONS MODEL CONFIG ISSUE TEST');
console.log('======================================');
console.log('');

async function testConnectionsModelConfig() {
    console.log('📋 REPRODUCING THE ISSUE:');
    console.log('   - We set establishOutgoingConnections: false');
    console.log('   - ConnectionsModel logs show establishOutgoingConnections: true');
    console.log('   - Need to find where this override happens');
    console.log('');

    try {
        // Step 1: Import required modules
        console.log('🔍 STEP 1: Importing modules...');
        const { AppModel } = require('./src/models/AppModel');
        const LeuteModel = require('./node_modules/@refinio/one.models/lib/models/Leute/LeuteModel.js');
        const ChannelManager = require('./node_modules/@refinio/one.models/lib/models/ChannelManager.js');
        console.log('   ✅ Modules imported successfully');

        // Step 2: Create minimal setup
        console.log('');
        console.log('🔍 STEP 2: Creating minimal setup...');
        
        // Mock LeuteModel and ChannelManager for testing
        const mockLeuteModel = {
            // Add minimal properties needed by ConnectionsModel
            state: { currentState: 'Initialised' },
            trust: { trustMap: new Map() }
        };
        
        const mockChannelManager = {
            state: { currentState: 'Initialised' }
        };

        console.log('   ✅ Mock objects created');

        // Step 3: Create AppModel
        console.log('');
        console.log('🔍 STEP 3: Creating AppModel...');
        const appModel = new AppModel(
            'wss://comm10.dev.refinio.one',
            mockLeuteModel,
            mockChannelManager
        );
        console.log('   ✅ AppModel created');

        // Step 4: Initialize AppModel and watch for ConnectionsModel config logs
        console.log('');
        console.log('🔍 STEP 4: Initializing AppModel (this should trigger ConnectionsModel creation)...');
        console.log('   📺 WATCHING FOR CONFIGURATION LOGS...');
        console.log('');
        
        const result = await appModel.init();
        
        console.log('');
        console.log('🔍 STEP 5: Checking final state...');
        console.log('   AppModel init result:', result);
        console.log('   AppModel state:', appModel.currentState);
        
        // Try to access the ConnectionsModel configuration
        const connectionsModel = appModel.connections;
        if (connectionsModel && connectionsModel.config) {
            console.log('');
            console.log('🔍 STEP 6: Final ConnectionsModel configuration:');
            console.log('   establishOutgoingConnections:', connectionsModel.config.establishOutgoingConnections);
            console.log('   Full config:', JSON.stringify(connectionsModel.config, null, 2));
            
            if (connectionsModel.config.establishOutgoingConnections === true) {
                console.log('');
                console.log('❌ ISSUE REPRODUCED: establishOutgoingConnections is true instead of false!');
            } else {
                console.log('');
                console.log('✅ NO ISSUE: establishOutgoingConnections is correctly false');
            }
        } else {
            console.log('   ❌ Could not access ConnectionsModel configuration');
        }

    } catch (error) {
        console.log('');
        console.log('❌ ERROR during test:', error.message);
        console.log('   Stack:', error.stack);
    }
}

// Run the test
testConnectionsModelConfig().then(() => {
    console.log('');
    console.log('✅ TEST COMPLETE');
    process.exit(0);
}).catch((error) => {
    console.log('');
    console.log('❌ TEST FAILED:', error.message);
    process.exit(1);
}); 
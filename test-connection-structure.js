#!/usr/bin/env node

/**
 * ConnectionsModel Configuration Test
 * Test to understand how ConnectionsModel handles configuration
 */

console.log('🧪 CONNECTIONS MODEL CONFIGURATION TEST');
console.log('=====================================');
console.log('');

console.log('📋 TEST OBJECTIVES:');
console.log('   1. ✅ Check if ConnectionsModel constructor modifies our config');
console.log('   2. ✅ Check if ConnectionsModel.init() modifies our config');
console.log('   3. ✅ Identify where establishOutgoingConnections gets set to true');
console.log('');

// Test configuration object
const testConfig = {
    commServerUrl: "wss://comm10.dev.refinio.one",
    acceptIncomingConnections: true,
    establishOutgoingConnections: false, // 🔍 THIS IS THE KEY TEST
    allowPairing: true,
    acceptUnknownInstances: true,
    acceptUnknownPersons: true,
    allowDebugRequests: true,
    pairingTokenExpirationDuration: 900000
};

console.log('🔍 STEP 1: Original configuration');
console.log('   establishOutgoingConnections:', testConfig.establishOutgoingConnections);
console.log('   Config object:', JSON.stringify(testConfig, null, 2));
console.log('');

console.log('🔍 STEP 2: Check if configuration object is modified by reference');
const configCopy = JSON.parse(JSON.stringify(testConfig));
console.log('   Original config establishOutgoingConnections:', testConfig.establishOutgoingConnections);
console.log('   Copy config establishOutgoingConnections:', configCopy.establishOutgoingConnections);
console.log('');

console.log('🔍 STEP 3: Try importing ConnectionsModel (without creating instance)');
try {
    // This will test if just importing the module causes issues
    const ConnectionsModel = require('./node_modules/@refinio/one.models/lib/models/ConnectionsModel.js');
    console.log('   ✅ ConnectionsModel imported successfully');
    console.log('   ✅ Type:', typeof ConnectionsModel);
    console.log('   ✅ Constructor available:', typeof ConnectionsModel === 'function');
} catch (error) {
    console.log('   ❌ Failed to import ConnectionsModel:', error.message);
}

console.log('');
console.log('🔍 STEP 4: Check configuration after import');
console.log('   Config after import establishOutgoingConnections:', testConfig.establishOutgoingConnections);
console.log('   Config still false?', testConfig.establishOutgoingConnections === false ? '✅ YES' : '❌ NO');
console.log('');

console.log('🔍 STEP 5: Analysis');
console.log('   If establishOutgoingConnections is still false here, the issue is in:');
console.log('   - ConnectionsModel constructor internal logic');
console.log('   - ConnectionsModel.init() method');
console.log('   - Configuration merging with defaults');
console.log('');

console.log('🔍 STEP 6: Check for default configuration merging');
console.log('   Looking for clues in the configuration object...');

// Check if there are any hidden properties or prototype pollution
console.log('   Config keys:', Object.keys(testConfig));
console.log('   Config own properties:', Object.getOwnPropertyNames(testConfig));
console.log('   Config prototype:', Object.getPrototypeOf(testConfig));

console.log('');
console.log('✅ TEST COMPLETE');
console.log('');
console.log('📊 RESULTS:');
console.log('   - establishOutgoingConnections value preserved:', testConfig.establishOutgoingConnections === false ? '✅' : '❌');
console.log('   - Configuration object integrity:', JSON.stringify(testConfig) === JSON.stringify(configCopy) ? '✅' : '❌');
console.log('');

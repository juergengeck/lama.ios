/**
 * Handover Debug Script
 * 
 * This script monitors the complete handover protocol to identify where the process fails:
 * 1. Spare connection registration
 * 2. Communication request processing
 * 3. Handover message delivery
 * 4. Connection activation
 */

// Use the actual TypeScript source since this is a development script
const path = require('path');
require('ts-node/register');
const { AppModel } = require('./src/models/AppModel.ts');

async function debugHandoverProtocol() {
  console.log('🔍 [HANDOVER_DEBUG] Starting comprehensive handover protocol debugging...\n');

  try {
    // Initialize AppModel
    console.log('📱 [HANDOVER_DEBUG] Initializing AppModel...');
    const appModel = AppModel.getInstance();
    await appModel.init();
    console.log('✅ [HANDOVER_DEBUG] AppModel initialized\n');

    // Get TransportManager and ConnectionsModel
    const transportManager = appModel.getTransportManager();
    if (!transportManager) {
      throw new Error('TransportManager not available');
    }

    const connectionsModel = transportManager.getConnectionsModel();
    if (!connectionsModel) {
      throw new Error('ConnectionsModel not available');
    }

    console.log('🔌 [HANDOVER_DEBUG] Got ConnectionsModel and TransportManager\n');

    // PHASE 1: Check spare connections status
    console.log('📊 [HANDOVER_DEBUG] === PHASE 1: SPARE CONNECTIONS STATUS ===');
    
    const connectionInfo = connectionsModel.connectionsInfo();
    console.log(`🔗 [HANDOVER_DEBUG] Total connections: ${connectionInfo.length}`);
    
    connectionInfo.forEach((conn, index) => {
      console.log(`🔗 [HANDOVER_DEBUG] Connection ${index + 1}:`);
      console.log(`   - ID: ${conn.connectionId}`);
      console.log(`   - Type: ${conn.type}`);
      console.log(`   - State: ${conn.state || 'unknown'}`);
      console.log(`   - Remote: ${conn.remotePersonId || 'unknown'}`);
    });
    console.log('');

    // PHASE 2: Create invitation and analyze public key
    console.log('🎫 [HANDOVER_DEBUG] === PHASE 2: INVITATION CREATION ===');
    
    const invitation = await transportManager.createInvitation();
    console.log('🎫 [HANDOVER_DEBUG] Created invitation:');
    console.log(`   - Token: ${invitation.token}`);
    console.log(`   - PublicKey: ${invitation.publicKey}`);
    console.log(`   - URL: ${invitation.url}`);
    console.log('');

    // PHASE 3: Monitor ConnectionsModel events for handover activity
    console.log('👂 [HANDOVER_DEBUG] === PHASE 3: MONITORING EVENTS ===');
    
    // Monitor connection changes
    let connectionChangeCount = 0;
    connectionsModel.onConnectionsChange.listen(() => {
      connectionChangeCount++;
      console.log(`📡 [HANDOVER_DEBUG] Connection change event #${connectionChangeCount}`);
      
      const updatedInfo = connectionsModel.connectionsInfo();
      console.log(`🔗 [HANDOVER_DEBUG] Updated connection count: ${updatedInfo.length}`);
    });

    // Monitor protocol start events (for pairing/chum)
    connectionsModel.onProtocolStart.listen((
      initiatedLocally,
      localPersonId,
      localInstanceId,
      remotePersonId,
      remoteInstanceId,
      protocol
    ) => {
      console.log(`🎯 [HANDOVER_DEBUG] Protocol started: ${protocol}`);
      console.log(`   - Initiated locally: ${initiatedLocally}`);
      console.log(`   - Local person: ${localPersonId}`);
      console.log(`   - Remote person: ${remotePersonId}`);
      console.log(`   - Protocol: ${protocol}`);
    });

    // PHASE 4: Instructions for manual testing
    console.log('📋 [HANDOVER_DEBUG] === PHASE 4: MANUAL TESTING INSTRUCTIONS ===');
    console.log('');
    console.log('🎯 [HANDOVER_DEBUG] NEXT STEPS:');
    console.log('1. Copy this invitation URL to edda.one:');
    console.log(`   ${invitation.url.replace(/^https:\/\/[^\/]+/, 'https://edda.one')}`);
    console.log('');
    console.log('2. Watch for these events in the logs:');
    console.log('   ⏱️  "Step 5: Wait for connection_handover message"');
    console.log('   📨 "Received connection_handover message"');
    console.log('   📡 "Connection change event"');
    console.log('   🎯 "Protocol started: pairing"');
    console.log('');
    console.log('3. If you see "Handover timeout" after 10 seconds:');
    console.log('   - edda.one is NOT sending communication_request');
    console.log('   - Check edda.one console for errors');
    console.log('   - Verify invitation format matches edda.one expectations');
    console.log('');
    console.log('4. If handover succeeds but no pairing protocol:');
    console.log('   - Check route groups configuration');
    console.log('   - Verify LeuteAccessRightsManager is listening');
    console.log('');

    // PHASE 5: Wait and monitor for activity
    console.log('⏳ [HANDOVER_DEBUG] === PHASE 5: MONITORING FOR 60 SECONDS ===');
    console.log('🔍 [HANDOVER_DEBUG] Paste the invitation into edda.one now...\n');

    let monitoringTime = 0;
    const monitorInterval = setInterval(() => {
      monitoringTime += 5;
      
      if (monitoringTime % 15 === 0) {
        const currentInfo = connectionsModel.connectionsInfo();
        console.log(`⏰ [HANDOVER_DEBUG] ${monitoringTime}s - Active connections: ${currentInfo.length}`);
      }
      
      if (monitoringTime >= 60) {
        clearInterval(monitorInterval);
        console.log('\n🏁 [HANDOVER_DEBUG] Monitoring complete.');
        console.log(`📊 [HANDOVER_DEBUG] Total connection change events: ${connectionChangeCount}`);
        
        const finalInfo = connectionsModel.connectionsInfo();
        console.log(`🔗 [HANDOVER_DEBUG] Final connection count: ${finalInfo.length}`);
        
        if (connectionChangeCount === 0) {
          console.log('❌ [HANDOVER_DEBUG] NO connection changes detected - handover likely failed');
          console.log('💡 [HANDOVER_DEBUG] Check if edda.one is sending communication_request');
        } else {
          console.log('✅ [HANDOVER_DEBUG] Connection changes detected - handover may have worked');
        }
        
        process.exit(0);
      }
    }, 5000);

  } catch (error) {
    console.error('❌ [HANDOVER_DEBUG] Error during debugging:', error);
    process.exit(1);
  }
}

// Handle cleanup
process.on('SIGINT', () => {
  console.log('\n🛑 [HANDOVER_DEBUG] Interrupted by user');
  process.exit(0);
});

// Run the debug script
debugHandoverProtocol().catch(error => {
  console.error('💥 [HANDOVER_DEBUG] Fatal error:', error);
  process.exit(1);
}); 
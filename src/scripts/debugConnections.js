/**
 * Debug script to diagnose connection display issues
 * 
 * This script helps identify why the UI shows "No connections established"
 * when network connections are working properly.
 */

import { ModelService } from '../services/ModelService.js';
import { SomeoneManagementService } from '../services/SomeoneManagementService.js';

export async function debugConnectionsIssue() {
  console.log('🔍 DEBUGGING CONNECTIONS DISPLAY ISSUE');
  console.log('=' .repeat(60));
  
  try {
    // Get AppModel instance
    const appModel = ModelService.getModel();
    if (!appModel) {
      console.error('❌ AppModel not available from ModelService');
      return;
    }
    
    console.log('✅ AppModel available');
    
    // Check LeuteModel state
    const leuteModel = appModel.leuteModel;
    if (!leuteModel) {
      console.error('❌ LeuteModel not available');
      return;
    }
    
    console.log('✅ LeuteModel available');
    console.log(`📊 LeuteModel state: ${leuteModel.state?.currentState || 'unknown'}`);
    
    // Check if LeuteModel is initialized
    if (leuteModel.state?.currentState !== 'Initialised') {
      console.error('❌ LeuteModel not initialized');
      return;
    }
    
    console.log('✅ LeuteModel is initialized');
    
    // Get current user info
    console.log('\n🔍 CHECKING CURRENT USER');
    console.log('-'.repeat(40));
    
    try {
      const me = await leuteModel.me();
      if (me) {
        const myIdentity = await leuteModel.myMainIdentity();
        console.log(`✅ Current user Person ID: ${myIdentity.toString().slice(0, 16)}...`);
      } else {
        console.error('❌ Cannot get current user');
      }
    } catch (error) {
      console.error('❌ Error getting current user:', error.message);
    }
    
    // Check contacts using leuteModel.others()
    console.log('\n🔍 CHECKING CONTACTS VIA leuteModel.others()');
    console.log('-'.repeat(40));
    
    try {
      const others = await leuteModel.others();
      console.log(`📊 leuteModel.others() returned: ${others.length} Someone objects`);
      
      if (others.length === 0) {
        console.warn('⚠️  No Someone objects found - this explains the "No connections established" message');
      } else {
        console.log('✅ Someone objects found:');
        for (let i = 0; i < others.length; i++) {
          const someone = others[i];
          try {
            const personId = await someone.mainIdentity();
            const profile = await someone.mainProfile();
            const displayName = profile?.personDescriptions?.[0]?.name || 'Unknown';
            console.log(`  ${i + 1}. Someone ${someone.idHash.slice(0, 16)}... → Person ${personId.toString().slice(0, 16)}... (${displayName})`);
          } catch (error) {
            console.warn(`  ${i + 1}. Someone ${someone.idHash.slice(0, 16)}... → Error: ${error.message}`);
          }
        }
      }
    } catch (error) {
      console.error('❌ Error calling leuteModel.others():', error.message);
    }
    
    // Check raw connections
    console.log('\n🔍 CHECKING RAW NETWORK CONNECTIONS');
    console.log('-'.repeat(40));
    
    try {
      if (appModel.connections) {
        const connectionMap = await appModel.connections.getConnectionMap();
        console.log(`📊 Raw connection map size: ${connectionMap.size}`);
        
        if (connectionMap.size > 0) {
          console.log('✅ Raw connections found:');
          let connectionCount = 0;
          for (const [personId, connections] of connectionMap.entries()) {
            connectionCount++;
            const activeConnections = connections.filter(c => c.isConnected).length;
            console.log(`  ${connectionCount}. Person ${personId.toString().slice(0, 16)}... → ${activeConnections}/${connections.length} active connections`);
            
            if (connectionCount <= 3) { // Show details for first 3
              connections.forEach((conn, idx) => {
                console.log(`     Connection ${idx + 1}: ${conn.isConnected ? '🟢' : '🔴'} ${conn.remoteInstanceId?.slice(0, 16) || 'unknown'}...`);
              });
            }
          }
        } else {
          console.warn('⚠️  No raw connections found');
        }
      } else {
        console.warn('⚠️  ConnectionsModel not available');
      }
    } catch (error) {
      console.error('❌ Error checking raw connections:', error.message);
    }
    
    // Check if there's a mismatch between connections and contacts
    console.log('\n🔍 ANALYZING CONNECTION vs CONTACT MISMATCH');
    console.log('-'.repeat(40));
    
    try {
      const others = await leuteModel.others();
      const connectionMap = appModel.connections ? await appModel.connections.getConnectionMap() : new Map();
      
      console.log(`📊 Contacts: ${others.length}, Raw connections: ${connectionMap.size}`);
      
      if (connectionMap.size > 0 && others.length === 0) {
        console.error('🚨 MISMATCH DETECTED: Raw connections exist but no contacts found!');
        console.error('🚨 This indicates automatic contact creation is not working properly');
        
        // Check if Person objects exist for the connected Person IDs
        console.log('\n🔍 CHECKING PERSON OBJECTS FOR CONNECTED PERSON IDS');
        console.log('-'.repeat(40));
        
        for (const [personId, connections] of connectionMap.entries()) {
          try {
            // Try to get the Person object
            const { getObjectByIdHash } = await import('@refinio/one.core/lib/storage.js');
            const personResult = await getObjectByIdHash(personId, 'Person');
            
            if (personResult?.obj) {
              console.log(`✅ Person object exists for ${personId.toString().slice(0, 16)}...`);
              
              // Check if Someone exists for this Person
              const someone = await leuteModel.getSomeone(personId);
              if (someone) {
                console.log(`✅ Someone object exists for Person ${personId.toString().slice(0, 16)}...`);
              } else {
                console.error(`❌ Someone object MISSING for Person ${personId.toString().slice(0, 16)}...`);
                console.error(`❌ This Person has connections but no Someone object - contact creation failed`);
              }
            } else {
              console.error(`❌ Person object MISSING for ${personId.toString().slice(0, 16)}...`);
            }
          } catch (error) {
            console.error(`❌ Error checking Person ${personId.toString().slice(0, 16)}...: ${error.message}`);
          }
        }
      } else if (connectionMap.size === 0 && others.length > 0) {
        console.warn('⚠️  Contacts exist but no raw connections - this is unusual');
      } else if (connectionMap.size > 0 && others.length > 0) {
        console.log('✅ Both contacts and connections exist - checking alignment');
      } else {
        console.log('ℹ️  No contacts or connections found');
      }
    } catch (error) {
      console.error('❌ Error analyzing mismatch:', error.message);
    }
    
    // Test SomeoneManagementService
    console.log('\n🔍 TESTING SomeoneManagementService');
    console.log('-'.repeat(40));
    
    try {
      const someoneService = new SomeoneManagementService(leuteModel);
      const someoneConnections = await someoneService.getSomeoneConnectionSummaries();
      console.log(`📊 SomeoneManagementService returned: ${someoneConnections.length} connection summaries`);
      
      if (someoneConnections.length === 0) {
        console.warn('⚠️  SomeoneManagementService also returns empty - confirms the issue');
      } else {
        console.log('✅ SomeoneManagementService found connections:');
        someoneConnections.forEach((conn, idx) => {
          console.log(`  ${idx + 1}. ${conn.someone.displayName} → ${conn.summary.activeConnections}/${conn.summary.totalConnections} connections`);
        });
      }
    } catch (error) {
      console.error('❌ Error testing SomeoneManagementService:', error.message);
    }
    
    console.log('\n🎯 DIAGNOSIS COMPLETE');
    console.log('=' .repeat(60));
    
  } catch (error) {
    console.error('❌ Fatal error during diagnosis:', error);
  }
}

// Export for use in other scripts
export default debugConnectionsIssue; 
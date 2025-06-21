import { enableFocusedConnectionDebugging, disableFocusedConnectionDebugging } from '@src/initialization';

/**
 * Debug helpers for connection troubleshooting
 * Call these from the console or anywhere in the app when needed
 */

export const debugHelpers = {
  // Enable focused connection debugging
  enableConnectionDebug: () => {
    enableFocusedConnectionDebugging();
    console.log('🔍 Connection debugging enabled - watch for [CONNECTION], [PAIRING], [ACCESS_RIGHTS] logs');
  },
  
  // Disable focused connection debugging  
  disableConnectionDebug: () => {
    disableFocusedConnectionDebugging();
    console.log('🔇 Connection debugging disabled');
  },
  
  // Explain the noise reduction
  explainNoiseReduction: () => {
    console.log('🧹 Noise Reduction Explanation:');
    console.log('  ✅ FIXED: [ONE_MODELS_BUS_DEBUG] was caused by AppModel.ts MessageBus listeners');
    console.log('  ✅ REDUCED: Now only shows errors/warnings for connection-related events');
    console.log('  ✅ REMOVED: Aggressive console.log filtering (no longer needed)');
    console.log('  🎯 RESULT: Clean logs with focused connection debugging');
  },
  
  // Show current debug state
  showDebugState: () => {
    console.log('📊 Current debug environment:');
    console.log('  🔍 Connection Focused:');
    console.log('    ONE_CORE_TRANSPORT_DEBUG:', process.env.ONE_CORE_TRANSPORT_DEBUG);
    console.log('    ONE_MODELS_CONNECTION_DEBUG:', process.env.ONE_MODELS_CONNECTION_DEBUG);
    console.log('    CONNECTION_ROUTE_DEBUG:', process.env.CONNECTION_ROUTE_DEBUG);
    console.log('    PAIRING_MANAGER_DEBUG:', process.env.PAIRING_MANAGER_DEBUG);
    console.log('  🔇 Noise Suppressed:');
    console.log('    ONE_MODELS_BUS_DEBUG:', process.env.ONE_MODELS_BUS_DEBUG || 'DISABLED');
    console.log('    ONE_MODELS_BUS_LOG:', process.env.ONE_MODELS_BUS_LOG || 'DISABLED');
    console.log('    Runtime filtering: ACTIVE (filtering BUS_DEBUG, SERIALIZE, etc.)');
  },
  
  // Show what events we want to see
  showWantedEvents: () => {
    console.log('✅ Events we want to see:');
    console.log('  [SomeoneService] - Contact creation and topic generation');
    console.log('  [AppModel] - Connection state changes');  
    console.log('  [TopicModel] - Topic creation events');
    console.log('  [ConnectionRouteManager] - Route management');
    console.log('  [PairingManager] - Pairing handshake steps');
    console.log('  [LeuteAccessRightsManager] - Access rights setup');
    console.log('  [CommunicationServerListener] - WebSocket events');
    console.log('  [Initialization] - App state changes');
  }
};

// Make it available globally for console debugging
(global as any).debugHelpers = debugHelpers;

/**
 * Task #30 Route Lifecycle Debugging Helpers
 * Quick access to CHUM protocol compliance status
 */
export async function checkRouteStatus(): Promise<void> {
  console.log('🔬 === ROUTE STATUS CHECK (Task #30) ===');
  
  try {
    const { checkCHUMCompliance, getRouteReport } = await import('./routeLifecycleDiagnostics');
    
    const compliance = checkCHUMCompliance();
    console.log(`CHUM Compliance: ${compliance.compliant ? '✅ COMPLIANT' : '❌ VIOLATION'}`);
    console.log(`Reason: ${compliance.reason}`);
    
    if (!compliance.compliant) {
      console.log('🚨 This explains why lama→edda connections fail!');
    }
    
  } catch (error) {
    console.error('❌ Error checking route status:', error);
  }
}

export async function generateRouteReport(): Promise<void> {
  console.log('📊 === GENERATING ROUTE LIFECYCLE REPORT ===');
  
  try {
    const { getRouteReport } = await import('./routeLifecycleDiagnostics');
    const report = getRouteReport();
    console.log(report);
  } catch (error) {
    console.error('❌ Error generating route report:', error);
  }
}

/**
 * Global window functions for easy debugging in dev tools
 */
if (typeof window !== 'undefined') {
  (window as any).checkRouteStatus = checkRouteStatus;
  (window as any).generateRouteReport = generateRouteReport;
} 
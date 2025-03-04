import React, { useState } from 'react';
import { View, Text, Button, StyleSheet } from 'react-native';
import { QuicModel } from '../../models/network/QuicModel';

/**
 * UDPDiagnostic component for testing UDP functionality
 */
const UDPDiagnostic = () => {
  const [diagnosticResults, setDiagnosticResults] = useState<{ initialized: boolean, ready?: boolean[] }>({ initialized: false });
  const [recommendations, setRecommendations] = useState<string[]>([]);

  const handleDiagnostic = async () => {
    try {
      // Get the QuicModel instance
      const quicModel = QuicModel.getInstance();
      
      // Check if the model is initialized
      const initialized = quicModel.isInitialized();
      
      // Check socket status
      let socketInfo = "No discovery socket available";
      const discoverySocket = quicModel.getDiscoverySocket();
      
      if (discoverySocket) {
        try {
          // Fix the address call based on the socket type
          const addressInfo = typeof discoverySocket.address === 'function' 
            ? discoverySocket.address() 
            : null;
          
          // Handle different address return types safely with type guards
          if (addressInfo) {
            if (typeof addressInfo === 'string') {
              socketInfo = `Socket bound to ${addressInfo}`;
            } else if (typeof addressInfo === 'object' && 'address' in addressInfo && 'port' in addressInfo) {
              socketInfo = `Socket bound to ${addressInfo.address}:${addressInfo.port}`;
            } else {
              socketInfo = `Socket bound to unknown address`;
            }
          } else {
            socketInfo = `Socket available but address unknown`;
          }
        } catch (socketError) {
          socketInfo = `Socket error: ${socketError instanceof Error ? socketError.message : String(socketError)}`;
        }
      }
      
      // Update diagnostic results
      setDiagnosticResults({
        initialized,
        ready: [quicModel.isReady()]
      });
      
      // Prepare network recommendations
      const newRecommendations: string[] = [];
      
      // Add initialization recommendation
      if (!initialized) {
        newRecommendations.push("⚠️ QuicModel is not initialized. Network functionality will be limited.");
      }
      
      // Add socket recommendation
      if (!discoverySocket) {
        newRecommendations.push("⚠️ No discovery socket available. Check network permissions and firewall settings.");
      } else {
        newRecommendations.push("✅ Discovery socket is available.");
      }
      
      // Add connectivity recommendation
      newRecommendations.push("ℹ️ " + socketInfo);
      
      // Update recommendations
      setRecommendations(newRecommendations);
    } catch (error) {
      console.error("[UDPDiagnostic] Error during diagnostic:", error);
      setRecommendations([
        `❌ Error during diagnostic: ${error instanceof Error ? error.message : String(error)}`
      ]);
    }
  };

  return (
    <View style={styles.container}>
      {/* Diagnostic button */}
      <Button
        title="Run UDP Diagnostic"
        onPress={handleDiagnostic}
      />
    
      {/* Recommendations section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Network Recommendations</Text>
        {diagnosticResults.initialized && recommendations.map((rec, index) => (
          <Text key={index} style={styles.recommendationText}>{rec}</Text>
        ))}
      </View>
      
      {/* QUIC Transport Test Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>QUIC Transport Tests</Text>
        <Button 
          title="Test QUIC Transport"
          onPress={async () => {
            try {
              // Get QuicModel instance and run tests
              const quicModel = QuicModel.getInstance();
              const result = await quicModel.runTransportTests();
              
              // Update test results based on success or failure
              if (result) {
                setRecommendations([...recommendations, "✅ QUIC Transport tests passed successfully!"]);
              } else {
                setRecommendations([...recommendations, "❌ QUIC Transport tests failed - see logs for details."]);
              }
            } catch (error) {
              console.error("Error running QUIC Transport tests:", error);
              setRecommendations([...recommendations, `❌ Error running tests: ${error instanceof Error ? error.message : String(error)}`]);
            }
          }}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 20,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
  },
  recommendationText: {
    marginBottom: 5,
  },
});

export default UDPDiagnostic; 
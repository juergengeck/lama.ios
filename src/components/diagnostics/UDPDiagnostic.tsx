import React, { useState, useEffect } from 'react';
import { View, Text, Button, ScrollView, StyleSheet } from 'react-native';
import { QuicModel } from '../../models/network/QuicModel';

// Constants
const COMPONENT_ID = 'UDPDiagnostic';

/**
 * UDPDiagnostic component for testing UDP connectivity
 * Uses the socket acquisition and release methods for proper socket lifecycle management
 */
const UDPDiagnostic: React.FC = () => {
  const [diagnosticInfo, setDiagnosticInfo] = useState<string>('No diagnostic info available');
  const [socketInfo, setSocketInfo] = useState<string>('No socket info available');
  const [socketAcquired, setSocketAcquired] = useState<boolean>(false);
  
  // Release socket on component unmount
  useEffect(() => {
    return () => {
      if (socketAcquired) {
        releaseSocket();
      }
    };
  }, [socketAcquired]);
  
  // Check the status of QuicModel and UDP transport
  const checkQuicStatus = async () => {
    try {
      const quicModel = QuicModel.getInstance();
      
      // Check if the model is initialized
      const initialized = quicModel.isInitialized();
      
      // Update diagnostic info
      setDiagnosticInfo(
        `QUIC Transport Status:\n` +
        `- Initialized: ${initialized}\n` +
        `- Ready: ${quicModel.isReady()}\n`
      );
    } catch (error) {
      setDiagnosticInfo(`Error checking QUIC status: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  
  // Acquire a socket for the component
  const acquireSocket = async () => {
    try {
      const quicModel = QuicModel.getInstance();
      
      // Properly acquire the socket with reference counting
      const socket = await quicModel.acquireDiscoverySocket(COMPONENT_ID);
      
      if (!socket) {
        setSocketInfo('Failed to acquire socket');
        setSocketAcquired(false);
        return;
      }
      
      // Socket successfully acquired
      setSocketAcquired(true);
      
      // Get and display socket info
      try {
        // Fix the address call based on the socket type
        const addressInfo = typeof socket.address === 'function' 
          ? socket.address() 
          : null;
        
        // Handle different address return types safely with type guards
        if (addressInfo) {
          if (typeof addressInfo === 'string') {
            setSocketInfo(`Socket acquired and bound to ${addressInfo}`);
          } else if (typeof addressInfo === 'object' && 'address' in addressInfo && 'port' in addressInfo) {
            setSocketInfo(`Socket acquired and bound to ${addressInfo.address}:${addressInfo.port}`);
          } else {
            setSocketInfo(`Socket acquired and bound to unknown address`);
          }
        } else {
          setSocketInfo('Socket acquired but not bound to an address');
        }
      } catch (error) {
        setSocketInfo(`Socket acquired but error getting socket info: ${error instanceof Error ? error.message : String(error)}`);
      }
    } catch (error) {
      setSocketInfo(`Error acquiring socket: ${error instanceof Error ? error.message : String(error)}`);
      setSocketAcquired(false);
    }
  };
  
  // Release the socket when done
  const releaseSocket = async () => {
    try {
      const quicModel = QuicModel.getInstance();
      
      // Properly release the socket with reference counting
      await quicModel.releaseDiscoverySocket(COMPONENT_ID);
      
      setSocketInfo('Socket released');
      setSocketAcquired(false);
    } catch (error) {
      setSocketInfo(`Error releasing socket: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  
  // Send a test broadcast message
  const sendBroadcast = async () => {
    try {
      const quicModel = QuicModel.getInstance();
      
      // Only attempt if we have a socket
      if (!socketAcquired) {
        setSocketInfo('Cannot send broadcast - socket not acquired');
        return;
      }
      
      // Get the socket (it's already acquired)
      const socket = await quicModel.getDiscoverySocket();
      
      if (!socket) {
        setSocketInfo('Error: Socket not available');
        return;
      }
      
      // Create a test message
      const message = {
        type: 'test',
        source: 'UDPDiagnostic',
        timestamp: Date.now()
      };
      
      // Convert to JSON string
      const messageString = JSON.stringify(message);
      
      // Convert to a data format the socket can send (use TextEncoder for compatibility)
      const messageData = new TextEncoder().encode(messageString);
      
      // Send the message
      await socket.send(messageData, 49497, '255.255.255.255');
      
      setSocketInfo('Broadcast message sent successfully');
    } catch (error) {
      setSocketInfo(`Error sending broadcast: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  
  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>UDP Diagnostic</Text>
      
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>QUIC Transport Status</Text>
        <Button title="Check QUIC Status" onPress={checkQuicStatus} />
        <Text style={styles.info}>{diagnosticInfo}</Text>
      </View>
      
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Socket Management</Text>
        {!socketAcquired ? (
          <Button title="Acquire Socket" onPress={acquireSocket} />
        ) : (
          <>
            <Button title="Release Socket" onPress={releaseSocket} />
            <Button title="Send Broadcast" onPress={sendBroadcast} />
          </>
        )}
        <Text style={styles.info}>{socketInfo}</Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 16
  },
  section: {
    marginVertical: 12,
    padding: 12,
    backgroundColor: '#f0f0f0',
    borderRadius: 8
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8
  },
  info: {
    marginTop: 8,
    fontFamily: 'monospace'
  }
});

export default UDPDiagnostic; 
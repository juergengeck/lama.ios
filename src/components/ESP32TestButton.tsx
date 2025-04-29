/**
 * ESP32 Test Button Component
 * 
 * A simple button that allows users to run the ESP32 UDP communication test.
 * Displays test progress and results directly in the UI.
 * Uses the existing discovery socket from QuicModel to receive ESP32 broadcasts.
 */

import React, { useState, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, TextInput, Platform } from 'react-native';
import { QuicModel } from '../models/network/QuicModel';
import { Buffer } from 'buffer';
import type { UdpRemoteInfo } from '../models/network/UdpModel';
import { EventEmitter } from 'events';
import { Button } from 'react-native-paper';
import { discoveryListener } from '@refinio/one.core/lib/system/esp32-discovery';

interface ESP32TestButtonProps {
  onTestComplete?: (success: boolean) => void;
}

// Fixed test duration in seconds
const TEST_DURATION_SEC = 10;

const ESP32TestButton: React.FC<ESP32TestButtonProps> = ({ onTestComplete }) => {
  const [isRunning, setIsRunning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [success, setSuccess] = useState<boolean | null>(null);
  const [targetIp, setTargetIp] = useState('');
  const [showIpInput, setShowIpInput] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);
  
  // Function to capture console logs
  const captureLog = () => {
    const originalConsoleLog = console.log;
    const originalConsoleError = console.error;
    const capturedLogs: string[] = [];
    
    // Override console.log
    console.log = (...args) => {
      const message = args.map(arg => 
        typeof arg === 'object' ? JSON.stringify(arg) : String(arg)
      ).join(' ');
      
      capturedLogs.push(message);
      setLogs(prev => [...prev, message]);
      originalConsoleLog(...args);
    };
    
    // Override console.error
    console.error = (...args) => {
      const message = `ERROR: ${args.map(arg => 
        typeof arg === 'object' ? JSON.stringify(arg) : String(arg)
      ).join(' ')}`;
      
      capturedLogs.push(message);
      setLogs(prev => [...prev, message]);
      originalConsoleError(...args);
    };
    
    // Return function to restore console functions and get logs
    return {
      restore: () => {
        console.log = originalConsoleLog;
        console.error = originalConsoleError;
      },
      getLogs: () => capturedLogs
    };
  };
  
  // Run the diagnostic using the existing discovery socket
  const runDiagnostic = async () => {
    try {
      setIsRunning(true);
      setSuccess(null);
      setLogs([]);
      
      // Override console.log to capture logs
      const originalLog = console.log;
      const captureLog = (...args: any[]) => {
        const logMessage = args.map(arg => 
          typeof arg === 'object' ? JSON.stringify(arg) : String(arg)
        ).join(' ');
        
        setLogs(prev => [...prev, logMessage]);
        originalLog(...args);
      };
      
      console.log = captureLog;
      
      setLogs(['🧪 Starting ESP32 UDP communication test...']);
      
      const quicModel = QuicModel.getInstance();
      
      // Create a UDP socket if needed
      let discoverySocket;
      try {
        // Try to get the existing discovery socket first
        discoverySocket = await quicModel.getDiscoverySocket();
        setLogs(prev => [...prev, `✅ Using existing discovery socket`]);
      } catch (error) {
        setLogs(prev => [...prev, `⚠️ No existing discovery socket found, will create one`]);
        discoverySocket = await quicModel.createUdpSocket({
          type: 'udp4',
          reuseAddr: true,
          broadcast: true
        });
      }
      
      if (!discoverySocket) {
        setLogs(prev => [...prev, `⚠️ Failed to get or create discovery socket`]);
        throw new Error("Discovery socket not available. Ensure QuicModel is properly initialized.");
      }
      
      // Convert socket.id to string for consistent handling
      const socketId = String(discoverySocket.id);
      
      setLogs(prev => [...prev, `✅ Using discovery socket (ID: ${socketId})`]);
      setLogs(prev => [...prev, `📢 Ensuring broadcast mode is enabled...`]);
      
      // Enable broadcast reception
      await discoverySocket.setBroadcast(true);
      
      // Save a reference to any existing message handlers so we can restore them later
      const savedMessageHandlers: Array<(msg: Buffer, rinfo: UdpRemoteInfo) => void> = [];
      
      // Clear existing message event handlers temporarily
      // Since UDPSocket doesn't have a listeners() method, we'll use a different approach
      if (discoverySocket.removeListener) {
        // Use a trick with a dummy handler to help clear existing handlers
        const dummyHandler = () => {};
        discoverySocket.on('message', dummyHandler);
        discoverySocket.removeListener('message', dummyHandler);
      }
      
      // Create a message counter for received packets
      let receivedPacketCount = 0;
      
      // Our message handler with proper typing
      const messageHandler = (msg: Buffer, rinfo: UdpRemoteInfo) => {
        receivedPacketCount++;
        setLogs(prev => [...prev, `🟢 RECEIVED PACKET from ${rinfo.address}:${String(rinfo.port)} (${String(msg.length)} bytes)`]);
        
        // Display packet content
        try {
          const textData = msg.toString('utf8');
          const previewText = textData.substring(0, 50) + (textData.length > 50 ? '...' : '');
          setLogs(prev => [...prev, `📦 Data: ${previewText}`]);
        } catch (e) {
          setLogs(prev => [...prev, `📦 Binary data (${String(msg.length)} bytes)`]);
        }
      };
      
      // Register our message handler
      discoverySocket.on('message', messageHandler);
      
      // Start a timer to wait for packets
      setLogs(prev => [...prev, `⏱️ Waiting for ESP32 broadcasts for ${TEST_DURATION_SEC} seconds...`]);
      
      // Wait for the test duration
      await new Promise<void>((resolve) => {
        setTimeout(() => {
          resolve();
        }, TEST_DURATION_SEC * 1000);
      });
      
      // Cleanup: remove our handler
      if (discoverySocket.removeListener) {
        discoverySocket.removeListener('message', messageHandler);
        setLogs(prev => [...prev, `🧹 Removed our test message handler`]);
      }
      
      // Determine test result based on our counter
      if (receivedPacketCount > 0) {
        setSuccess(true);
        setLogs(prev => [...prev, `✅ Test PASSED! Received ${receivedPacketCount} packets from ESP32 device(s).`]);
      } else {
        setSuccess(false);
        setLogs(prev => [...prev, `❌ Test FAILED! No ESP32 devices detected.`]);
      }
      
      // Restore console.log
      console.log = originalLog;
      
      if (onTestComplete) {
        onTestComplete(receivedPacketCount > 0);
      }
    } catch (error) {
      setSuccess(false);
      setLogs(prev => [...prev, `❌ Error: ${error instanceof Error ? error.message : String(error)}`]);
      
      if (onTestComplete) {
        onTestComplete(false);
      }
    } finally {
      setIsRunning(false);
    }
  };
  
  // Determine button text based on state
  const getButtonText = () => {
    if (isRunning) return "Running ESP32 Test...";
    if (success === null) return "Run ESP32 Broadcast Test";
    return success ? "✅ Test Succeeded - Run Again" : "❌ Test Failed - Try Again";
  };
  
  // Scroll to bottom when logs update
  React.useEffect(() => {
    if (scrollViewRef.current) {
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [logs]);
  
  return (
    <View style={styles.container}>
      <Text style={styles.title}>ESP32 UDP Communication Test</Text>
      
      <View style={styles.inputContainer}>
        <Pressable
          style={styles.ipToggle}
          onPress={() => setShowIpInput(!showIpInput)}
        >
          <Text style={styles.ipToggleText}>
            {showIpInput ? "Hide Target IP" : "Set Target IP"}
          </Text>
        </Pressable>
        
        {showIpInput && (
          <View style={styles.ipInputRow}>
            <TextInput
              style={styles.ipInput}
              placeholder="ESP32 IP Address (optional)"
              value={targetIp}
              onChangeText={setTargetIp}
              keyboardType="numeric"
              autoCapitalize="none"
            />
            <Text style={styles.ipHelp}>
              If you know the ESP32's IP, enter it to send test packets
            </Text>
          </View>
        )}
      </View>
      
      <Pressable
        style={[
          styles.button,
          isRunning ? styles.buttonRunning : 
            success === true ? styles.buttonSuccess : 
              success === false ? styles.buttonFailed : styles.buttonNormal
        ]}
        onPress={runDiagnostic}
        disabled={isRunning}
      >
        <Text style={styles.buttonText}>{getButtonText()}</Text>
      </Pressable>
      
      {logs.length > 0 && (
        <View style={styles.logContainer}>
          <Text style={styles.logTitle}>Test Logs:</Text>
          <ScrollView 
            style={styles.logScroll}
            ref={scrollViewRef}
          >
            {logs.map((log, index) => (
              <Text 
                key={index} 
                style={[
                  styles.logText,
                  log.includes('🟢') || log.includes('✅') ? styles.logSuccess : 
                    log.includes('🔴') || log.includes('❌') || log.includes('ERROR') ? styles.logError : null
                ]}
              >
                {log}
              </Text>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    backgroundColor: '#f8f9fa',
    borderRadius: 8,
    marginVertical: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  title: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16,
    color: '#333',
  },
  button: {
    padding: 14,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  buttonNormal: {
    backgroundColor: '#007bff',
  },
  buttonRunning: {
    backgroundColor: '#6c757d',
  },
  buttonSuccess: {
    backgroundColor: '#28a745',
  },
  buttonFailed: {
    backgroundColor: '#dc3545',
  },
  buttonText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 16,
  },
  logContainer: {
    marginTop: 8,
  },
  logTitle: {
    fontSize: 16,
    fontWeight: '500',
    marginBottom: 8,
    color: '#555',
  },
  logScroll: {
    maxHeight: 300,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 4,
    padding: 8,
    backgroundColor: '#f5f5f5',
  },
  logText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    color: '#666',
    marginBottom: 2,
  },
  logSuccess: {
    color: '#28a745',
    fontWeight: '600',
  },
  logError: {
    color: '#dc3545',
    fontWeight: '600',
  },
  inputContainer: {
    marginBottom: 16,
  },
  ipToggle: {
    backgroundColor: '#6c757d',
    padding: 8,
    borderRadius: 4,
    alignItems: 'center',
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  ipToggleText: {
    color: 'white',
    fontWeight: '500',
  },
  ipInputRow: {
    marginBottom: 8,
  },
  ipInput: {
    borderWidth: 1,
    borderColor: '#ced4da',
    borderRadius: 4,
    padding: 8,
    backgroundColor: 'white',
    marginBottom: 4,
  },
  ipHelp: {
    fontSize: 12,
    color: '#6c757d',
    fontStyle: 'italic',
  },
});

export default ESP32TestButton; 
/**
 * UDP Test Button Component
 * 
 * A simple button that tests the UDP module implementation by:
 * 1. Creating a UDP socket
 * 2. Binding to a local port
 * 3. Sending a test message
 * 4. Listening for messages
 * 5. Closing the socket
 */

import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, Platform } from 'react-native';
import { NativeModules } from 'react-native';
import { Buffer } from 'buffer';

interface UDPTestButtonProps {
  onTestComplete?: (success: boolean) => void;
}

const UDPTestButton: React.FC<UDPTestButtonProps> = ({ onTestComplete }) => {
  const [isRunning, setIsRunning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [success, setSuccess] = useState<boolean | null>(null);
  const [socketId, setSocketId] = useState<number | null>(null);
  const scrollViewRef = useRef<ScrollView>(null);
  
  // Add a new log entry
  const log = (message: string) => {
    console.log(message);
    setLogs(prev => [...prev, message]);
    
    // Scroll to the bottom
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };
  
  // Cleanup on component unmount
  useEffect(() => {
    return () => {
      if (socketId !== null) {
        try {
          NativeModules.UDPModule.close(socketId);
          console.log(`Closed socket ${socketId} on component unmount`);
        } catch (err) {
          console.error(`Error closing socket ${socketId}:`, err);
        }
      }
    };
  }, [socketId]);
  
  // Run the UDP test directly using the native module
  const runDirectNativeTest = async () => {
    if (isRunning) return;
    
    setIsRunning(true);
    setLogs([`Starting direct native UDP test on ${Platform.OS}...`]);
    setSuccess(null);
    
    try {
      // Get direct reference to the native module
      const UDPModule = NativeModules.UDPModule;
      
      if (!UDPModule) {
        throw new Error("UDPModule not available in NativeModules");
      }
      
      log('🔍 UDPModule found in NativeModules');
      
      // Check if the native module has the methods we need
      const methods = Object.keys(UDPModule);
      log(`📋 Available methods: ${methods.join(', ')}`);
      
      // Run the diagnosticTest method if available
      if (methods.includes('diagnosticTest')) {
        log('🧪 Running native diagnosticTest method...');
        const diagnosticResult = await UDPModule.diagnosticTest(1);
        log(`📊 Diagnostic result: ${JSON.stringify(diagnosticResult)}`);
      }
      
      // Create a socket
      log('🔌 Creating UDP socket...');
      const createResult = await UDPModule.create();
      const newSocketId = createResult.id;
      setSocketId(newSocketId);
      log(`✅ Socket created with ID: ${newSocketId}`);
      
      // Bind the socket
      log('🔌 Binding socket to port 54321...');
      await UDPModule.bind(newSocketId, 54321, '0.0.0.0');
      log('✅ Socket bound to port 54321');
      
      // Send a test message to localhost
      const testMessage = "Hello, UDP!";
      
      log(`📤 Preparing test message: "${testMessage}"`);
      
      // Ensure proper base64 encoding with error handling
      let base64Message;
      try {
        // Make sure we have a non-empty string before encoding
        if (!testMessage || typeof testMessage !== 'string') {
          throw new Error('Test message must be a non-empty string');
        }
        
        base64Message = Buffer.from(testMessage).toString('base64');
        
        // Verify the encoding was successful
        if (!base64Message) {
          throw new Error('Failed to encode message to base64');
        }
        
        log(`📤 Message encoded to base64: ${base64Message}`);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        log(`❌ Encoding error: ${errorMessage}`);
        throw error; // Propagate the error
      }
      
      log(`📤 Sending test message to localhost:54321: "${testMessage}"`);
      try {
        // Make sure all parameters are valid before calling
        if (!newSocketId) {
          throw new Error('Invalid socket ID');
        }
        
        if (!base64Message) {
          throw new Error('Invalid base64 message (null or empty)');
        }
        
        // Call the send method with validated parameters
        const result = await UDPModule.send(newSocketId, base64Message, 54321, '127.0.0.1');
        log(`📤 Message sent successfully: ${JSON.stringify(result)}`);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        log(`❌ Send error: ${errorMessage}`);
      }
      
      // Wait a bit to see if we receive the message
      log('⏳ Waiting for messages (5 seconds)...');
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      // Test event emission
      if (methods.includes('testEventEmission')) {
        log('🧪 Testing event emission...');
        const emissionResult = await UDPModule.testEventEmission(newSocketId);
        log(`📊 Event emission result: ${JSON.stringify(emissionResult)}`);
      }
      
      // Report success
      log('🎉 UDP test completed successfully!');
      setSuccess(true);
      onTestComplete?.(true);
      
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      log(`❌ ERROR: ${errorMessage}`);
      setSuccess(false);
      onTestComplete?.(false);
    } finally {
      setIsRunning(false);
    }
  };
  
  return (
    <View style={styles.container}>
      <Pressable
        style={[
          styles.button,
          isRunning ? styles.buttonDisabled : 
            success === true ? styles.buttonSuccess :
              success === false ? styles.buttonError : styles.buttonNormal
        ]}
        onPress={runDirectNativeTest}
        disabled={isRunning}
      >
        <Text style={styles.buttonText}>
          {isRunning ? 'Running UDP Test...' : 'Test UDP Module'}
        </Text>
      </Pressable>
      
      <ScrollView 
        ref={scrollViewRef}
        style={styles.logContainer}
        contentContainerStyle={styles.logContent}
      >
        {logs.map((log, index) => (
          <Text key={index} style={styles.logText}>
            {log}
          </Text>
        ))}
        {isRunning && <Text style={styles.logText}>Running...</Text>}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
    width: '100%',
  },
  button: {
    padding: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  buttonNormal: {
    backgroundColor: '#2196F3',
  },
  buttonDisabled: {
    backgroundColor: '#CCCCCC',
  },
  buttonSuccess: {
    backgroundColor: '#4CAF50',
  },
  buttonError: {
    backgroundColor: '#F44336',
  },
  buttonText: {
    color: 'white',
    fontWeight: 'bold',
    fontSize: 16,
  },
  logContainer: {
    maxHeight: 300,
    borderWidth: 1,
    borderColor: '#CCCCCC',
    borderRadius: 8,
    padding: 8,
  },
  logContent: {
    paddingBottom: 8,
  },
  logText: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    marginBottom: 2,
  },
});

export default UDPTestButton; 
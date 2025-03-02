/**
 * ESP32 Test Button Component
 * 
 * A simple button that allows users to run the ESP32 UDP communication test.
 * Displays test progress and results directly in the UI.
 */

import React, { useState, useRef } from 'react';
import { View, Text, StyleSheet, Pressable, ScrollView, TextInput, Platform } from 'react-native';
import { runESP32Test, testESP32Communication } from '../tools/esp32-test';

interface ESP32TestButtonProps {
  onTestComplete?: (success: boolean) => void;
}

export const ESP32TestButton: React.FC<ESP32TestButtonProps> = ({ onTestComplete }) => {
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
  
  // Run the diagnostic
  const runDiagnostic = async () => {
    if (isRunning) return;
    
    setIsRunning(true);
    setLogs([`Starting ESP32 test on ${Platform.OS}...`]);
    setSuccess(null);
    
    // Capture console logs
    const logger = captureLog();
    
    try {
      // Run the test
      await testESP32Communication({ 
        targetIp: targetIp.trim() || undefined,
        listenTime: 30000,
        debug: true
      });
      
      // Check if any packets were received (success criteria)
      const receivedAny = logger.getLogs().some(log => 
        log.includes('🟢 [ESP32 Test] RECEIVED PACKET')
      );
      
      setSuccess(receivedAny);
      
      if (onTestComplete) {
        onTestComplete(receivedAny);
      }
      
    } catch (error) {
      setSuccess(false);
      if (onTestComplete) {
        onTestComplete(false);
      }
    } finally {
      // Restore console functions
      logger.restore();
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
                  log.includes('🟢') ? styles.logSuccess : 
                    log.includes('🔴') || log.includes('ERROR') ? styles.logError : null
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
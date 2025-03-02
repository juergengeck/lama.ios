import React, { useState } from 'react';
import { Button, StyleSheet, View, Text, ScrollView } from 'react-native';
import { diagnoseUDP, runUDPDiagnostic } from '../tools/UDPDiagnostic';

interface UDPDiagnosticButtonProps {
  label?: string;
  onComplete?: (success: boolean) => void;
}

/**
 * A button component that runs UDP diagnostics when pressed
 */
export const UDPDiagnosticButton: React.FC<UDPDiagnosticButtonProps> = ({ 
  label = 'Run UDP Diagnostic', 
  onComplete 
}) => {
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [success, setSuccess] = useState<boolean | null>(null);
  
  // Create a console logger that captures output
  const captureLog = (message: string) => {
    setLogs(prev => [...prev, message]);
  };
  
  // Run the diagnostic tool
  const runDiagnostic = async () => {
    setRunning(true);
    setLogs([]);
    setSuccess(null);
    
    // Replace console.log to capture output
    const originalLog = console.log;
    const originalError = console.error;
    
    console.log = (...args) => {
      originalLog(...args);
      captureLog(args.map(arg => 
        typeof arg === 'object' ? JSON.stringify(arg) : String(arg)
      ).join(' '));
    };
    
    console.error = (...args) => {
      originalError(...args);
      captureLog('ERROR: ' + args.map(arg => 
        typeof arg === 'object' ? JSON.stringify(arg) : String(arg)
      ).join(' '));
    };
    
    try {
      const result = await runUDPDiagnostic({
        timeout: 15000 // 15 seconds is enough for a quick test
      });
      
      setSuccess(result.success);
      
      if (onComplete) {
        onComplete(result.success);
      }
    } catch (error) {
      console.error('Diagnostic failed:', error);
      setSuccess(false);
      
      if (onComplete) {
        onComplete(false);
      }
    } finally {
      // Restore original console functions
      console.log = originalLog;
      console.error = originalError;
      setRunning(false);
    }
  };
  
  return (
    <View style={styles.container}>
      <Button
        title={running ? 'Running Diagnostic...' : label}
        onPress={runDiagnostic}
        disabled={running}
        color={success === true ? '#4caf50' : success === false ? '#f44336' : '#2196f3'}
      />
      
      {logs.length > 0 && (
        <View style={styles.logsContainer}>
          <Text style={styles.logsTitle}>
            Diagnostic Logs {success !== null && (success ? '✅' : '❌')}
          </Text>
          <ScrollView style={styles.logs}>
            {logs.map((log, index) => (
              <Text key={index} style={styles.logLine}>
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
    margin: 10,
  },
  logsContainer: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 5,
  },
  logsTitle: {
    backgroundColor: '#f5f5f5',
    padding: 8,
    fontWeight: 'bold',
    borderBottomWidth: 1,
    borderBottomColor: '#ccc',
  },
  logs: {
    maxHeight: 300,
    padding: 8,
  },
  logLine: {
    fontFamily: 'monospace',
    fontSize: 12,
    marginBottom: 2,
  },
}); 
/**
 * ConnectionStatus Component
 * 
 * Shows status of the connection to leute.one and allows connecting/disconnecting
 */

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useConnection } from '../../hooks/useConnection';
import { COMMSERVER_URL } from '../../config/server';

type ConnectionStatusProps = {
  onConnectionChange?: (isConnected: boolean) => void;
  showControls?: boolean;
  showDetails?: boolean;
};

/**
 * Component that shows status of connection to leute.one service
 * and provides controls to connect/disconnect
 */
export const ConnectionStatus: React.FC<ConnectionStatusProps> = ({
  onConnectionChange,
  showControls = true,
  showDetails = false,
}) => {
  // Use our connection hook with default server URL
  const {
    isConnected,
    isConnecting,
    error,
    connections,
    connect,
    disconnect,
    serverUrl
  } = useConnection(false); // Don't auto-connect, let user control it

  // Notify parent component of connection status changes
  React.useEffect(() => {
    onConnectionChange?.(isConnected);
  }, [isConnected, onConnectionChange]);

  // Get the connection status text and color
  const getStatusText = () => {
    if (isConnecting) return 'Connecting...';
    if (isConnected) return 'Connected';
    return 'Disconnected';
  };

  const getStatusColor = () => {
    if (isConnecting) return '#ffa500'; // Orange
    if (isConnected) return '#4caf50'; // Green
    return '#f44336'; // Red
  };

  return (
    <View style={styles.container}>
      <View style={styles.statusRow}>
        <View style={[styles.statusIndicator, { backgroundColor: getStatusColor() }]} />
        <Text style={styles.statusText}>{getStatusText()}</Text>
        
        {isConnecting && <ActivityIndicator size="small" color="#0000ff" style={styles.loader} />}
      </View>
      
      {error && <Text style={styles.errorText}>{error}</Text>}
      
      {showDetails && (
        <View style={styles.detailsContainer}>
          <Text style={styles.detailText}>Server: {serverUrl}</Text>
          <Text style={styles.detailText}>Active connections: {connections.length}</Text>
        </View>
      )}
      
      {showControls && (
        <View style={styles.buttonContainer}>
          {!isConnected && !isConnecting && (
            <TouchableOpacity 
              style={[styles.button, styles.connectButton]} 
              onPress={connect}
              disabled={isConnecting}
            >
              <Text style={styles.buttonText}>Connect</Text>
            </TouchableOpacity>
          )}
          
          {isConnected && (
            <TouchableOpacity 
              style={[styles.button, styles.disconnectButton]} 
              onPress={disconnect}
            >
              <Text style={styles.buttonText}>Disconnect</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 10,
    backgroundColor: '#f5f5f5',
    borderRadius: 5,
    marginVertical: 10,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusIndicator: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  statusText: {
    fontSize: 16,
    fontWeight: '500',
  },
  loader: {
    marginLeft: 10,
  },
  errorText: {
    color: '#f44336',
    marginTop: 8,
    fontSize: 14,
  },
  detailsContainer: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  detailText: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  buttonContainer: {
    marginTop: 12,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  button: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 4,
    minWidth: 100,
    alignItems: 'center',
  },
  connectButton: {
    backgroundColor: '#4caf50',
  },
  disconnectButton: {
    backgroundColor: '#f44336',
  },
  buttonText: {
    color: 'white',
    fontWeight: '500',
  },
});

export default ConnectionStatus; 
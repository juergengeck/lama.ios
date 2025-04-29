/**
 * useConnection Hook
 * 
 * React hook for managing connection to leute.one service
 * This hook wraps the LeuteConnectService to provide a React-friendly interface
 */

import { useState, useEffect, useCallback } from 'react';
import { LeuteConnectService, getLeuteConnectService } from '../services/LeuteConnectService';
import { ConnectionInfo } from '@refinio/one.models/lib/misc/ConnectionEstablishment/LeuteConnectionsModule.js';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person } from '@refinio/one.core/lib/recipes.js';

/**
 * Hook for managing connection to leute.one
 * 
 * @param autoConnect Whether to automatically connect when the component mounts
 * @param serverUrl Optional server URL to override the default
 * @returns Connection state and methods
 */
export function useConnection(autoConnect = true, serverUrl?: string) {
  // Get the connection service
  const connectService = getLeuteConnectService(serverUrl);
  
  // Track connection state
  const [isConnected, setIsConnected] = useState<boolean>(connectService.isConnected);
  const [isConnecting, setIsConnecting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [connections, setConnections] = useState<ConnectionInfo[]>([]);
  
  // Connect to leute.one server
  const connect = useCallback(async () => {
    if (isConnected || isConnecting) return;
    
    setIsConnecting(true);
    setError(null);
    
    try {
      const success = await connectService.connect();
      if (!success) {
        setError('Failed to connect to leute.one server');
      }
    } catch (err) {
      setError(`Error connecting to leute.one: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsConnecting(false);
    }
  }, [connectService, isConnected, isConnecting]);
  
  // Disconnect from leute.one server
  const disconnect = useCallback(async () => {
    if (!isConnected) return;
    
    try {
      await connectService.disconnect();
    } catch (err) {
      setError(`Error disconnecting from leute.one: ${err instanceof Error ? err.message : String(err)}`);
    }
  }, [connectService, isConnected]);
  
  // Enable or disable connections
  const setConnectionsEnabled = useCallback((enabled: boolean) => {
    if (enabled) {
      connectService.enableConnections();
    } else {
      connectService.disableConnections();
    }
  }, [connectService]);
  
  // Enable or disable connections to a specific person
  const setPersonConnectionEnabled = useCallback(async (personId: SHA256IdHash<Person>, enabled: boolean) => {
    try {
      if (enabled) {
        return await connectService.enableConnectionsToPerson(personId);
      } else {
        return await connectService.disableConnectionsToPerson(personId);
      }
    } catch (err) {
      setError(`Error ${enabled ? 'enabling' : 'disabling'} connection to person: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }, [connectService]);
  
  // Get the current connections map
  const getConnectionsMap = useCallback(() => {
    return connectService.getConnectionsMap();
  }, [connectService]);
  
  // Set up event listeners
  useEffect(() => {
    // Listen for connection state changes
    const stateListener = connectService.onConnectionStateChanged.listen((state: boolean) => {
      setIsConnected(state);
    });
    
    // Listen for connections changes
    const connectionsListener = connectService.onConnectionsChanged.listen((newConnections: ConnectionInfo[]) => {
      setConnections(newConnections);
    });
    
    // Connect automatically if requested
    if (autoConnect && !connectService.isConnected) {
      connect();
    }
    
    // Initialize connections state
    setConnections(connectService.getConnections());
    
    // Clean up listeners
    return () => {
      stateListener();
      connectionsListener();
    };
  }, [connectService, autoConnect, connect]);
  
  return {
    isConnected,
    isConnecting,
    error,
    connections,
    connect,
    disconnect,
    setConnectionsEnabled,
    setPersonConnectionEnabled,
    getConnectionsMap,
    connectionsEnabled: connectService.connectionsEnabled,
    serverUrl: connectService.serverUrl
  };
}

export default useConnection; 
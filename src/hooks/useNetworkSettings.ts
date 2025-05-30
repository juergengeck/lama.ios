import { useState, useEffect, useCallback } from 'react';
import { getNetworkSettingsService } from '../services/NetworkSettingsService';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';

/**
 * Hook for using network settings
 * Provides access to device discovery, leute connections, and other network settings
 */
export const useNetworkSettings = () => {
  const networkSettingsService = getNetworkSettingsService();
  
  // State
  const [leuteConnected, setLeuteConnected] = useState<boolean>(
    networkSettingsService.isLeuteConnected()
  );
  const [discoveryEnabled, setDiscoveryEnabled] = useState<boolean>(
    networkSettingsService.isDeviceDiscoveryEnabled()
  );
  const [autoConnectEnabled, setAutoConnectEnabled] = useState<boolean>(
    networkSettingsService.isDeviceAutoConnectEnabled()
  );
  const [connections, setConnections] = useState<any[]>(
    networkSettingsService.getConnections()
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  
  // Effect to listen for network state changes
  useEffect(() => {
    // Connection state listener
    const networkStateListener = networkSettingsService.onNetworkStateChanged.listen(
      (isConnected) => {
        setLeuteConnected(isConnected);
      }
    );
    
    // Connections changed listener
    const connectionsChangedListener = networkSettingsService.onConnectionsChanged.listen(
      () => {
        setConnections(networkSettingsService.getConnections());
      }
    );
    
    // Get initial states
    setLeuteConnected(networkSettingsService.isLeuteConnected());
    setDiscoveryEnabled(networkSettingsService.isDeviceDiscoveryEnabled());
    setAutoConnectEnabled(networkSettingsService.isDeviceAutoConnectEnabled());
    setConnections(networkSettingsService.getConnections());
    
    return () => {
      // Clean up listeners
      if (typeof networkStateListener === 'function') {
        networkStateListener();
      }
      if (typeof connectionsChangedListener === 'function') {
        connectionsChangedListener();
      }
    };
  }, []);
  
  // Connect to leute.one
  const connectToLeute = useCallback(async () => {
    if (leuteConnected) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      const success = await networkSettingsService.connectToLeute();
      if (!success) {
        setError('Failed to connect to leute.one');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error connecting to leute.one: ${errorMessage}`);
    } finally {
      setIsLoading(false);
    }
  }, [leuteConnected]);
  
  // Disconnect from leute.one
  const disconnectFromLeute = useCallback(async () => {
    if (!leuteConnected) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
      await networkSettingsService.disconnectFromLeute();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error disconnecting from leute.one: ${errorMessage}`);
    } finally {
      setIsLoading(false);
    }
  }, [leuteConnected]);
  
  // Toggle device discovery
  const toggleDiscovery = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      await networkSettingsService.setDeviceDiscoveryEnabled(!discoveryEnabled);
      setDiscoveryEnabled(!discoveryEnabled);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error toggling device discovery: ${errorMessage}`);
    } finally {
      setIsLoading(false);
    }
  }, [discoveryEnabled]);
  
  // Toggle auto-connect
  const toggleAutoConnect = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      await networkSettingsService.setDeviceAutoConnectEnabled(!autoConnectEnabled);
      setAutoConnectEnabled(!autoConnectEnabled);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error toggling auto-connect: ${errorMessage}`);
    } finally {
      setIsLoading(false);
    }
  }, [autoConnectEnabled]);
  
  // Toggle leute connections enabled
  const toggleLeuteConnectionsEnabled = useCallback((enabled: boolean) => {
    networkSettingsService.setLeuteConnectionsEnabled(enabled);
  }, []);
  
  // Create a pairing invitation
  const createInvitation = useCallback(async (expirationMs?: number): Promise<Invitation | null> => {
    setIsLoading(true);
    setError(null);
    
    try {
      const invitation = await networkSettingsService.createInvitation(expirationMs);
      return invitation;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error creating invitation: ${errorMessage}`);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);
  
  // Accept a pairing invitation
  const acceptInvitation = useCallback(async (invitation: Invitation): Promise<boolean> => {
    setIsLoading(true);
    setError(null);
    
    try {
      const success = await networkSettingsService.acceptInvitation(invitation);
      return success;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error accepting invitation: ${errorMessage}`);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);
  
  // Accept a pairing invitation from a URL
  const acceptInvitationFromUrl = useCallback(async (url: string): Promise<boolean> => {
    const hookAttemptId = `hook_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    console.log(`🎣 [${hookAttemptId}] useNetworkSettings.acceptInvitationFromUrl CALLED with URL:`, url);
    console.log(`🎣 [${hookAttemptId}] Current loading state:`, isLoading);
    
    setIsLoading(true);
    setError(null);
    
    try {
      console.log(`🎣 [${hookAttemptId}] Calling networkSettingsService.acceptInvitationFromUrl`);
      const success = await networkSettingsService.acceptInvitationFromUrl(url);
      console.log(`🎣 [${hookAttemptId}] networkSettingsService.acceptInvitationFromUrl returned:`, success);
      return success;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      console.error(`🎣 [${hookAttemptId}] Error in acceptInvitationFromUrl:`, errorMessage);
      setError(`Error accepting invitation from URL: ${errorMessage}`);
      return false;
    } finally {
      console.log(`🎣 [${hookAttemptId}] Setting loading state to false`);
      setIsLoading(false);
    }
  }, []);
  
  // Enable connections to a person
  const enableConnectionsToPerson = useCallback(async (personId: SHA256IdHash<Person>): Promise<boolean> => {
    setIsLoading(true);
    setError(null);
    
    try {
      const success = await networkSettingsService.enableConnectionsToPerson(personId);
      return success;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error enabling connections to person: ${errorMessage}`);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);
  
  // Disable connections to a person
  const disableConnectionsToPerson = useCallback(async (personId: SHA256IdHash<Person>): Promise<boolean> => {
    setIsLoading(true);
    setError(null);
    
    try {
      const success = await networkSettingsService.disableConnectionsToPerson(personId);
      return success;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error disabling connections to person: ${errorMessage}`);
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);
  
  // Check if connected to a person
  const isConnectedToPerson = useCallback((personId: SHA256IdHash<Person>): boolean => {
    return networkSettingsService.isConnectedToPerson(personId);
  }, []);
  
  // Run network diagnostics
  const runNetworkDiagnostics = useCallback(() => {
    return networkSettingsService.runNetworkDiagnostics();
  }, []);
  
  // Debug dump connections
  const debugDumpConnections = useCallback(() => {
    networkSettingsService.debugDumpConnections();
  }, []);
  
  return {
    // State
    leuteConnected,
    discoveryEnabled,
    autoConnectEnabled,
    connections,
    isLoading,
    error,
    
    // Connection actions
    connectToLeute,
    disconnectFromLeute,
    toggleDiscovery,
    toggleAutoConnect,
    toggleLeuteConnectionsEnabled,
    
    // Pairing actions
    createInvitation,
    acceptInvitation,
    acceptInvitationFromUrl,
    
    // Person connection actions
    enableConnectionsToPerson,
    disableConnectionsToPerson,
    isConnectedToPerson,
    
    // Diagnostics
    runNetworkDiagnostics,
    debugDumpConnections
  };
};

export default useNetworkSettings; 
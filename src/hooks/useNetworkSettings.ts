import { useState, useEffect, useCallback } from 'react';
import { getNetworkSettingsService } from '../services/NetworkSettingsService';
import { SomeoneManagementService } from '../services/SomeoneManagementService';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import type { SomeoneConnectionSummary } from '../types/someone';
import { ModelService } from '../services/ModelService';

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
    false
  );
  const [autoConnectEnabled, setAutoConnectEnabled] = useState<boolean>(
    false
  );
  const [connections, setConnections] = useState<any[]>(
    []
  );
  const [someoneConnections, setSomeoneConnections] = useState<SomeoneConnectionSummary[]>(
    []
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  
  // Effect to listen for network state changes
  useEffect(() => {
    // Get initial states (only the ones available)
    setLeuteConnected(networkSettingsService.isLeuteConnected());
    
    // Load initial connections using both methods for compatibility
    const loadConnections = async () => {
      try {
        // Load raw connections for backwards compatibility
        const connectionsList = await networkSettingsService.getConnections();
        console.log('[useNetworkSettings] Loaded raw connections:', connectionsList.length);
        setConnections(connectionsList);
        
        // Load Someone connection summaries (the proper way to display contacts)
        const appModel = ModelService.getModel();
        if (appModel?.leuteModel) {
          const someoneService = new SomeoneManagementService(appModel.leuteModel);
          const someoneConnectionSummaries = await someoneService.getSomeoneConnectionSummaries();
          console.log('[useNetworkSettings] Loaded Someone connections:', someoneConnectionSummaries.length);
          setSomeoneConnections(someoneConnectionSummaries);
        } else {
          console.warn('[useNetworkSettings] LeuteModel not available for Someone connections');
        }
      } catch (error) {
        console.error('[useNetworkSettings] Failed to load connections:', error);
      }
    };
    
    loadConnections();
    
    // Set up connection change listener  
    const unsubscribe1 = networkSettingsService.onConnectionsChanged.listen(() => {
      console.log('[useNetworkSettings] onConnectionsChanged triggered, reloading connections');
      loadConnections();
    });

    // NOTE: Removed direct LeuteModel.onUpdated listener to eliminate redundant SomeoneService calls
    // Components that need Someone data should use SomeoneContactList or similar dedicated components
    // NetworkSettings should focus on network state, not Someone contact management
    
    return () => {
      unsubscribe1();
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

  return {
    // State
    leuteConnected,
    discoveryEnabled,
    autoConnectEnabled,
    connections,
    someoneConnections,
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
    acceptInvitationFromUrl
  };
};

export default useNetworkSettings;
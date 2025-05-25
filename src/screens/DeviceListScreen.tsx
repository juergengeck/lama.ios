/**
 * Device List Screen
 * 
 * Shows all discovered devices on the network including ESP32 devices and mobile devices.
 * Allows filtering, refreshing, and managing device connections.
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { 
  View, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  ActivityIndicator,
  RefreshControl,
  Alert,
  Pressable
} from 'react-native';
import { 
  List, 
  Text, 
  Divider, 
  Switch, 
  Chip,
  IconButton, 
  Searchbar,
  FAB,
  Button,
  useTheme,
  MD3Colors,
  Appbar,
  Surface
} from 'react-native-paper';
import { useDeviceSettings } from '@src/hooks/useDeviceSettings';
import { useTranslation } from 'react-i18next';
import { DeviceDiscoveryModel } from '@src/models/network';
import { useRouter } from 'expo-router';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import { useTheme as useAppTheme } from '@src/providers/app/AppTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { Person } from '@refinio/one.core/lib/recipes.js';
import { getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';
import VerifiableCredentialModel from '@src/models/credentials/VerifiableCredentialModel';
import { ModelService } from '@src/services/ModelService';
import { QuicModel } from '@src/models/network/QuicModel';

// Import type definitions directly from our own types
import type { ESP32DeviceSettings } from '@src/types/device';

/**
 * Extended device interface with UI-specific properties
 */
interface DeviceListItem {
  id: string;
  name: string;
  type: string;
  address: string;
  port: number;
  capabilities: string[];
  lastSeen?: number;
  connected: boolean;
  enabled: boolean;
  personId?: SHA256IdHash<unknown>; // Using unknown instead of any to avoid implicit any usage
  ownerId?: SHA256IdHash<unknown>; // Using unknown instead of any
  redLedStatus?: 'on' | 'off' | 'unknown'; // Red LED status for ESP32 devices
  blueLedStatus?: 'on' | 'off' | 'unknown'; // Blue LED status for ESP32 devices
  isDiscovering?: boolean; // Track if device is in discovery mode (for flashing animation)
}

/**
 * Device List Screen component
 */
export function DeviceListScreen() {
  const { t } = useTranslation('devices');
  const theme = useTheme();
  const { styles: themedStyles } = useAppTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  
  // Device settings hook
  const { 
    deviceSettings, 
    isLoading, 
    error,
    toggleDiscovery,
    updateDevice,
    removeDevice,
    getDevices
  } = useDeviceSettings();
  
  // Discovery model reference - established ONCE at mount, never changes
  const discoveryModelRef = React.useRef(DeviceDiscoveryModel.getInstance());
  
  // Persistent service handler reference to avoid accumulation
  const ledServiceHandlerRef = React.useRef<((data: any, rinfo: any) => void) | null>(null);
  
  // Local state
  const [devices, setDevices] = useState<DeviceListItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string | null>(null);
  const [isDiscoveryRunning, setIsDiscoveryRunning] = useState(false);
  
  // Initialize flag used to prevent multiple updates in a single render cycle
  const isUpdatingRef = React.useRef(false);
  
  // Cache for LED status requests to prevent redundant calls
  const ledStatusRequestCache = React.useRef<Map<string, number>>(new Map());
  const LED_STATUS_CACHE_DURATION = 30000; // Cache LED status requests for 30 seconds
  
  // Device timeout tracking - mark devices as disconnected if not seen recently
  const DEVICE_TIMEOUT_MS = 60000; // 60 seconds timeout for device connectivity
  
  // Memoize filtered devices to prevent unnecessary recalculations
  const filteredDevices = useMemo(() => {
    console.log(`[DeviceListScreen] Filtering ${devices.length} devices with searchQuery="${searchQuery}" and filterType="${filterType}"`);
    
    const filtered = devices.filter(device => {
      // Apply text search
      const matchesSearch = searchQuery 
        ? device.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          device.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
          device.address.toLowerCase().includes(searchQuery.toLowerCase())
        : true;
      
      // Apply type filter - FIXED: null should show all devices
      const matchesTypeFilter = filterType && filterType !== ''
        ? device.type === filterType
        : true;
      
      const passes = matchesSearch && matchesTypeFilter;
      console.log(`[DeviceListScreen] Device ${device.id} (${device.type}): search=${matchesSearch}, typeFilter=${matchesTypeFilter}, passes=${passes}`);
      
      return passes;
    });
    
    console.log(`[DeviceListScreen] Filtered result: ${filtered.length} devices`);
    return filtered;
  }, [devices, searchQuery, filterType]);
  
  /**
   * Load devices from device settings and discovery model
   */
  const loadDevices = useCallback(async () => {
    // Prevent multiple simultaneous updates
    if (isUpdatingRef.current) {
      console.log('[DeviceListScreen] Skipping loadDevices - update already in progress');
      return;
    }
    
    try {
      isUpdatingRef.current = true;
      console.log('[DeviceListScreen] Loading devices...');
      
      const savedDevices = deviceSettings?.devices || {};
      
      // Get devices from settings service
      const settingsDevices = getDevices ? getDevices() : {};
      
      // IMPORTANT FIX: Also get devices directly from the discovery model
      // This ensures we see devices that are discovered but not yet saved
      const discoveryModel = discoveryModelRef.current;
      let discoveredDevices: any[] = [];
      
      if (discoveryModel && typeof discoveryModel.getDevices === 'function') {
        try {
          // Get devices directly from discovery model
          discoveredDevices = discoveryModel.getDevices();
          console.log(`[DeviceListScreen] Got ${discoveredDevices.length} devices from discovery model`);
        } catch (error) {
          console.error('[DeviceListScreen] Error getting devices from discovery model:', error);
        }
      } else {
        console.log('[DeviceListScreen] No discovery model available, using only settings devices');
      }
      
      // Combine discovered devices with those from settings
      const allDiscoveredDevices = [
        ...(Array.isArray(settingsDevices) ? settingsDevices : Object.values(settingsDevices)),
        ...discoveredDevices
      ];
      
      // Combine saved and discovered devices
      const combinedDevices: DeviceListItem[] = [];
      
      // Add saved devices
      Object.entries(savedDevices).forEach(([deviceId, device]) => {
        if (!device) return;
        
        combinedDevices.push({
          id: deviceId,
          name: device.name || deviceId,
          type: deviceId.startsWith('esp32-') ? 'ESP32' : 
                deviceId.startsWith('mobile-') ? 'Mobile' : 'Unknown',
          address: device.quicConfig?.host || 'Unknown',
          port: device.quicConfig?.port || 0,
          capabilities: [],
          lastSeen: device.lastConnected,
          connected: false,
          enabled: device.enabled,
          personId: device.personId
        });
      });
      
      // Add or update with discovered devices
      if (allDiscoveredDevices.length > 0) {
        console.log(`[DeviceListScreen] Processing ${allDiscoveredDevices.length} discovered devices`);
        
        allDiscoveredDevices.forEach(device => {
          if (!device || !device.id) return;
          
          // Check if device already exists in the combined list
          const existingIndex = combinedDevices.findIndex(d => d.id === device.id);
          
          if (existingIndex >= 0) {
            // Update existing device
            const existingDevice = combinedDevices[existingIndex];
            const wasConnected = existingDevice.connected;
            
            const updatedDevice: DeviceListItem = {
              ...combinedDevices[existingIndex],
              name: device.name || combinedDevices[existingIndex].name,
              type: device.type || combinedDevices[existingIndex].type,
              address: device.address || combinedDevices[existingIndex].address,
              port: device.port || combinedDevices[existingIndex].port,
              capabilities: device.capabilities || combinedDevices[existingIndex].capabilities,
              lastSeen: Date.now(),
              connected: true,
              enabled: true,
              redLedStatus: device.type === 'ESP32' || device.id.startsWith('esp32-') ? 'unknown' : undefined,
              blueLedStatus: device.type === 'ESP32' || device.id.startsWith('esp32-') ? 'unknown' : undefined,
              isDiscovering: isDiscoveryRunning && (device.type === 'ESP32' || device.id.startsWith('esp32-'))
            };
            
            // Log connectivity changes
            if (!wasConnected && updatedDevice.connected) {
              console.log(`[DeviceListScreen] ✅ Device ${device.id} came online`);
            }
            
            // Handle potential ownerId property from the device discovery model
            if ('ownerId' in device) {
              updatedDevice.ownerId = device.ownerId;
            }
            
            combinedDevices[existingIndex] = updatedDevice;
          } else {
            // Add new device
            const newDevice: DeviceListItem = {
              id: device.id,
              name: device.name || device.id,
              type: device.type || (device.id.startsWith('esp32-') ? 'ESP32' : 
                    device.id.startsWith('mobile-') ? 'Mobile' : 'Unknown'),
              address: device.address || 'Unknown',
              port: device.port || 0,
              capabilities: device.capabilities || [],
              lastSeen: Date.now(),
              connected: true,
              enabled: true,
              redLedStatus: device.type === 'ESP32' || device.id.startsWith('esp32-') ? 'unknown' : undefined,
              blueLedStatus: device.type === 'ESP32' || device.id.startsWith('esp32-') ? 'unknown' : undefined,
              isDiscovering: isDiscoveryRunning && (device.type === 'ESP32' || device.id.startsWith('esp32-'))
            };
            
            console.log(`[DeviceListScreen] 🆕 New device discovered: ${device.id}`);
            
            // Handle potential ownerId property from the device discovery model
            if ('ownerId' in device) {
              newDevice.ownerId = device.ownerId;
            }
            
            combinedDevices.push(newDevice);
          }
        });
      }
      
      // Sort devices: connected first, then by last seen
      combinedDevices.sort((a, b) => {
        if (a.connected !== b.connected) {
          return a.connected ? -1 : 1;
        }
        
        if (a.lastSeen && b.lastSeen) {
          return b.lastSeen - a.lastSeen;
        }
        
        return a.name.localeCompare(b.name);
      });
      
      // Apply device timeout logic - mark devices as disconnected if not seen recently
      const currentTime = Date.now();
      const devicesWithTimeout = combinedDevices.map(device => {
        if (device.connected && device.lastSeen) {
          const timeSinceLastSeen = currentTime - device.lastSeen;
          if (timeSinceLastSeen > DEVICE_TIMEOUT_MS) {
            console.log(`[DeviceListScreen] ⏰ Device ${device.id} (${device.name}) timed out (${Math.round(timeSinceLastSeen/1000)}s since last seen), marking as disconnected`);
            return {
              ...device,
              connected: false
            };
          }
        }
        return device;
      });
      
      setDevices(devicesWithTimeout);
      console.log(`[DeviceListScreen] Loaded ${devicesWithTimeout.length} devices (${devicesWithTimeout.filter(d => d.connected).length} connected)`);
      
      // Request LED status from ESP32 devices (only for newly discovered devices or those with unknown status)
      devicesWithTimeout.forEach(device => {
        if (device.type === 'ESP32' && device.connected) {
          const lastRequestTime = ledStatusRequestCache.current.get(device.id) || 0;
          const timeSinceLastRequest = currentTime - lastRequestTime;
          
          // Only request status if:
          // 1. We've never requested it before, OR
          // 2. It's been more than 30 seconds since last request, OR
          // 3. Status is completely unknown (both red and blue)
          const shouldRequestStatus = 
            lastRequestTime === 0 || 
            timeSinceLastRequest >= LED_STATUS_CACHE_DURATION ||
            (device.redLedStatus === 'unknown' && device.blueLedStatus === 'unknown');
            
          if (shouldRequestStatus) {
            console.log(`[DeviceListScreen] Requesting LED status for ${device.id} (last request: ${timeSinceLastRequest}ms ago)`);
            
            // Update cache to prevent redundant requests
            ledStatusRequestCache.current.set(device.id, currentTime);
            
            // Request LED status in background, don't await to avoid blocking UI
            requestLEDStatus(device).catch(error => {
              console.log(`[DeviceListScreen] Background LED status request failed for ${device.id}:`, error);
              // Remove from cache on failure so it can be retried
              ledStatusRequestCache.current.delete(device.id);
            });
          } else {
            console.log(`[DeviceListScreen] Skipping LED status request for ${device.id} (cached, ${timeSinceLastRequest}ms ago)`);
          }
        }
      });
    } catch (error) {
      console.error('[DeviceListScreen] Error loading devices:', error);
    } finally {
      isUpdatingRef.current = false;
    }
  }, [deviceSettings, getDevices, isDiscoveryRunning]);
  
  // ONE-TIME INITIALIZATION EFFECT - runs only once at mount
  useEffect(() => {
    // Initial load - runs only once
    console.log('[DeviceListScreen] Initial setup running...');
    
    // Load initial data
    loadDevices();
    
    // Set initial discovery status
    setIsDiscoveryRunning(!!deviceSettings?.discoveryEnabled);
    
    // Set up event listeners for device discovery
    const discoveryModel = discoveryModelRef.current;
    if (!discoveryModel) return;
    
    console.log('[DeviceListScreen] Setting up event listeners');
    
    // Store unsubscribe functions for cleanup
    const unsubscribers: Array<() => void> = [];
    
    // Device discovered event
    try {
      const onDeviceDiscovered = discoveryModel.onDeviceDiscovered.listen(() => {
        console.log('[DeviceListScreen] 🔍 Device discovered event triggered');
        if (!isUpdatingRef.current) loadDevices();
      });
      unsubscribers.push(() => {
        try {
          onDeviceDiscovered();
        } catch (error) {
          console.error('[DeviceListScreen] Error unsubscribing from onDeviceDiscovered:', error);
        }
      });
    } catch (error) {
      console.error('[DeviceListScreen] Error setting up onDeviceDiscovered listener:', error);
    }
    
    // Device updated event
    try {
      const onDeviceUpdated = discoveryModel.onDeviceUpdated.listen(() => {
        console.log('[DeviceListScreen] 🔄 Device updated event triggered');
        if (!isUpdatingRef.current) loadDevices();
      });
      unsubscribers.push(() => {
        try {
          onDeviceUpdated();
        } catch (error) {
          console.error('[DeviceListScreen] Error unsubscribing from onDeviceUpdated:', error);
        }
      });
    } catch (error) {
      console.error('[DeviceListScreen] Error setting up onDeviceUpdated listener:', error);
    }
    
    // Device lost event
    try {
      const onDeviceLost = discoveryModel.onDeviceLost.listen(() => {
        console.log('[DeviceListScreen] ❌ Device lost event triggered');
        if (!isUpdatingRef.current) loadDevices();
      });
      unsubscribers.push(() => {
        try {
          onDeviceLost();
        } catch (error) {
          console.error('[DeviceListScreen] Error unsubscribing from onDeviceLost:', error);
        }
      });
    } catch (error) {
      console.error('[DeviceListScreen] Error setting up onDeviceLost listener:', error);
    }
    
    // Discovery started event
    try {
      const onDiscoveryStarted = discoveryModel.onDiscoveryStarted.listen(() => {
        if (!isUpdatingRef.current) setIsDiscoveryRunning(true);
      });
      unsubscribers.push(() => {
        try {
          onDiscoveryStarted();
        } catch (error) {
          console.error('[DeviceListScreen] Error unsubscribing from onDiscoveryStarted:', error);
        }
      });
    } catch (error) {
      console.error('[DeviceListScreen] Error setting up onDiscoveryStarted listener:', error);
    }
    
    // Discovery stopped event
    try {
      const onDiscoveryStopped = discoveryModel.onDiscoveryStopped.listen(() => {
        if (!isUpdatingRef.current) setIsDiscoveryRunning(false);
      });
      unsubscribers.push(() => {
        try {
          onDiscoveryStopped();
        } catch (error) {
          console.error('[DeviceListScreen] Error unsubscribing from onDiscoveryStopped:', error);
        }
      });
    } catch (error) {
      console.error('[DeviceListScreen] Error setting up onDiscoveryStopped listener:', error);
    }
    
    // Set up permanent LED status broadcast listener
    try {
      const quicModel = QuicModel.getInstance();
      if (quicModel) {
        // Add permanent service handler for LED status broadcasts (service type 3)
        const handleLEDStatusBroadcast = (data: any, rinfo: any) => {
          let messageStr: string = '';
          try {
            // Handle different data formats (Buffer, Uint8Array, Array)
            
            if (Buffer.isBuffer(data)) {
              // Skip service type byte and convert to string
              messageStr = data.slice(1).toString('utf8');
            } else if (data instanceof Uint8Array) {
              // Convert Uint8Array to string, skip service type byte
              messageStr = Buffer.from(data).slice(1).toString('utf8');
            } else if (Array.isArray(data)) {
              // Convert array of bytes to string, skip service type byte
              messageStr = Buffer.from(data).slice(1).toString('utf8');
            } else if (typeof data === 'string') {
              messageStr = data;
            } else {
              return; // Skip unknown data types
            }
            
            console.log(`[DeviceListScreen] Received LED broadcast from ${rinfo.address}: ${messageStr}`);
            
            // Safety check: if JSON doesn't start with {, try to fix it
            if (messageStr && !messageStr.startsWith('{') && messageStr.includes('"type"')) {
              console.log(`[DeviceListScreen] Fixing malformed JSON by adding opening brace`);
              messageStr = '{' + messageStr;
            }
            
            const response = JSON.parse(messageStr);
            
            if (response.type === 'led_status') {
              if (response.status === 'auto_resume') {
                console.log(`[DeviceListScreen] LED auto-resume broadcast: Blue=${response.blue_led}`);
              } else if (response.status === 'success') {
                console.log(`[DeviceListScreen] LED command response: Blue=${response.blue_led}`);
              } else {
                console.log(`[DeviceListScreen] LED status update: Blue=${response.blue_led} (status: ${response.status})`);
              }
              
              // Find and update the device that sent this response/broadcast
              setDevices(prevDevices => 
                prevDevices.map(d => 
                  d.address === rinfo.address && d.type === 'ESP32'
                    ? { 
                        ...d, 
                        blueLedStatus: response.blue_led === 'on' ? 'on' : 'off'
                      }
                    : d
                )
              );
            }
          } catch (parseError) {
            console.error(`[DeviceListScreen] Error parsing LED broadcast:`, parseError);
            console.error(`[DeviceListScreen] Raw messageStr was: "${messageStr}"`);
          }
        };
        
        // Add the permanent service handler
        quicModel.addService(3, handleLEDStatusBroadcast);
        
        // Add cleanup function
        unsubscribers.push(() => {
          try {
            quicModel.removeService(3);
          } catch (error) {
            console.error('[DeviceListScreen] Error removing LED service handler:', error);
          }
        });
      }
    } catch (error) {
      console.error('[DeviceListScreen] Error setting up LED broadcast listener:', error);
    }
    
    // Set up periodic cleanup of timed-out devices
    const deviceTimeoutInterval = setInterval(() => {
      if (!isUpdatingRef.current) {
        console.log('[DeviceListScreen] 🕐 Running periodic device timeout check');
        loadDevices(); // This will apply timeout logic and update connected status
      }
    }, 30000); // Check every 30 seconds
    
    // Add cleanup for the interval
    unsubscribers.push(() => {
      clearInterval(deviceTimeoutInterval);
    });
    
    // Return cleanup function
    return () => {
      console.log('[DeviceListScreen] Cleaning up event listeners');
      try {
        unsubscribers.forEach((unsubscribe, index) => {
          try {
            unsubscribe();
          } catch (error) {
            console.error(`[DeviceListScreen] Error calling unsubscriber ${index}:`, error);
          }
        });
      } catch (error) {
        console.error('[DeviceListScreen] Error during event listener cleanup:', error);
      }
    };
  }, []);
  
  // Update discovery status when settings change, but with manual dependency tracking
  const deviceEnabledRef = useRef(deviceSettings?.discoveryEnabled);
  useEffect(() => {
    const currentEnabled = !!deviceSettings?.discoveryEnabled;
    
    // Only update if the value actually changed
    if (deviceEnabledRef.current !== currentEnabled) {
      deviceEnabledRef.current = currentEnabled;
      console.log(`[DeviceListScreen] Settings changed - discovery enabled: ${currentEnabled}`);
      
      if (!isUpdatingRef.current) {
        isUpdatingRef.current = true;
        setIsDiscoveryRunning(currentEnabled);
        isUpdatingRef.current = false;
      }
    }
  }, [deviceSettings]);
  
  // Ensure UI state is always consistent with discovery model state
  useEffect(() => {
    if (!isUpdatingRef.current && discoveryModelRef.current) {
      const model = discoveryModelRef.current;
      // Only if the model exposes isDiscovering, use it to check the actual state
      if (typeof model.isDiscovering === 'function') {
        const isModelDiscovering = model.isDiscovering();
        if (isModelDiscovering !== isDiscoveryRunning) {
          console.log(`[DeviceListScreen] Sync: Discovery model state (${isModelDiscovering}) differs from UI state (${isDiscoveryRunning}), updating UI`);
          setIsDiscoveryRunning(isModelDiscovering);
        }
      }
    }
  }, [isDiscoveryRunning]);

  /**
   * Refresh device list
   */
  const handleRefresh = useCallback(async () => {
    if (isUpdatingRef.current) {
      return;
    }
    
    setRefreshing(true);
    await loadDevices();
    setRefreshing(false);
  }, [loadDevices]);
  
  /**
   * Toggle device enabled state and handle ownership credentialing
   */
  const handleToggleDeviceEnabled = useCallback(async (device: DeviceListItem, currentValue: boolean) => {
    const discoveryModel = discoveryModelRef.current;
    if (!discoveryModel) {
      console.error('[DeviceListScreen] DeviceDiscoveryModel not available.');
      Alert.alert(t('error.title'), t('error.discoveryModel'));
      return;
    }

    const isTurningOn = !currentValue; // The new desired state is ON

    if (isTurningOn) {
      // Ask for confirmation before sending credentials
      Alert.alert(
        t('credential.title') || 'Credential Device',
        t('credential.confirm') || `Would you like to send a credential to ${device.name}?`,
        [
          {
            text: t('common:cancel') || 'Cancel',
            style: 'cancel',
            onPress: () => console.log('[DeviceListScreen] Credential operation canceled by user')
          },
          {
            text: t('common:ok') || 'OK',
            onPress: async () => {
              try {
                // Get current user's Person ID securely
                const ownerPersonId = getInstanceOwnerIdHash() as SHA256IdHash<Person>;
                if (!ownerPersonId) {
                  throw new Error('Could not retrieve instance owner Person ID.');
                }

                console.log(`[DeviceListScreen] Attempting to issue ownership VC to ${device.id} for owner ${ownerPersonId}`);
                
                // Get LeuteModel from ModelService 
                const leuteModel = ModelService.getLeuteModel();
                if (!leuteModel) {
                  throw new Error('LeuteModel not available. Ensure the app is fully initialized.');
                }
                
                // Initialize the credential model with LeuteModel
                const credentialModel = await VerifiableCredentialModel.ensureInitialized(leuteModel);
                
                // Create an ownership credential
                const credential = await credentialModel.createDeviceOwnershipCredential(
                  ownerPersonId,
                  device.id,
                  device.type || 'ESP32',
                  undefined, // device MAC - optional
                  undefined  // expiration date - optional
                );
                
                console.log(`[DeviceListScreen] Created ownership credential: ${credential.id}`);

                // Send the credential to the device and wait for ESP32 confirmation
                const success = await credentialModel.sendCredentialToDevice(
                  credential,
                  device.address,
                  device.port
                );

                if (!success) {
                  throw new Error('ESP32 device did not confirm ownership. Please try again.');
                }

                console.log(`[DeviceListScreen] ESP32 confirmed credential acceptance at ${device.address}:${device.port}`);
                
                // Only register the device owner AFTER ESP32 confirms ownership
                await discoveryModel.registerDeviceOwner(device.id, ownerPersonId);

                console.log(`[DeviceListScreen] Ownership process completed for device ${device.id} - ESP32 confirmed ownership`);
                
                // Refresh the list to show potential changes (like ownerId)
                if (!isUpdatingRef.current) {
                  await loadDevices();
                }
              } catch (error: any) {
                console.error(`[DeviceListScreen] Error with ownership VC for ${device.id}:`, error);
                Alert.alert(
                  t('error.title'),
                  `${t('error.issueVCFailed')}: ${error.message || 'Unknown error'}`
                );
              }
            }
          }
        ]
      );
      return;
    } else {
      // --- Handle Toggling OFF ---
      console.log(`[DeviceListScreen] Toggle turned OFF for ${device.id}. Implement revocation if needed.`);
    }

    // Refresh the list to show potential changes (like ownerId)
    if (!isUpdatingRef.current) {
      await loadDevices();
    }

  }, [loadDevices, t]);
  
  /**
   * Remove device
   */
  const handleRemoveDevice = useCallback((deviceId: string, deviceName: string) => {
    Alert.alert(
      t('remove.title'),
      t('remove.confirm', { name: deviceName }),
      [
        {
          text: t('common:cancel'),
          style: 'cancel'
        },
        {
          text: t('common:remove'),
          style: 'destructive',
          onPress: async () => {
            try {
              await removeDevice(deviceId);
              
              // Only refresh if not already updating
              if (!isUpdatingRef.current) {
                await loadDevices();
              }
            } catch (error) {
              console.error('[DeviceListScreen] Error removing device:', error);
              Alert.alert(
                t('error.title'),
                t('error.remove')
              );
            }
          }
        }
      ]
    );
  }, [removeDevice, loadDevices, t]);
  
  /**
   * Toggle discovery
   */
  const handleToggleDiscovery = useCallback(async () => {
    // Prevent multiple updates
    if (isUpdatingRef.current) {
      console.log('[DeviceListScreen] Skipping toggle - update already in progress');
      return;
    }
    
    try {
      isUpdatingRef.current = true;
      console.log('[DeviceListScreen] Toggling discovery...');
      
      // First update local state immediately for better UI responsiveness
      const newDiscoveryState = !isDiscoveryRunning;
      setIsDiscoveryRunning(newDiscoveryState);
      
      // Then call the actual toggle function
      await toggleDiscovery();
      console.log('[DeviceListScreen] Toggle completed successfully');
      
      // Check if the new state matches what we expect
      if (deviceSettings?.discoveryEnabled !== newDiscoveryState) {
        console.warn(`[DeviceListScreen] Unexpected state after toggle: 
          expected=${newDiscoveryState}, actual=${deviceSettings?.discoveryEnabled}`);
      }
      
      // Discovery state will be updated via events or deviceSettings change
    } catch (error) {
      console.error('[DeviceListScreen] Error toggling discovery:', error);
      // Revert the local state if there was an error
      setIsDiscoveryRunning(!!deviceSettings?.discoveryEnabled);
      Alert.alert(
        t('error.title'),
        t('error.toggleDiscovery')
      );
    } finally {
      isUpdatingRef.current = false;
    }
  }, [toggleDiscovery, isDiscoveryRunning, deviceSettings, t]);
  
  /**
   * Handle search query change
   */
  const handleSearchChange = useCallback((query: string) => {
    setSearchQuery(query);
  }, []);
  
  /**
   * Toggle type filter
   */
  const handleToggleTypeFilter = useCallback((type: string) => {
    setFilterType(filterType === type ? null : type);
  }, [filterType]);

  /**
   * Connect to device
   */
  const handleConnectToDevice = useCallback((device: DeviceListItem) => {
    // For now, just log - we'll implement this later
    console.log(`[DeviceListScreen] Connecting to device: ${device.id}`);
    Alert.alert(
      t('connect.title'),
      t('connect.inProgress', { name: device.name }),
      [{ text: t('common:ok') }]
    );
  }, [t]);
  
  /**
   * View device details
   */
  const handleViewDeviceDetails = useCallback((device: DeviceListItem) => {
    // For now, just show an alert with device details
    Alert.alert(
      t('details.title'),
      `ID: ${device.id}
Type: ${device.type}
Address: ${device.address}:${device.port}
Connected: ${device.connected ? 'Yes' : 'No'}
Enabled: ${device.enabled ? 'Yes' : 'No'}
Capabilities: ${device.capabilities.join(', ') || 'None'}
Last seen: ${device.lastSeen ? new Date(device.lastSeen).toLocaleString() : 'Never'}`,
      [{ text: t('common:ok') }]
    );
  }, [t]);
  
  /**
   * Request LED status from ESP32 device
   */
  const requestLEDStatus = useCallback(async (device: DeviceListItem) => {
    if (device.type !== 'ESP32') {
      return; // Only ESP32 devices have LEDs
    }
    
    try {
      console.log(`[DeviceListScreen] Requesting LED status from ESP32 device: ${device.id}`);
      
      // Get QuicModel instance
      const quicModel = QuicModel.getInstance();
      if (!quicModel.isInitialized()) {
        await quicModel.init();
      }
      
      // Create LED status request packet
      const statusRequest = {
        type: 'led_control',
        command: 'status',
        device_id: device.id,
        timestamp: Date.now()
      };
      
      // Create unified service packet with service type 3 for LED control
      const serviceType = 3; // LED control service type
      const commandJson = JSON.stringify(statusRequest);
      const servicePacket = Buffer.concat([
        Buffer.from([serviceType]), // Service type byte (3 = LED control)
        Buffer.from(commandJson)     // JSON payload
      ]);
      
      // Set up promise to wait for LED status response
      const responsePromise = new Promise<boolean>((resolve) => {
        const timeoutId = setTimeout(() => {
          console.log(`[DeviceListScreen] Timeout waiting for LED response from ${device.address}`);
          resolve(false);
        }, 500); // 500ms timeout for local network operations
        
        // The persistent service handler will handle all LED responses
        // No need to add/remove handlers here since it's already set up
      });
      
      // Send LED status request to ESP32
      await quicModel.send(servicePacket, device.address, 49497);
      console.log(`[DeviceListScreen] LED status request sent to ${device.id}`);
      
      // Wait for response
      await responsePromise;
      
    } catch (error) {
      console.error(`[DeviceListScreen] Error requesting LED status from device ${device.id}:`, error);
      // Don't show alert for status requests as they're background operations
    }
  }, []);

  /**
   * Toggle ESP32 Blue LED status
   */
  const handleToggleBlueLED = useCallback(async (device: DeviceListItem) => {
    if (device.type !== 'ESP32') {
      return; // Only ESP32 devices have LEDs
    }
    
    try {
      console.log(`[DeviceListScreen] Toggling Blue LED for ESP32 device: ${device.id}`);
      
      // Get QuicModel instance
      const quicModel = QuicModel.getInstance();
      if (!quicModel.isInitialized()) {
        await quicModel.init();
      }
      
      // Determine new LED state
      const currentStatus = device.blueLedStatus || 'unknown';
      const newStatus = currentStatus === 'on' ? 'blue_off' : 'blue_on';
      
      // Create LED control packet
      const ledCommand = {
        type: 'led_control',
        command: newStatus,
        device_id: device.id,
        timestamp: Date.now()
      };
      
      console.log(`[DeviceListScreen] Sending Blue LED ${newStatus} command to ${device.address}:49497`);
      
      // Create unified service packet with service type 3 for LED control
      const serviceType = 3; // LED control service type
      const commandJson = JSON.stringify(ledCommand);
      const servicePacket = Buffer.concat([
        Buffer.from([serviceType]), // Service type byte (3 = LED control)
        Buffer.from(commandJson)     // JSON payload
      ]);
      
      // Set up promise to wait for LED status response
      const responsePromise = new Promise<boolean>((resolve) => {
        const timeoutId = setTimeout(() => {
          console.log(`[DeviceListScreen] Timeout waiting for LED response from ${device.address}`);
          resolve(false);
        }, 500); // 500ms timeout for local network operations
        
        // The persistent service handler will handle all LED responses
        // No need to add/remove handlers here since it's already set up
      });
      
      // Send LED command to ESP32
      await quicModel.send(servicePacket, device.address, 49497);
      console.log(`[DeviceListScreen] LED command sent, waiting for response...`);
      
      // Wait for response
      const success = await responsePromise;
      
      if (!success) {
        console.warn(`[DeviceListScreen] No response received from ESP32 for LED command`);
      }
      
    } catch (error) {
      console.error(`[DeviceListScreen] Error toggling Blue LED for device ${device.id}:`, error);
      Alert.alert(
        t('error.title'),
        `Failed to toggle Blue LED: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }, [t]);
  
  /**
   * Get icon for device type
   */
  const getDeviceIcon = useCallback((type: string) => {
    switch (type.toLowerCase()) {
      case 'esp32':
        // For ESP32, we'll show LED controls instead of an icon
        return 'led-outline';
      case 'mobile':
        return 'cellphone';
      case 'desktop':
        return 'desktop-classic';
      case 'tablet':
        return 'tablet';
      case 'watch':
        return 'watch';
      default:
        return 'devices';
    }
  }, []);
  
  /**
   * Render device item
   */
  const renderDeviceItem = useCallback(({ item }: { item: DeviceListItem }) => {
    const icon = getDeviceIcon(item.type);
    const lastSeen = item.lastSeen
      ? new Date(item.lastSeen).toLocaleString()
      : t('neverSeen');

    // Add owner info to description if available
    const ownerInfo = item.ownerId ? `\n${t('owner')}: ${item.ownerId.substring(0, 10)}...` : '';
    const description = `${t('type')}: ${item.type} • ${item.connected ? t('online') : t('offline')}\n${item.address}:${item.port} • ${t('lastSeen')}: ${lastSeen}${ownerInfo}`;

    // Determine switch state based on ownership
    const currentUserPersonId = getInstanceOwnerIdHash() as SHA256IdHash<Person>;
    const isOwnedByCurrentUser = item.ownerId === currentUserPersonId;
    const isOwnedBySomeoneElse = !!item.ownerId && item.ownerId !== currentUserPersonId;

    // Switch should be ON when owned by current user, OFF when not owned
    const switchValue = isOwnedByCurrentUser;
    // Disable switch only when owned by someone else (not when owned by current user)
    const switchDisabled = isLoading || isOwnedBySomeoneElse;

    return (
      <Surface style={themedStyles.card} elevation={1}>
        <List.Item
          title={item.name}
          description={description}
          descriptionNumberOfLines={3} // Increased lines for owner info
          left={() => (
            <Pressable onPress={() => handleViewDeviceDetails(item)} style={{ paddingHorizontal: 16, justifyContent: 'center' }}>
              {/* LED Controls for ESP32 devices - Replace flash icon */}
              {item.type === 'ESP32' ? (
                <View style={{ 
                  flexDirection: 'column', 
                  alignItems: 'center', 
                  justifyContent: 'center',
                  gap: 4 
                }}>
                  {/* Red LED - Shows Device Connection Status (not controllable) */}
                  <View
                    style={{
                      padding: 6,
                      justifyContent: 'center',
                      alignItems: 'center'
                    }}
                  >
                    <View
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 7,
                        backgroundColor: 
                          item.connected ? '#FF4444' : '#FFFFFF', // Red when connected, white when disconnected
                        borderWidth: 1.5,
                        borderColor: 
                          item.connected ? '#CC0000' : '#CCCCCC',
                        shadowColor: item.connected ? '#FF4444' : 'transparent',
                        shadowOffset: { width: 0, height: 0 },
                        shadowOpacity: item.connected ? 0.8 : 0,
                        shadowRadius: 6,
                        elevation: item.connected ? 6 : 0
                      }}
                    />
                  </View>
                  
                  {/* Blue LED Control - Controllable */}
                  <Pressable
                    onPress={() => handleToggleBlueLED(item)}
                    style={{
                      padding: 6,
                      justifyContent: 'center',
                      alignItems: 'center'
                    }}
                    disabled={isLoading}
                  >
                    <View
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 7,
                        backgroundColor: 
                          item.blueLedStatus === 'on' ? '#0066FF' : // Blue when ON
                          item.blueLedStatus === 'off' ? '#FFFFFF' : // White when OFF
                          '#888888', // Gray when unknown
                        borderWidth: 1.5,
                        borderColor: 
                          item.blueLedStatus === 'on' ? '#0044CC' :
                          item.blueLedStatus === 'off' ? '#CCCCCC' :
                          '#666666',
                        shadowColor: item.blueLedStatus === 'on' ? '#0066FF' : 'transparent',
                        shadowOffset: { width: 0, height: 0 },
                        shadowOpacity: item.blueLedStatus === 'on' ? 0.8 : 0,
                        shadowRadius: 6,
                        elevation: item.blueLedStatus === 'on' ? 6 : 0
                      }}
                    />
                  </Pressable>
                </View>
              ) : (
                <MaterialCommunityIcons name={icon} size={24} color={theme.colors.onSurfaceVariant} />
              )}
            </Pressable>
          )}
          right={() => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Switch
                value={switchValue} // Control visual state - always starts OFF
                onValueChange={() => handleToggleDeviceEnabled(item, switchValue)} // Pass item and current visual value
                disabled={switchDisabled} // Disable if loading or already owned
              />
              <IconButton
                icon="delete"
                iconColor={MD3Colors.error50}
                size={20}
                onPress={() => handleRemoveDevice(item.id, item.name)}
                disabled={isLoading}
              />
            </View>
          )}
          onPress={() => handleViewDeviceDetails(item)} // Whole item press shows details
          style={{ paddingVertical: 8 }}
        />
      </Surface>
    );
  }, [themedStyles, isLoading, t, getDeviceIcon, handleToggleDeviceEnabled, handleRemoveDevice, handleViewDeviceDetails, handleToggleBlueLED]);
  
  /**
   * Render device types filter chips
   */
  const renderDeviceTypeFilters = useMemo(() => {
    // Get unique device types
    const deviceTypes = [...new Set(devices.map(device => device.type))];
    
    return (
      <View style={{ flexDirection: 'row', padding: 16, flexWrap: 'wrap' }}>
        <Chip
          selected={filterType === null || filterType === ''}
          onPress={() => setFilterType(null)}
          style={{ marginRight: 8, marginBottom: 8 }}
        >
          {t('allDevices')}
        </Chip>
        {deviceTypes.map(type => (
          <Chip
            key={type}
            selected={filterType === type}
            onPress={() => setFilterType(type)}
            style={{ marginRight: 8, marginBottom: 8 }}
          >
            {type}
          </Chip>
        ))}
      </View>
    );
  }, [devices, filterType, setFilterType, t]);
  
  // Loading state
  if (isLoading && !deviceSettings) {
    return (
      <View style={themedStyles.screenContainer}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={{ fontSize: 17, color: theme.colors.onSurfaceVariant }}>{t('common.loading')}</Text>
      </View>
    );
  }
  
  // Error state
  if (error) {
    return (
      <View style={themedStyles.screenContainer}>
        <Text style={themedStyles.error}>{error}</Text>
        <Button mode="contained" onPress={handleRefresh} style={themedStyles.buttonPrimary}>
          {t('common.retry')}
        </Button>
      </View>
    );
  }
  
  return (
    <View style={[themedStyles.screenContainer, { paddingHorizontal: 16 }]}>
      {/* Discovery status bar */}
      <View style={[
        themedStyles.card,
        isDiscoveryRunning 
          ? { backgroundColor: theme.colors.primaryContainer } 
          : { backgroundColor: theme.colors.errorContainer }
      ]}>
        <View style={themedStyles.rowBetween}>
          <Text style={[
            themedStyles.itemTitle, 
            isDiscoveryRunning 
              ? { color: theme.colors.onPrimaryContainer } 
              : { color: theme.colors.onErrorContainer }
          ]}>
            {isDiscoveryRunning 
              ? t('discoveryActive') 
              : t('discoveryInactive')}
          </Text>
          <Switch
            value={isDiscoveryRunning}
            onValueChange={handleToggleDiscovery}
            color={theme.colors.primary}
          />
        </View>
      </View>
      
      {/* Search and filters */}
      <View style={themedStyles.searchContainer}>
        <Searchbar
          placeholder={t('searchPlaceholder')}
          onChangeText={handleSearchChange}
          value={searchQuery}
          style={themedStyles.searchBar}
        />
      </View>
      
      {devices.length > 0 && renderDeviceTypeFilters}
      
      {/* Device list */}
      <View style={themedStyles.card}>
        <FlatList
          data={filteredDevices}
          renderItem={renderDeviceItem}
          keyExtractor={item => item.id}
          ItemSeparatorComponent={Divider}
          contentContainerStyle={themedStyles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={[theme.colors.primary]}
            />
          }
          ListEmptyComponent={
            <View style={themedStyles.emptyContainer}>
              <Text style={themedStyles.emptyText}>
                {searchQuery || filterType
                  ? t('noMatchingDevices')
                  : isDiscoveryRunning
                    ? t('discoveringDevices')
                    : t('noDevicesFound')}
              </Text>
              {!isDiscoveryRunning && (
                <Button 
                  mode="contained" 
                  onPress={handleToggleDiscovery}
                  style={themedStyles.button}
                >
                  {t('enableDiscovery')}
                </Button>
              )}
            </View>
          }
        />
      </View>
      
      {/* FAB for manual refresh */}
      <FAB
        icon="refresh"
        onPress={handleRefresh}
        disabled={refreshing}
        loading={refreshing}
        style={themedStyles.fab}
        color={theme.colors.onPrimary}
      />
    </View>
  );
}

export default DeviceListScreen; 
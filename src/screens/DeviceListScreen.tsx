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
  
  // Local state
  const [devices, setDevices] = useState<DeviceListItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<string | null>(null);
  const [isDiscoveryRunning, setIsDiscoveryRunning] = useState(false);
  
  // Initialize flag used to prevent multiple updates in a single render cycle
  const isUpdatingRef = React.useRef(false);
  
  // Memoize filtered devices to prevent unnecessary recalculations
  const filteredDevices = useMemo(() => {
    return devices.filter(device => {
      // Apply text search
      const matchesSearch = searchQuery 
        ? device.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          device.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
          device.address.toLowerCase().includes(searchQuery.toLowerCase())
        : true;
      
      // Apply type filter
      const matchesTypeFilter = filterType
        ? device.type === filterType
        : true;
      
      return matchesSearch && matchesTypeFilter;
    });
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
            const updatedDevice: DeviceListItem = {
              ...combinedDevices[existingIndex],
              name: device.name || combinedDevices[existingIndex].name,
              type: device.type || combinedDevices[existingIndex].type,
              address: device.address || combinedDevices[existingIndex].address,
              port: device.port || combinedDevices[existingIndex].port,
              capabilities: device.capabilities || combinedDevices[existingIndex].capabilities,
              lastSeen: Date.now(),
              connected: true
            };
            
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
              enabled: true
            };
            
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
      
      setDevices(combinedDevices);
      console.log(`[DeviceListScreen] Loaded ${combinedDevices.length} devices`);
    } catch (error) {
      console.error('[DeviceListScreen] Error loading devices:', error);
    } finally {
      isUpdatingRef.current = false;
    }
  }, [deviceSettings, getDevices]);
  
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
    const onDeviceDiscovered = discoveryModel.onDeviceDiscovered.listen(() => {
      if (!isUpdatingRef.current) loadDevices();
    });
    unsubscribers.push(() => onDeviceDiscovered());
    
    // Device updated event
    const onDeviceUpdated = discoveryModel.onDeviceUpdated.listen(() => {
      if (!isUpdatingRef.current) loadDevices();
    });
    unsubscribers.push(() => onDeviceUpdated());
    
    // Device lost event
    const onDeviceLost = discoveryModel.onDeviceLost.listen(() => {
      if (!isUpdatingRef.current) loadDevices();
    });
    unsubscribers.push(() => onDeviceLost());
    
    // Discovery started event
    const onDiscoveryStarted = discoveryModel.onDiscoveryStarted.listen(() => {
      if (!isUpdatingRef.current) setIsDiscoveryRunning(true);
    });
    unsubscribers.push(() => onDiscoveryStarted());
    
    // Discovery stopped event
    const onDiscoveryStopped = discoveryModel.onDiscoveryStopped.listen(() => {
      if (!isUpdatingRef.current) setIsDiscoveryRunning(false);
    });
    unsubscribers.push(() => onDiscoveryStopped());
    
    // Return cleanup function
    return () => {
      console.log('[DeviceListScreen] Cleaning up event listeners');
      unsubscribers.forEach(unsubscribe => unsubscribe());
    };
  }, []); // Empty dependency array - run once at mount only
  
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

                // Send the credential to the device
                const success = await credentialModel.sendCredentialToDevice(
                  credential,
                  device.address,
                  device.port
                );

                if (!success) {
                  throw new Error('Failed to send credential to device.');
                }

                console.log(`[DeviceListScreen] Successfully sent credential to device at ${device.address}:${device.port}`);
                
                // Register the device owner in the discovery model
                await discoveryModel.registerDeviceOwner(device.id, ownerPersonId);

                console.log(`[DeviceListScreen] Ownership process completed for device ${device.id}`);
                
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
   * Get icon for device type
   */
  const getDeviceIcon = useCallback((type: string) => {
    switch (type.toLowerCase()) {
      case 'esp32':
        return 'flash';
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

    // Determine initial toggle state and disabled status
    const currentUserPersonId = getInstanceOwnerIdHash() as SHA256IdHash<Person>;
    const isOwnedByCurrentUser = item.ownerId === currentUserPersonId;
    const isOwnedBySomeoneElse = !!item.ownerId && item.ownerId !== currentUserPersonId;

    const switchValue = false; // Always start OFF visually
    const switchDisabled = isLoading || !!item.ownerId; // Disable if loading or if any ownerId is set

    return (
      <Surface style={themedStyles.card} elevation={1}>
        <List.Item
          title={item.name}
          description={description}
          descriptionNumberOfLines={3} // Increased lines for owner info
          left={() => (
            <Pressable onPress={() => handleViewDeviceDetails(item)} style={{ paddingHorizontal: 16, justifyContent: 'center' }}>
              <MaterialCommunityIcons name={icon} size={24} color={theme.colors.onSurfaceVariant} />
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
  }, [themedStyles, isLoading, t, getDeviceIcon, handleToggleDeviceEnabled, handleRemoveDevice, handleViewDeviceDetails]);
  
  /**
   * Render device types filter chips
   */
  const renderDeviceTypeFilters = useMemo(() => {
    // Get unique device types
    const deviceTypes = [...new Set(devices.map(device => device.type))];
    
    return (
      <View style={{ flexDirection: 'row', padding: 16, flexWrap: 'wrap' }}>
        <Chip
          selected={filterType === ''}
          onPress={() => setFilterType('')}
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
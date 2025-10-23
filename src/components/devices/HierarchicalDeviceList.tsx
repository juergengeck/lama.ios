import React, { useState, useEffect, useCallback } from 'react';
import { View, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Text,
  List,
  IconButton,
  ActivityIndicator,
  useTheme,
  Card,
  Chip,
  Surface,
} from 'react-native-paper';
import { useRouter } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type { Organisation, Department, Room, Device } from '@OneObjectInterfaces';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { DeviceItem, Device as DeviceItemType } from '@src/components/devices/DeviceItem';
import { DeviceModel } from '@src/models/device/DeviceModel';
import { DeviceDiscoveryModel } from '@src/models/network/DeviceDiscoveryModel';
import { getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';
import { DeviceLEDService } from '@src/services/DeviceLEDService';
import { useModelState } from '@src/hooks/useModelState';

interface HierarchicalItem {
  id: SHA256Hash | string; // This will be the hash or device ID
  idHash?: SHA256IdHash; // Identity hash (for versioned objects like organisations)
  type: 'organisation' | 'department' | 'room' | 'device';
  name: string;
  description?: string;
  parentId?: SHA256Hash; // Parent's content hash
  parentIdHash?: SHA256IdHash; // Parent's identity hash (for versioned objects)
  expanded?: boolean;
  children?: HierarchicalItem[];
  data?: Organisation | Department | Room | Device;
}

// Wrapper component to handle async device conversion
const DeviceItemWrapper: React.FC<{
  item: HierarchicalItem;
  level: number;
  currentUserPersonId: string | undefined;
  claimingDevices: Set<string>;
  removingDevices: Set<string>;
  pendingLEDCommands: string[];
  handleToggleOwnership: (device: DeviceItemType) => void;
  handleRemoveDevice: (device: DeviceItemType) => void;
  handleViewDetails: (device: DeviceItemType) => void;
  toggleBlueLED: (device: DeviceItemType) => void;
  handleRetryAuth: (device: DeviceItemType) => void;
  handleAddToRoom: (device: DeviceItemType) => void;
}> = ({
  item,
  level,
  currentUserPersonId,
  claimingDevices,
  removingDevices,
  pendingLEDCommands,
  handleToggleOwnership,
  handleRemoveDevice,
  handleViewDetails,
  toggleBlueLED,
  handleRetryAuth,
  handleAddToRoom
}) => {
  const [device, setDevice] = React.useState<DeviceItemType | null>(null);

  React.useEffect(() => {
    const loadDevice = async () => {
      const deviceData = item.data as Device;
      const deviceId = deviceData.deviceId || item.id as string;

      // Check if item.data has an LED status (from optimistic update)
      // If it does, use that instead of reloading from model
      const localLedStatus = (deviceData as any).blueLedStatus;

      try {
        const deviceModel = DeviceModel.getInstance();
        const runtimeDevice = await deviceModel.getRuntimeDevice(deviceId);

        if (runtimeDevice) {
          setDevice({
            id: runtimeDevice.deviceId,
            name: runtimeDevice.name,
            type: runtimeDevice.deviceType || 'ESP32',
            address: runtimeDevice.address || 'Unknown',
            port: runtimeDevice.port || 49497,
            connected: runtimeDevice.connected || false,
            online: runtimeDevice.online || false,
            ownerId: ((runtimeDevice as any).ownerId || undefined) as string | undefined,
            // Prefer local LED status from optimistic update over model status
            blueLedStatus: localLedStatus || runtimeDevice.blueLedStatus || 'off',
            lastSeen: runtimeDevice.lastSeen,
            isAuthenticated: runtimeDevice.isAuthenticated || false,
            hasValidCredential: runtimeDevice.hasValidCredential,
            publicKey: (runtimeDevice as any).publicKey,
          });
        } else {
          // Fallback
          setDevice({
            id: deviceId,
            name: item.name,
            type: deviceData.deviceType || 'ESP32',
            address: deviceData.address || 'Unknown',
            port: deviceData.port || 49497,
            connected: false,
            online: (deviceData as any).online || false,
            ownerId: ((deviceData as any).ownerId || undefined) as string | undefined,
            blueLedStatus: localLedStatus || 'off',
            lastSeen: deviceData.lastSeen,
            isAuthenticated: false,
            hasValidCredential: deviceData.hasValidCredential,
          });
        }
      } catch (error) {
        console.warn('[DeviceItemWrapper] Error loading device:', error);
      }
    };

    loadDevice();
  }, [item]);

  if (!device) return null;

  const isOwnedByCurrentUser = device.ownerId === currentUserPersonId;
  const isClaiming = claimingDevices.has(device.id);
  const isRemoving = removingDevices.has(device.id);
  const isOwnedBySomeoneElse = !!device.ownerId && !isOwnedByCurrentUser && !isClaiming;
  const isDeviceLoading = isClaiming || isRemoving;
  const isLEDPending = pendingLEDCommands?.includes(device.id) || false;

  return (
    <View style={[styles.itemContainer, { marginLeft: level * 20 }]}>
      <DeviceItem
        device={device}
        isOwnedByCurrentUser={isOwnedByCurrentUser}
        isOwnedBySomeoneElse={isOwnedBySomeoneElse}
        isLoading={isDeviceLoading}
        isLEDPending={isLEDPending}
        onToggleOwnership={handleToggleOwnership}
        onRemove={handleRemoveDevice}
        onViewDetails={handleViewDetails}
        onToggleLED={toggleBlueLED}
        onRetryAuth={handleRetryAuth}
        onAddToRoom={handleAddToRoom}
      />
    </View>
  );
};

export const HierarchicalDeviceList: React.FC = () => {
  const theme = useTheme();
  const router = useRouter();
  const { models } = useInstance();
  const [items, setItems] = useState<HierarchicalItem[]>([]);
  const [unassignedDevices, setUnassignedDevices] = useState<HierarchicalItem[]>([]);
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Track organisation model state using the proper hook
  const organisationModel = models?.appModel?.organisationModel;
  const { isReady: modelReady, error: modelError, isLoading: modelLoading } = useModelState(
    organisationModel,
    'OrganisationModel'
  );

  // Get current user ID
  const currentUserPersonId = getInstanceOwnerIdHash();

  // Track device operations
  const [claimingDevices, setClaimingDevices] = useState<Set<string>>(new Set());
  const [removingDevices, setRemovingDevices] = useState<Set<string>>(new Set());
  const [pendingLEDCommands, setPendingLEDCommands] = useState<string[]>([]);

  const loadHierarchy = useCallback(async () => {
    if (!models?.appModel?.organisationModel) {
      console.error('[HierarchicalDeviceList] OrganisationModel not available');
      setIsLoading(false);
      return;
    }
    
    // Don't try to load if model isn't ready
    const orgState = models.appModel.organisationModel.currentState;
    if (orgState !== 'Initialised') {
      console.log('[HierarchicalDeviceList] Waiting for OrganisationModel to be ready, current state:', orgState);
      return;
    }

    try {
      console.log('[HierarchicalDeviceList] Loading hierarchy...');
      
      const hierarchicalItems: HierarchicalItem[] = [];
      
      // Load all data from OrganisationModel
      console.log('[HierarchicalDeviceList] Fetching organisations...');
      const orgs = await models.appModel.organisationModel.getAllOrganisations();
      console.log('[HierarchicalDeviceList] Fetching departments...');
      const depts = await models.appModel.organisationModel.getAllDepartments();
      console.log('[HierarchicalDeviceList] Fetching rooms...');
      const rooms = await models.appModel.organisationModel.getAllRooms();
      
      console.log('[HierarchicalDeviceList] Query results - Orgs:', orgs?.length || 0, 'Depts:', depts?.length || 0, 'Rooms:', rooms?.length || 0);
      
      // Create maps for quick lookup
      const deptMap = new Map<string, Array<{ hash: SHA256Hash; idHash: SHA256IdHash; department: Department }>>();
      const roomMap = new Map<string, Array<{ hash: SHA256Hash; idHash: SHA256IdHash; room: Room }>>();
      
      // Group departments by organisation
      depts.forEach(item => {
        const orgHash = item.department.organisation;
        if (!deptMap.has(orgHash)) {
          deptMap.set(orgHash, []);
        }
        deptMap.get(orgHash)!.push(item);
      });
      
      // Group rooms by department
      rooms.forEach(item => {
        const deptHash = item.room.department;
        if (!roomMap.has(deptHash)) {
          roomMap.set(deptHash, []);
        }
        roomMap.get(deptHash)!.push(item);
      });
      
      // Build hierarchy
      for (const orgData of orgs) {
        const orgItem: HierarchicalItem = {
          id: orgData.hash,
          idHash: orgData.idHash,
          type: 'organisation',
          name: orgData.organisation.name,
          description: orgData.organisation.description,
          children: [],
          data: orgData.organisation
        };

        // Add departments for this organisation (use idHash for lookup, as departments reference org by idHash)
        const orgDepts = deptMap.get(orgData.idHash) || [];
        for (const deptData of orgDepts) {
          const deptItem: HierarchicalItem = {
            id: deptData.hash,
            idHash: deptData.idHash,
            type: 'department',
            name: deptData.department.name,
            description: deptData.department.description,
            parentId: orgData.hash,
            parentIdHash: orgData.idHash,
            children: [],
            data: deptData.department
          };

          // Add rooms for this department (use idHash for lookup, as rooms reference dept by idHash)
          const deptRooms = roomMap.get(deptData.idHash) || [];
          for (const roomData of deptRooms) {
            const roomItem: HierarchicalItem = {
              id: roomData.hash,
              type: 'room',
              name: roomData.room.name,
              description: roomData.room.description,
              parentId: deptData.hash,
              children: [],
              data: roomData.room
            };
            
            // Load devices for this room
            if (roomData.room.devices && Array.isArray(roomData.room.devices)) {
              // Get devices from DeviceModel
              const deviceModel = DeviceModel.getInstance();

              for (const deviceIdHash of roomData.room.devices) {
                try {
                  // Room.devices stores SHA256IdHash<Device> references (identity hashes)
                  // Use getObjectByIdHash for versioned objects, not getObject
                  const versionedDevice = await getObjectByIdHash<Device>(deviceIdHash as SHA256IdHash<Device>, 'Device');
                  const device = versionedDevice?.obj;

                  if (device && device.$type$ === 'Device') {
                    console.log('[HierarchicalDeviceList] Loaded device from room:', {
                      deviceId: device.deviceId,
                      deviceIdHash,
                      name: device.name
                    });

                    // Get runtime device from DeviceModel (combines stored + discovery state)
                    const runtimeDevice = await deviceModel.getRuntimeDevice(device.deviceId);

                    if (runtimeDevice) {
                      const deviceItem: HierarchicalItem = {
                        id: runtimeDevice.deviceId,
                        type: 'device',
                        name: runtimeDevice.name || runtimeDevice.deviceId,
                        description: `${runtimeDevice.deviceType} - ${runtimeDevice.address || 'No address'}${runtimeDevice.connected ? ' (Connected)' : ' (Not connected)'}`,
                        parentId: roomData.hash,
                        data: runtimeDevice as any as Device // RuntimeDevice extends Device, cast to satisfy type
                      };
                      roomItem.children!.push(deviceItem);
                    } else {
                      // Fallback to stored device data if no runtime data available
                      const deviceItem: HierarchicalItem = {
                        id: device.deviceId,
                        type: 'device',
                        name: device.name,
                        description: `${device.deviceType || 'Unknown'} - ${device.address || 'No address'}`,
                        parentId: roomData.hash,
                        data: device
                      };
                      roomItem.children!.push(deviceItem);
                    }
                  } else {
                    console.warn('[HierarchicalDeviceList] Invalid device object:', deviceIdHash);
                  }
                } catch (error) {
                  console.warn('[HierarchicalDeviceList] Error loading device from hash:', deviceIdHash, error);
                }
              }
            }
            
            deptItem.children!.push(roomItem);
          }
          
          orgItem.children!.push(deptItem);
        }
        
        hierarchicalItems.push(orgItem);
      }
      
      // Sort by creation date (newest first)
      hierarchicalItems.sort((a, b) => {
        const aCreated = (a.data as Organisation)?.created || 0;
        const bCreated = (b.data as Organisation)?.created || 0;
        return bCreated - aCreated;
      });

      // Get all devices from DeviceModel
      const deviceModel = DeviceModel.getInstance();
      const allDevices = await deviceModel.getRuntimeDevices();

      // Find which devices are already assigned to rooms
      const assignedDeviceIds = new Set<string>();

      // Collect device IDs directly from room objects
      for (const roomData of rooms) {
        if (roomData.room.devices && Array.isArray(roomData.room.devices)) {
          for (const deviceId of roomData.room.devices) {
            // Device IDs are stored as strings in the room
            if (typeof deviceId === 'string') {
              assignedDeviceIds.add(deviceId);
            }
          }
        }
      }

      // Filter out unassigned devices
      const unassignedList: HierarchicalItem[] = allDevices
        .filter(device => !assignedDeviceIds.has(device.deviceId))
        .map(device => ({
          id: device.deviceId,
          type: 'device' as const,
          name: device.name || device.deviceId,
          description: `${device.deviceType} - ${device.address || 'No address'}${device.connected ? ' (Connected)' : ' (Not connected)'}`,
          data: device as any as Device // RuntimeDevice extends Device, cast to satisfy type
        }));

      console.log('[HierarchicalDeviceList] Loaded hierarchy:', hierarchicalItems.length);
      console.log('[HierarchicalDeviceList] Unassigned devices:', unassignedList.length);
      setItems(hierarchicalItems);
      setUnassignedDevices(unassignedList);
    } catch (error) {
      console.error('[HierarchicalDeviceList] Error loading hierarchy:', error);
    } finally {
      setIsLoading(false);
      setRefreshing(false);
    }
  }, [models]);

  // Load hierarchy when the model is ready
  useEffect(() => {
    if (modelReady) {
      console.log('[HierarchicalDeviceList] OrganisationModel is ready, loading hierarchy...');
      setIsLoading(true);
      loadHierarchy();
    } else if (!models?.appModel?.organisationModel) {
      console.log('[HierarchicalDeviceList] Waiting for OrganisationModel to be created...');
      setIsLoading(false); // Don't show loading if model doesn't exist
    } else {
      console.log('[HierarchicalDeviceList] Waiting for OrganisationModel to initialize...');
    }
  }, [modelReady]); // Remove loadHierarchy and models from dependencies to avoid infinite loop

  // Auto-expand organizations when items are loaded
  useEffect(() => {
    if (items.length > 0) {
      const orgIds = items.map(item => item.id);
      setExpandedItems(prev => {
        const newSet = new Set(prev);
        orgIds.forEach(id => newSet.add(id));
        return newSet;
      });
    }
  }, [items]);

  // Refresh when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      if (modelReady) {
        loadHierarchy();
      }
    }, [modelReady]) // Remove loadHierarchy from dependencies
  );

  // Listen for device updates to refresh the view
  // ONLY listen to registration and ownership changes - not every update
  useEffect(() => {
    if (!modelReady) return;

    let refreshTimer: NodeJS.Timeout | null = null;

    // Debounced refresh
    const debouncedRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => loadHierarchy(), 500);
    };

    const deviceModel = DeviceModel.getInstance();
    if (!deviceModel) return;

    // Only listen to important events
    const regListener = deviceModel.onDeviceRegistered?.listen(debouncedRefresh);
    const ownListener = deviceModel.onDeviceOwnershipChanged?.listen(debouncedRefresh);

    // Listen to room assignment events
    const assignListener = organisationModel?.onDeviceAssigned?.listen(debouncedRefresh);
    const removeListener = organisationModel?.onDeviceRemoved?.listen(debouncedRefresh);

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      regListener?.remove?.();
      ownListener?.remove?.();
      assignListener?.remove?.();
      removeListener?.remove?.();
    };
  }, [modelReady, organisationModel]); // Add organisationModel to dependencies

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    loadHierarchy();
  }, [loadHierarchy]);

  const toggleExpanded = useCallback((itemId: string) => {
    setExpandedItems(prev => {
      const newSet = new Set(prev);
      if (newSet.has(itemId)) {
        newSet.delete(itemId);
      } else {
        newSet.add(itemId);
      }
      return newSet;
    });
  }, []);

  const handleAddItem = useCallback((parentItem?: HierarchicalItem) => {
    if (!parentItem) {
      // Add organisation
      router.push('/(screens)/devices/create-organisation');
    } else if (parentItem.type === 'organisation') {
      // Add department (use idHash for organisation reference)
      router.push({
        pathname: '/(screens)/devices/create-department',
        params: {
          organisationHash: parentItem.idHash || parentItem.id
        }
      });
    } else if (parentItem.type === 'department') {
      // Add room (use idHash for department reference, parentIdHash for organisation reference)
      router.push({
        pathname: '/(screens)/devices/create-room',
        params: {
          departmentHash: parentItem.idHash || parentItem.id,
          departmentName: parentItem.name,
          organisationHash: parentItem.parentIdHash || parentItem.parentId
        }
      });
    } else if (parentItem.type === 'room') {
      // Add device
      router.push({
        pathname: '/(screens)/devices/add-device',
        params: {
          roomHash: parentItem.id,
          roomName: parentItem.name,
          departmentHash: parentItem.parentId
        }
      });
    }
  }, [router]);

  const getItemIcon = (type: string) => {
    switch (type) {
      case 'organisation': return 'office-building';
      case 'department': return 'briefcase';
      case 'room': return 'door';
      case 'device': return 'devices';
      default: return 'folder';
    }
  };

  const getItemColor = (type: string) => {
    switch (type) {
      case 'organisation': return theme.colors.primary;
      case 'department': return theme.colors.secondary;
      case 'room': return theme.colors.tertiary;
      case 'device': return theme.colors.onSurfaceVariant;
      default: return theme.colors.onSurface;
    }
  };

  // Helper to update device LED status in hierarchy
  const updateDeviceLEDStatus = useCallback((deviceId: string, status: 'on' | 'off' | 'blink') => {
    const updateInHierarchy = (items: HierarchicalItem[]): HierarchicalItem[] => {
      return items.map(item => {
        if (item.type === 'device' && item.id === deviceId && item.data) {
          return {
            ...item,
            data: { ...(item.data as Device), blueLedStatus: status }
          };
        }
        if (item.children) {
          return {
            ...item,
            children: updateInHierarchy(item.children)
          };
        }
        return item;
      });
    };

    setItems(prev => updateInHierarchy(prev));
    setUnassignedDevices(prev => updateInHierarchy(prev));
  }, []);

  // LED toggle implementation - uses shared service with optimistic UI updates
  const toggleBlueLED = useCallback(async (device: DeviceItemType) => {
    setPendingLEDCommands(prev => [...prev, device.id]);

    // Calculate next status
    const currentStatus = device.blueLedStatus || 'off';
    const nextStatus: 'on' | 'off' = currentStatus === 'on' ? 'off' : 'on';

    // Optimistic UI update
    updateDeviceLEDStatus(device.id, nextStatus);

    try {
      const result = await DeviceLEDService.toggleLED(device);
      if (!result.success) {
        console.warn('[HierarchicalDeviceList] LED toggle failed:', result.error);
        // Revert optimistic update on failure
        updateDeviceLEDStatus(device.id, currentStatus);
      }
    } finally {
      setPendingLEDCommands(prev => prev.filter(id => id !== device.id));
    }
  }, [updateDeviceLEDStatus]);

  // Device operation handlers
  const handleToggleOwnership = useCallback(async (device: DeviceItemType) => {
    console.log('[HierarchicalDeviceList] ===== TOGGLE OWNERSHIP START =====');
    console.log('[HierarchicalDeviceList] Device:', {
      id: device.id,
      type: device.type,
      address: device.address,
      port: device.port,
      ownerId: device.ownerId,
      online: device.online,
      connected: device.connected
    });

    try {
      setClaimingDevices(prev => new Set([...prev, device.id]));

      // Use shared ownership service
      const { DeviceOwnershipService } = await import('@src/services/DeviceOwnershipService');
      const result = await DeviceOwnershipService.toggleOwnership(device);

      if (!result.success) {
        console.error('[HierarchicalDeviceList] Ownership toggle failed:', result.error);
        // Don't throw - keep UI in consistent state
      } else {
        console.log('[HierarchicalDeviceList] ===== TOGGLE OWNERSHIP SUCCESS =====');
      }

      // Reload hierarchy
      console.log('[HierarchicalDeviceList] Reloading hierarchy...');
      await loadHierarchy();
    } catch (error) {
      console.error('[HierarchicalDeviceList] ===== TOGGLE OWNERSHIP ERROR =====');
      console.error('[HierarchicalDeviceList] Error:', error);
      console.error('[HierarchicalDeviceList] Stack:', error instanceof Error ? error.stack : 'No stack');
    } finally {
      setClaimingDevices(prev => {
        const next = new Set(prev);
        next.delete(device.id);
        return next;
      });
    }
  }, [loadHierarchy]);

  const handleRemoveDevice = useCallback(async (device: DeviceItemType) => {
    console.log('[HierarchicalDeviceList] Remove device:', device.id);
    setRemovingDevices(prev => new Set([...prev, device.id]));
    try {
      const deviceModel = DeviceModel.getInstance();
      await deviceModel.removeDeviceOwnership(device.id);
      // Reload hierarchy after removal
      await loadHierarchy();
    } catch (error) {
      console.error('[HierarchicalDeviceList] Error removing device:', error);
    } finally {
      setRemovingDevices(prev => {
        const next = new Set(prev);
        next.delete(device.id);
        return next;
      });
    }
  }, [loadHierarchy]);

  const handleViewDetails = useCallback((device: DeviceItemType) => {
    console.log('[HierarchicalDeviceList] View device details:', device.id);
  }, []);

  const handleRetryAuth = useCallback(async (device: DeviceItemType) => {
    console.log('[HierarchicalDeviceList] Retry authentication for:', device.id);
    try {
      const deviceModel = DeviceModel.getInstance();
      const esp32Manager = await deviceModel['_deviceDiscoveryModel']?.getESP32ConnectionManager();

      if (esp32Manager) {
        await esp32Manager.authenticateDevice(device.id, device.address, device.port);
      }
    } catch (error) {
      console.error('[HierarchicalDeviceList] Error retrying auth:', error);
    }
  }, []);

  const handleAddToRoom = useCallback((device: DeviceItemType) => {
    // Navigate to room assignment
    router.push({
      pathname: '/(screens)/devices/room-assignment',
      params: {
        deviceId: device.id,
        deviceName: device.name,
        deviceType: device.type
      }
    });
  }, [router]);

  const renderItem = (item: HierarchicalItem, level: number = 0) => {
    const isExpanded = expandedItems.has(item.id);
    const hasChildren = item.children && item.children.length > 0;
    const canExpand = item.type !== 'device'; // Organizations, departments, and rooms can expand
    const canAddChildren = item.type !== 'device';

    // Render devices using DeviceItem component
    if (item.type === 'device') {
      // Use a wrapper component to handle async conversion
      return <DeviceItemWrapper
        key={item.id}
        item={item}
        level={level}
        currentUserPersonId={currentUserPersonId}
        claimingDevices={claimingDevices}
        removingDevices={removingDevices}
        pendingLEDCommands={pendingLEDCommands}
        handleToggleOwnership={handleToggleOwnership}
        handleRemoveDevice={handleRemoveDevice}
        handleViewDetails={handleViewDetails}
        toggleBlueLED={toggleBlueLED}
        handleRetryAuth={handleRetryAuth}
        handleAddToRoom={handleAddToRoom}
      />;
    }

    // Render organisations, departments, and rooms as before
    return (
      <View key={item.id} style={[styles.itemContainer, { marginLeft: level * 20 }]}>
        <Surface style={[styles.itemSurface, { elevation: level === 0 ? 2 : 1 }]}>
          <List.Item
            title={item.name}
            description={item.description}
            onPress={() => canExpand && toggleExpanded(item.id)}
            style={styles.listItem}
            left={(props) => (
              <View style={styles.leftContainer}>
                {canExpand && (
                  <IconButton
                    {...props}
                    icon={isExpanded ? 'chevron-down' : 'chevron-right'}
                    size={20}
                    onPress={() => toggleExpanded(item.id)}
                  />
                )}
                <List.Icon
                  {...props}
                  icon={getItemIcon(item.type)}
                  color={getItemColor(item.type)}
                  style={!canExpand ? { marginLeft: 28 } : undefined}
                />
              </View>
            )}
            right={(props) => (
              <View style={styles.rightContainer}>
                {hasChildren && (
                  <Chip
                    {...props}
                    mode="outlined"
                    compact
                    style={styles.countChip}
                  >
                    {item.children!.length}
                  </Chip>
                )}
                {canAddChildren && (
                  <IconButton
                    {...props}
                    icon="plus"
                    size={20}
                    mode="contained"
                    containerColor={theme.colors.primaryContainer}
                    iconColor={theme.colors.onPrimaryContainer}
                    onPress={() => handleAddItem(item)}
                    style={styles.addButton}
                  />
                )}
              </View>
            )}
          />
        </Surface>

        {isExpanded && canExpand && (
          <View style={styles.childrenContainer}>
            {hasChildren ? (
              item.children!.map(child => renderItem(child, level + 1))
            ) : (
              <View style={[styles.emptyChildrenContainer, { marginLeft: (level + 1) * 20 }]}>
                <Text style={styles.emptyChildrenText}>
                  {item.type === 'organisation' ? 'No departments yet' :
                   item.type === 'department' ? 'No rooms yet' :
                   'No devices yet'}
                </Text>
              </View>
            )}
          </View>
        )}
      </View>
    );
  };

  // Show loading state while model is initializing or data is loading
  if (modelLoading || !modelReady || isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>Loading device hierarchy...</Text>
        <Text style={[styles.loadingText, { fontSize: 12, marginTop: 8 }]}>
          {modelLoading || !modelReady
            ? 'Initializing organization system...'
            : 'Loading organizations...'}
        </Text>
      </View>
    );
  }

  // Show error state if model failed to initialize
  if (modelError) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>{modelError}</Text>
      </View>
    );
  }
  
  // Show empty state if no model available
  if (!models?.appModel?.organisationModel) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loadingText}>Organization system not available</Text>
      </View>
    );
  }

  return (
    <ScrollView 
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
      }
    >
      {items.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No organisations yet</Text>
          <Text style={styles.emptySubtext}>
            Start by creating an organisation to manage your devices
          </Text>
          <IconButton
            icon="plus"
            mode="contained"
            size={24}
            containerColor={theme.colors.primary}
            iconColor={theme.colors.onPrimary}
            onPress={() => handleAddItem()}
            style={styles.emptyAddButton}
          />
          {/* Debug: Add test data button */}
          {__DEV__ && (
            <IconButton
              icon="test-tube"
              mode="contained"
              size={24}
              containerColor={theme.colors.secondary}
              iconColor={theme.colors.onSecondary}
              onPress={async () => {
                if (models?.appModel?.organisationModel) {
                  console.log('[HierarchicalDeviceList] Creating test organisation...');
                  try {
                    const orgHash = await models.appModel.organisationModel.createOrganisation(
                      'Test Organisation',
                      'A test organisation for debugging'
                    );
                    console.log('[HierarchicalDeviceList] Created test org:', orgHash);

                    // Reload the hierarchy
                    await loadHierarchy();
                  } catch (error) {
                    console.error('[HierarchicalDeviceList] Error creating test org:', error);
                  }
                }
              }}
              style={[styles.emptyAddButton, { marginTop: 16 }]}
            />
          )}
        </View>
      ) : (
        <>
          {items.map(item => renderItem(item))}

          {/* Unassigned Devices Section */}
          {unassignedDevices.length > 0 && (
            <View style={styles.unassignedSection}>
              <Surface style={styles.unassignedHeader}>
                <View style={styles.unassignedHeaderContent}>
                  <List.Icon icon="devices" color={theme.colors.error} />
                  <View style={styles.unassignedHeaderText}>
                    <Text style={styles.unassignedTitle}>Unassigned Devices</Text>
                    <Text style={styles.unassignedSubtitle}>
                      {unassignedDevices.length} device{unassignedDevices.length !== 1 ? 's' : ''} not assigned to any room
                    </Text>
                  </View>
                </View>
              </Surface>

              {unassignedDevices.map(deviceItem => (
                <View key={deviceItem.id} style={styles.unassignedDeviceItem}>
                  <DeviceItemWrapper
                    item={deviceItem}
                    level={0}
                    currentUserPersonId={currentUserPersonId}
                    claimingDevices={claimingDevices}
                    removingDevices={removingDevices}
                    pendingLEDCommands={pendingLEDCommands}
                    handleToggleOwnership={handleToggleOwnership}
                    handleRemoveDevice={handleRemoveDevice}
                    handleViewDetails={handleViewDetails}
                    toggleBlueLED={toggleBlueLED}
                    handleRetryAuth={handleRetryAuth}
                    handleAddToRoom={handleAddToRoom}
                  />
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 32,
  },
  itemContainer: {
    marginBottom: 8,
  },
  itemSurface: {
    borderRadius: 8,
  },
  listItem: {
    paddingVertical: 8,
  },
  leftContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  countChip: {
    marginRight: 4,
  },
  addButton: {
    margin: 0,
  },
  childrenContainer: {
    marginTop: 4,
  },
  emptyChildrenContainer: {
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  emptyChildrenText: {
    fontSize: 14,
    opacity: 0.6,
    fontStyle: 'italic',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
  },
  loadingText: {
    marginTop: 16,
    opacity: 0.7,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 32,
    marginTop: 64,
  },
  emptyText: {
    fontSize: 18,
    opacity: 0.7,
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    opacity: 0.5,
    textAlign: 'center',
    marginBottom: 24,
  },
  emptyAddButton: {
    marginTop: 8,
  },
  unassignedSection: {
    marginTop: 24,
  },
  unassignedHeader: {
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    backgroundColor: 'rgba(255, 0, 0, 0.05)',
  },
  unassignedHeaderContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  unassignedHeaderText: {
    flex: 1,
    marginLeft: 8,
  },
  unassignedTitle: {
    fontSize: 16,
    fontWeight: '600',
  },
  unassignedSubtitle: {
    fontSize: 14,
    opacity: 0.7,
    marginTop: 2,
  },
  unassignedDeviceItem: {
    marginBottom: 8,
    marginLeft: 20,
  },
});
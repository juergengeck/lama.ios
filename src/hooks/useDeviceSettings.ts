import { useState, useEffect, useCallback } from 'react';
import { useSettings } from '@src/providers/app/SettingsProvider';
import { DeviceSettingsService } from '@src/services/DeviceSettingsService';
import type { DeviceSettingsGroup, ESP32DeviceSettings, DeviceConfig } from '@src/types/device';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

/**
 * Hook to use the DeviceSettingsService
 * @returns DeviceSettingsService methods and state
 */
export function useDeviceSettings() {
  const { 
    deviceSettings, 
    deviceConfig,
    updateDeviceSettings,
    updateDeviceConfig,
    isLoading,
    error
  } = useSettings();
  
  const [service, setService] = useState<DeviceSettingsService | null>(null);
  const [localLoading, setLocalLoading] = useState(false);
  
  // Initialize the service
  useEffect(() => {
    if (!deviceSettings) return;
    
    const deviceService = new DeviceSettingsService(
      deviceSettings,
      updateDeviceSettings
    );
    
    setService(deviceService);
    
    return () => {
      // Clean up event listeners
      deviceService.onSettingsChanged.emit = () => {};
      deviceService.onDeviceAdded.emit = () => {};
      deviceService.onDeviceUpdated.emit = () => {};
      deviceService.onDeviceRemoved.emit = () => {};
    };
  }, [deviceSettings, updateDeviceSettings]);
  
  // Toggle discovery
  const toggleDiscovery = useCallback(async () => {
    if (!service || !deviceSettings) return;
    
    try {
      setLocalLoading(true);
      
      // Update both device settings and device config
      await service.setDiscoveryEnabled(!deviceSettings.discoveryEnabled);
      
      await updateDeviceConfig({
        discoveryEnabled: !deviceSettings.discoveryEnabled
      });
    } catch (error) {
      console.error('[useDeviceSettings] Failed to toggle discovery:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [service, deviceSettings, updateDeviceConfig]);
  
  // Toggle auto-connect
  const toggleAutoConnect = useCallback(async () => {
    if (!service || !deviceSettings) return;
    
    try {
      setLocalLoading(true);
      
      // Update both device settings and device config
      await service.setAutoConnect(!deviceSettings.autoConnect);
      
      await updateDeviceConfig({
        autoConnect: !deviceSettings.autoConnect
      });
    } catch (error) {
      console.error('[useDeviceSettings] Failed to toggle auto-connect:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [service, deviceSettings, updateDeviceConfig]);
  
  // Toggle add only connected devices
  const toggleAddOnlyConnectedDevices = useCallback(async () => {
    if (!service || !deviceSettings) return;
    
    try {
      setLocalLoading(true);
      
      // Update both device settings and device config
      await service.setAddOnlyConnectedDevices(!deviceSettings.addOnlyConnectedDevices);
      
      await updateDeviceConfig({
        addOnlyConnectedDevices: !deviceSettings.addOnlyConnectedDevices
      });
    } catch (error) {
      console.error('[useDeviceSettings] Failed to toggle add only connected devices:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [service, deviceSettings, updateDeviceConfig]);
  
  // Update discovery port
  const setDiscoveryPort = useCallback(async (port: number) => {
    if (!service || !deviceSettings) return;
    
    try {
      setLocalLoading(true);
      
      // Update both device settings and device config
      await service.setDiscoveryPort(port);
      
      await updateDeviceConfig({
        discoveryPort: port
      });
    } catch (error) {
      console.error('[useDeviceSettings] Failed to update discovery port:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [service, deviceSettings, updateDeviceConfig]);
  
  // Add device
  const addDevice = useCallback(async (device: ESP32DeviceSettings) => {
    if (!service) return;
    
    try {
      setLocalLoading(true);
      await service.addDevice(device);
    } catch (error) {
      console.error('[useDeviceSettings] Failed to add device:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [service]);
  
  // Update device
  const updateDevice = useCallback(async (deviceId: string, device: Partial<ESP32DeviceSettings>) => {
    if (!service) return;
    
    try {
      setLocalLoading(true);
      await service.updateDevice(deviceId, device);
    } catch (error) {
      console.error('[useDeviceSettings] Failed to update device:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [service]);
  
  // Remove device
  const removeDevice = useCallback(async (deviceId: string) => {
    if (!service) return;
    
    try {
      setLocalLoading(true);
      await service.removeDevice(deviceId);
    } catch (error) {
      console.error('[useDeviceSettings] Failed to remove device:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [service]);
  
  // Associate device with person
  const associateDeviceWithPerson = useCallback(async (deviceId: string, personId: SHA256IdHash<Person>) => {
    if (!service) return;
    
    try {
      setLocalLoading(true);
      await service.associateDeviceWithPerson(deviceId, personId);
    } catch (error) {
      console.error('[useDeviceSettings] Failed to associate device with person:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [service]);
  
  // Disassociate device from person
  const disassociateDeviceFromPerson = useCallback(async (deviceId: string) => {
    if (!service) return;
    
    try {
      setLocalLoading(true);
      await service.disassociateDeviceFromPerson(deviceId);
    } catch (error) {
      console.error('[useDeviceSettings] Failed to disassociate device from person:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [service]);
  
  return {
    // State
    deviceSettings,
    deviceConfig,
    isLoading: isLoading || localLoading,
    error,
    
    // Methods
    toggleDiscovery,
    toggleAutoConnect,
    toggleAddOnlyConnectedDevices,
    setDiscoveryPort,
    addDevice,
    updateDevice,
    removeDevice,
    associateDeviceWithPerson,
    disassociateDeviceFromPerson,
    
    // Service methods
    getDevices: service?.getDevices.bind(service),
    getDevice: service?.getDevice.bind(service),
    getDevicesForPerson: service?.getDevicesForPerson.bind(service)
  };
} 
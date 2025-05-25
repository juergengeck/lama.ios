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
  
  // Initialize the service - now using the global service if available
  useEffect(() => {
    console.log('[useDeviceSettings] ===== SERVICE INITIALIZATION START =====');
    
    if (!deviceSettings) {
      console.log('[useDeviceSettings] No device settings available, skipping service initialization');
      console.log('[useDeviceSettings] ===== SERVICE INITIALIZATION END (SKIPPED) =====');
      return;
    }
    
    // Try to get the existing service from the global app model
    const globalContext = window as any;
    let deviceService: DeviceSettingsService | null = null;
    
    // First check if we can access the existing service from the app model
    if (globalContext.appModel?.getService) {
      try {
        deviceService = globalContext.appModel.getService('deviceSettings');
        if (deviceService) {
          console.log('[useDeviceSettings] Reusing existing DeviceSettingsService from AppModel');
        }
      } catch (error) {
        console.error('[useDeviceSettings] Error accessing service from AppModel:', error);
      }
    }
    
    // Fallback to creating a new service if needed
    if (!deviceService) {
      console.log('[useDeviceSettings] Creating new DeviceSettingsService with settings:', JSON.stringify(deviceSettings));
      deviceService = new DeviceSettingsService(
        deviceSettings,
        updateDeviceSettings
      );
      console.log('[useDeviceSettings] DeviceSettingsService created successfully');
    }
    
    setService(deviceService);
    
    // Register the service with the global context for debugging
    try {
      if (!globalContext.debugServices) {
        globalContext.debugServices = {};
      }
      globalContext.debugServices.deviceSettingsService = deviceService;
      console.log('[useDeviceSettings] Registered service with global context for debugging');
    } catch (error) {
      console.error('[useDeviceSettings] Failed to register service with global context:', error);
    }
    
    console.log('[useDeviceSettings] ===== SERVICE INITIALIZATION END =====');
    
    return () => {
      console.log('[useDeviceSettings] ===== SERVICE CLEANUP START =====');
      
      try {
        // More defensive cleanup - check if the service and methods still exist
        if (deviceService && typeof deviceService === 'object') {
          console.log('[useDeviceSettings] Cleaning up event listeners');
          
          // Safely clean up event listeners
          try {
            if (deviceService.onSettingsChanged && typeof deviceService.onSettingsChanged.emit === 'function') {
              deviceService.onSettingsChanged.emit = () => {};
            }
          } catch (error) {
            console.error('[useDeviceSettings] Error cleaning up onSettingsChanged:', error);
          }
          
          try {
            if (deviceService.onDeviceAdded && typeof deviceService.onDeviceAdded.emit === 'function') {
              deviceService.onDeviceAdded.emit = () => {};
            }
          } catch (error) {
            console.error('[useDeviceSettings] Error cleaning up onDeviceAdded:', error);
          }
          
          try {
            if (deviceService.onDeviceUpdated && typeof deviceService.onDeviceUpdated.emit === 'function') {
              deviceService.onDeviceUpdated.emit = () => {};
            }
          } catch (error) {
            console.error('[useDeviceSettings] Error cleaning up onDeviceUpdated:', error);
          }
          
          try {
            if (deviceService.onDeviceRemoved && typeof deviceService.onDeviceRemoved.emit === 'function') {
              deviceService.onDeviceRemoved.emit = () => {};
            }
          } catch (error) {
            console.error('[useDeviceSettings] Error cleaning up onDeviceRemoved:', error);
          }
        } else {
          console.log('[useDeviceSettings] No valid service to clean up');
        }
        
        // Remove from global context safely
        try {
          if (globalContext?.debugServices?.deviceSettingsService === deviceService) {
            delete globalContext.debugServices.deviceSettingsService;
            console.log('[useDeviceSettings] Removed service from global context');
          }
        } catch (error) {
          console.error('[useDeviceSettings] Failed to remove service from global context:', error);
        }
      } catch (error) {
        console.error('[useDeviceSettings] Error during cleanup:', error);
      }
      
      console.log('[useDeviceSettings] ===== SERVICE CLEANUP END =====');
    };
  }, [deviceSettings, updateDeviceSettings]);
  
  // Toggle discovery
  const toggleDiscovery = useCallback(async () => {
    try {
      console.log('[useDeviceSettings] ===== TOGGLE DISCOVERY START =====');
      console.log('[useDeviceSettings] DEBUG INFO - Toggle initiated at:', new Date().toISOString());
      
      if (!service || !deviceSettings) {
        console.log('[useDeviceSettings] Cannot toggle discovery - service or deviceSettings is null');
        console.log('[useDeviceSettings] service present:', !!service);
        console.log('[useDeviceSettings] deviceSettings present:', !!deviceSettings);
        console.log('[useDeviceSettings] ===== TOGGLE DISCOVERY END (EARLY) =====');
        return;
      }
      
      setLocalLoading(true);
      const newDiscoveryState = !deviceSettings.discoveryEnabled;
      console.log(`[useDeviceSettings] Toggling discovery to ${newDiscoveryState ? 'ON' : 'OFF'} from current state: ${deviceSettings.discoveryEnabled}`);
      console.log(`[useDeviceSettings] Current device settings:`, JSON.stringify(deviceSettings));
      console.log(`[useDeviceSettings] Using DeviceSettingsService instance:`, service);
      
      // First attempt to get the SAME DeviceDiscoveryModel that AppModel is using
      const globalContext = window as any;
      let discoveryModel = null;
      
      // Try different approaches to get the correct model instance
      console.log('[useDeviceSettings] Attempting to get DeviceDiscoveryModel instance');
      
      // Direct approach via AppModel
      if (globalContext.appModel?.deviceDiscoveryModel) {
        discoveryModel = globalContext.appModel.deviceDiscoveryModel;
        console.log('[useDeviceSettings] Found DeviceDiscoveryModel via appModel.deviceDiscoveryModel');
      } 
      // Using service accessor pattern
      else if (globalContext.appModel?.getService) {
        try {
          const appService = globalContext.appModel.getService('deviceDiscovery');
          if (appService) {
            discoveryModel = appService;
            console.log('[useDeviceSettings] Found DeviceDiscoveryModel via appModel.getService');
          }
        } catch (error) {
          console.error('[useDeviceSettings] Error accessing DeviceDiscoveryModel via getService:', error);
        }
      }
      // Static accessor pattern
      else {
        try {
          // Try to get it via the static getInstance method if available
          const DeviceDiscoveryModelClass = globalContext.DeviceDiscoveryModel || 
            (await import('@src/models/network')).DeviceDiscoveryModel;
            
          if (DeviceDiscoveryModelClass?.getInstance) {
            discoveryModel = DeviceDiscoveryModelClass.getInstance();
            console.log('[useDeviceSettings] Found DeviceDiscoveryModel via static getInstance');
          }
        } catch (error) {
          console.error('[useDeviceSettings] Error accessing DeviceDiscoveryModel via static method:', error);
        }
      }
      
      // Diagnostic: Check what we found
      console.log('[useDeviceSettings] DeviceDiscoveryModel found:', !!discoveryModel);
      
      // If turning OFF, stop discovery FIRST before updating settings to avoid race conditions
      if (!newDiscoveryState) {
        console.log(`[useDeviceSettings] Stopping discovery before updating settings (turning OFF)`);
        
        // Wait a moment for UI update
        await new Promise(resolve => setTimeout(resolve, 50));
        
        let stopSuccess = false;
        
        // First attempt: Direct use of the model we found above
        if (discoveryModel) {
          console.log('[useDeviceSettings] Using direct model reference to stop discovery');
          
          try {
            // Just to be sure, force disable it first
            if (discoveryModel && typeof (discoveryModel as any).setForciblyDisabled === 'function') {
              console.log('[useDeviceSettings] Setting forciblyDisabled=true directly');
              (discoveryModel as any).setForciblyDisabled(true);
            }
            
            // Then stop discovery
            if (discoveryModel && typeof (discoveryModel as any).forceStopDiscovery === 'function') {
              console.log('[useDeviceSettings] Calling forceStopDiscovery');
              await (discoveryModel as any).forceStopDiscovery();
              stopSuccess = true;
            } else if (discoveryModel && typeof (discoveryModel as any).stopDiscovery === 'function') {
              console.log('[useDeviceSettings] Calling stopDiscovery');
              await (discoveryModel as any).stopDiscovery(true);  // true = release socket
              stopSuccess = true;
            }
            
            console.log('[useDeviceSettings] Discovery stopped successfully via direct model call');
          } catch (error) {
            console.error('[useDeviceSettings] Error stopping discovery via direct model:', error);
          }
        } 
        // Fallback: Try global context as in original code
        else {
          // Diagnostic: Check all global context properties that might be relevant
          console.log('[useDeviceSettings] Global context diagnostic:');
          console.log('- appModel exists:', !!globalContext.appModel);
          console.log('- deviceDiscoveryModel exists:', !!globalContext.appModel?.deviceDiscoveryModel);
          console.log('- debugServices exists:', !!globalContext.debugServices);
          
          // Try different approaches in order of preference
          console.log('[useDeviceSettings] Attempting to stop discovery through available methods');
          
          // Try direct model access
          if (globalContext.appModel?.deviceDiscoveryModel) {
            const discoveryModel = globalContext.appModel.deviceDiscoveryModel;
            console.log('[useDeviceSettings] Found deviceDiscoveryModel in global context');
            console.log('[useDeviceSettings] Model details:', {
              initialized: discoveryModel._initialized,
              forciblyDisabled: discoveryModel._forciblyDisabled,
              discovering: discoveryModel._discovering,
              socketExists: !!discoveryModel._discoverySocket
            });
            
            // Check current discovery state
            if (typeof discoveryModel.isDiscovering === 'function') {
              const isCurrentlyDiscovering = discoveryModel.isDiscovering();
              console.log(`[useDeviceSettings] Current discovery state: ${isCurrentlyDiscovering ? 'ACTIVE' : 'INACTIVE'}`);
            } else {
              console.log('[useDeviceSettings] Cannot check current discovery state - isDiscovering method not available');
            }
            
            try {
              // First try forceStopDiscovery if available
              if (typeof discoveryModel.forceStopDiscovery === 'function') {
                console.log('[useDeviceSettings] Using DeviceDiscoveryModel.forceStopDiscovery()');
                await discoveryModel.forceStopDiscovery();
                console.log('[useDeviceSettings] Successfully stopped discovery via forceStopDiscovery()');
                stopSuccess = true;
              } 
              // Otherwise try regular stopDiscovery
              else if (typeof discoveryModel.stopDiscovery === 'function') {
                console.log('[useDeviceSettings] Using DeviceDiscoveryModel.stopDiscovery()');
                await discoveryModel.stopDiscovery();
                console.log('[useDeviceSettings] Successfully stopped discovery via stopDiscovery()');
                stopSuccess = true;
              }
              
              // Try setting forciblyDisabled directly if available
              if (typeof discoveryModel.setForciblyDisabled === 'function') {
                console.log('[useDeviceSettings] Using DeviceDiscoveryModel.setForciblyDisabled(true)');
                discoveryModel.setForciblyDisabled(true);
                console.log('[useDeviceSettings] Successfully set forciblyDisabled=true');
                
                // Re-check discovery state
                if (typeof discoveryModel.isDiscovering === 'function') {
                  const nowDiscovering = discoveryModel.isDiscovering();
                  console.log(`[useDeviceSettings] After setForciblyDisabled - discovery state: ${nowDiscovering ? 'STILL ACTIVE (PROBLEM)' : 'INACTIVE (GOOD)'}`);
                }
                
                stopSuccess = true;
              }
            } catch (error) {
              console.error('[useDeviceSettings] Failed to stop discovery via model:', error);
            }
          } else {
            console.log('[useDeviceSettings] No deviceDiscoveryModel found in global context');
          }
        }
        
        if (!stopSuccess) {
          console.warn('[useDeviceSettings] Failed to stop discovery through all available methods');
        } else {
          console.log('[useDeviceSettings] Successfully stopped discovery using at least one method');
        }
      } else {
        console.log('[useDeviceSettings] Turning discovery ON - no need to stop first');
      }
      
      // Wait a moment to ensure discovery state is updated
      console.log('[useDeviceSettings] Waiting for discovery state to update...');
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Then update device settings through the service
      console.log(`[useDeviceSettings] Updating device settings with discovery=${newDiscoveryState}`);
      try {
        await service.setDiscoveryEnabled(newDiscoveryState);
        console.log(`[useDeviceSettings] Device settings service updated successfully`);
        
        // Force an immediate update to the global settings state to help synchronize
        // between different components using this hook
        if (typeof updateDeviceSettings === 'function') {
          console.log(`[useDeviceSettings] Forcing immediate global settings update`);
          updateDeviceSettings({
            ...deviceSettings,
            discoveryEnabled: newDiscoveryState
          });
        }
      } catch (settingsError) {
        console.error('[useDeviceSettings] ERROR updating device settings:', settingsError);
        throw new Error('Failed to update device settings service');
      }
      
      // Update global device config through settings provider
      console.log('[useDeviceSettings] Updating global device config...');
      try {
        await updateDeviceConfig({
          discoveryEnabled: newDiscoveryState
        });
        console.log(`[useDeviceSettings] Device config updated successfully`);
      } catch (configError) {
        console.error('[useDeviceSettings] ERROR updating device config:', configError);
        throw new Error('Failed to update global device config');
      }
      
      // If we found a direct model reference, make a final verification
      if (!newDiscoveryState && discoveryModel) {
        console.log('[useDeviceSettings] Doing final verification with direct model reference');
        
        // Make absolutely sure the model is set to the correct state
        if (discoveryModel && typeof (discoveryModel as any).setForciblyDisabled === 'function') {
          console.log('[useDeviceSettings] Setting forciblyDisabled=true directly (final verification)');
          try {
            (discoveryModel as any).setForciblyDisabled(true);
          } catch (error) {
            console.error('[useDeviceSettings] Error in final forciblyDisabled call:', error);
          }
        }
        
        // Check the final state
        if (discoveryModel && typeof (discoveryModel as any).isDiscovering === 'function') {
          try {
            const finalState = (discoveryModel as any).isDiscovering();
            console.log(`[useDeviceSettings] Final model state: isDiscovering()=${finalState}`);
            
            if (finalState) {
              console.error('[useDeviceSettings] CRITICAL: Model still reports discovering after all steps!');
            }
          } catch (error) {
            console.error('[useDeviceSettings] Error checking final discovery state:', error);
          }
        }
      }
      
      // Final verification for OFF state (original code)
      if (!newDiscoveryState) {
        // Wait longer for settings changes to propagate
        console.log('[useDeviceSettings] Waiting for settings changes to propagate...');
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Verify discovery is really stopped
        const globalContext = window as any;
        const fallbackDiscoveryModel = globalContext.appModel?.deviceDiscoveryModel || discoveryModel;
        
        if (fallbackDiscoveryModel && typeof fallbackDiscoveryModel.isDiscovering === 'function') {
          const isStillDiscovering = fallbackDiscoveryModel.isDiscovering();
          
          console.log(`[useDeviceSettings] Final verification - discovery ${isStillDiscovering ? 'IS STILL ACTIVE (PROBLEM)' : 'is stopped (SUCCESS)'}`);
          console.log('[useDeviceSettings] Model state at verification:', {
            _forciblyDisabled: fallbackDiscoveryModel._forciblyDisabled,
            _discovering: fallbackDiscoveryModel._discovering,
            isDiscovering: isStillDiscovering,
            socketExists: !!fallbackDiscoveryModel._discoverySocket
          });
          
          if (isStillDiscovering) {
            console.warn('[useDeviceSettings] Model still reports discovering after all steps, making final attempt');
            
            try {
              if (typeof fallbackDiscoveryModel.forceStopDiscovery === 'function') {
                console.log('[useDeviceSettings] Making final attempt with forceStopDiscovery()');
                await fallbackDiscoveryModel.forceStopDiscovery();
              } else if (typeof fallbackDiscoveryModel.stopDiscovery === 'function') {
                console.log('[useDeviceSettings] Making final attempt with stopDiscovery()');
                await fallbackDiscoveryModel.stopDiscovery();
              }
              
              // Check one more time
              if (typeof fallbackDiscoveryModel.isDiscovering === 'function') {
                const finalCheck = fallbackDiscoveryModel.isDiscovering();
                console.log(`[useDeviceSettings] After final attempt - discovery ${finalCheck ? 'IS STILL ACTIVE (FAILED)' : 'is now stopped (SUCCESS)'}`);
                
                // If still active after all attempts, dump full details
                if (finalCheck) {
                  console.error('[useDeviceSettings] CRITICAL: Unable to stop discovery despite all attempts');
                  console.error('[useDeviceSettings] Full model state:', {
                    _forciblyDisabled: fallbackDiscoveryModel._forciblyDisabled,
                    _discovering: fallbackDiscoveryModel._discovering,
                    isDiscovering: fallbackDiscoveryModel.isDiscovering(),
                    hasSocket: !!fallbackDiscoveryModel._discoverySocket,
                    discoveryInterval: !!fallbackDiscoveryModel._discoveryInterval,
                    pruneInterval: !!fallbackDiscoveryModel._pruneInterval,
                    initialized: fallbackDiscoveryModel._initialized
                  });
                }
              }
            } catch (error) {
              console.error('[useDeviceSettings] Final stop attempt failed:', error);
            }
          } else {
            console.log('[useDeviceSettings] Verified discovery is stopped');
          }
        } else {
          console.log('[useDeviceSettings] Cannot verify discovery state - model or method not available');
        }
      }
      
      console.log('[useDeviceSettings] ===== TOGGLE DISCOVERY END =====');
    } catch (error) {
      console.error('[useDeviceSettings] Failed to toggle discovery:', error);
      throw error;
    } finally {
      setLocalLoading(false);
    }
  }, [deviceSettings, service, updateDeviceConfig]);
  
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
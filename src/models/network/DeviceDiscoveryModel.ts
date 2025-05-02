/**
 * DeviceDiscoveryModel - Manages device discovery using QUIC transport
 * 
 * This model centralizes the discovery of network devices,
 * following the one.models pattern for consistency with other models.
 * It depends on QuicModel for network communication.
 */

import { Model } from '@refinio/one.models/lib/models/Model.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { QuicModel } from './QuicModel';
import { UdpModel } from './UdpModel';
import type { UdpSocket, UdpRemoteInfo } from './UdpModel';
import Debug from 'debug';
import { Buffer } from 'buffer';
import { createError } from '@refinio/one.core/lib/errors.js';
import { EventEmitter } from 'events';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person } from '@refinio/one.core/lib/recipes.js';

// Import DeviceSettingsService and its related types for integration
import type { DeviceSettingsService } from '@src/services/DeviceSettingsService';
import type { ESP32DeviceSettings, DeviceSettingsGroup } from '@src/types/device';

// Initialize debug logger
const debug = Debug('one:discovery:model');

/**
 * Device capability types enum
 * Used for string-based capability identification
 */
export enum DeviceCapabilityType {
  Storage = 'storage',
  BasicTransfer = 'basictransfer',
  Messaging = 'messaging',
  Security = 'security',
  Sensor = 'sensor',
  Compute = 'compute',
  Control = 'control',
  Display = 'display',
  Audio = 'audio',
  Video = 'video',
  Location = 'location',
  Alert = 'alert'
}

/**
 * Device discovery configuration
 */
export interface DeviceDiscoveryConfig {
  discoveryPort: number;
  discoveryInterval: number;
  maxAge: number;
  host?: string;
  maxDatagramSize?: number;
  // Device information for discovery
  deviceId?: string;
  deviceName?: string;
  deviceType?: string;
  capabilities?: string[] | Record<string, boolean>;
  version?: string;
}

/**
 * Device capabilities
 */
export interface DeviceCapabilities {
  basicTransfer: boolean;
  security: boolean;
  video: boolean;
  audio: boolean;
  sensor: boolean;
  control: boolean;
}

/**
 * Device interface for discovered devices
 */
export interface Device {
  id: string;
  name: string;
  type: string;
  capabilities: DeviceCapabilities;
  address: string;
  port: number;
  hasValidCredential: boolean;
  hasValidFirmware: boolean;
  lastSeen: number;
  ownerId?: SHA256IdHash<Person>;
}

/**
 * Discovery data interface
 */
interface DiscoveryData {
  type: string;
  timestamp: number;
  deviceId: string;
  deviceName: string;
  deviceType: string;
  capabilities: string[] | Record<string, boolean>;
  version: string;
}

/**
 * DeviceDiscoveryModel - Manages device discovery
 * Enhanced to directly integrate with settings instead of relying on a separate service
 */
export class DeviceDiscoveryModel extends Model {
  private _config: DeviceDiscoveryConfig;
  private _quicModel: QuicModel | null = null;
  private _initialized: boolean = false;
  private _initializing: boolean = false;
  private _discovering: boolean = false;
  private _forciblyDisabled: boolean = false;
  private _discoveryInterval: NodeJS.Timeout | null = null;
  private _discoveryStartTime: number = 0;
  private _discoverySocket: UdpSocket | null = null;
  private _devices = new Map<string, Device>();
  private _pruneInterval: NodeJS.Timeout | null = null;
  private _settingsService: DeviceSettingsService | null = null;
  private readonly connectedDevices = new Set<string>();
  
  // Events
  public readonly onDeviceDiscovered = new OEvent<(device: Device) => void>();
  public readonly onDeviceUpdated = new OEvent<(device: Device) => void>();
  public readonly onDeviceLost = new OEvent<(deviceId: string) => void>();
  public readonly onDiscoveryStarted = new OEvent<() => void>();
  public readonly onDiscoveryStopped = new OEvent<() => void>();
  public readonly onError = new OEvent<(error: Error) => void>();
  
  // Singleton instance
  private static _instance: DeviceDiscoveryModel | null = null;
  
  // Add constant for socket user ID
  private static readonly SOCKET_USER_ID = 'DeviceDiscoveryModel';
  
  // Add static property to track socket acquisition progress
  private static isSocketAcquisitionInProgress = false;
  
  // Add fallback ports
  private _fallbackPorts: number[];
  
  private _lastSettingsUpdateTime = 0;
  private _pendingDeviceUpdates = new Map<string, Device>();
  private _settingsUpdateTimeout: any = null; // Using 'any' type to avoid NodeJS.Timeout compatibility issues
  private readonly SETTINGS_UPDATE_DEBOUNCE_MS = 10000; // 10 seconds
  
  private _lastProcessedSettings: DeviceSettingsGroup | null = null;
  
  /**
   * Use DeviceDiscoveryModel.getInstance() instead of new DeviceDiscoveryModel()
   */
  private constructor(config?: Partial<DeviceDiscoveryConfig>) {
    super();
    
    // Initialize with default config
    this._config = {
      discoveryPort: 49497,
      discoveryInterval: 5000,
      maxAge: 30000,
      host: '0.0.0.0',
      maxDatagramSize: 1500,
      deviceId: `device-${Math.random().toString(36).substring(2, 12)}`,
      deviceName: 'Unnamed Device',
      deviceType: 'unknown',
      capabilities: [],
      version: '1.0.0',
      ...config
    };
    
    // Define fallback ports if the primary port is in use
    this._fallbackPorts = [49496, 49498, 49495, 49499, 49500];
    
    // Initialize with discovery disabled until explicitly enabled
    this._discovering = false;
    this._forciblyDisabled = false;
    
    debug('Created DeviceDiscoveryModel singleton instance with config %o', this._config);
    console.log('[DeviceDiscoveryModel] Created singleton instance');
  }
  
  /**
   * Get the singleton instance of DeviceDiscoveryModel
   */
  public static getInstance(config?: Partial<DeviceDiscoveryConfig>): DeviceDiscoveryModel {
    if (!DeviceDiscoveryModel._instance) {
      DeviceDiscoveryModel._instance = new DeviceDiscoveryModel(config);
    } else if (config) {
      DeviceDiscoveryModel._instance.updateConfig(config);
    }
    
    return DeviceDiscoveryModel._instance;
  }
  
  /**
   * Sets the QuicModel instance used for socket management.
   * This must be called before init() to avoid errors.
   * 
   * @param quicModel The QuicModel instance to use
   */
  public setQuicModel(quicModel: QuicModel | null): void {
    if (!quicModel) {
      console.warn('DeviceDiscoveryModel: Null QuicModel provided to setQuicModel');
      this._quicModel = null;
      return;
    }
    
    this._quicModel = quicModel;
    
    // Register for socket state change events
    this._quicModel.onSocketStateChanged.listen((status: 'created' | 'closed' | 'error', socketId?: string) => {
      if (status === 'created') {
        // When socket is created, only start discovery if enabled in settings
        if (this._discovering && !this._forciblyDisabled) {
          // Only auto-resume if discovery is enabled and not forcibly disabled
          console.log('[DeviceDiscoveryModel] Socket created, auto-resuming discovery (was previously active)');
          this.startDiscovery();
        } else {
          console.log('[DeviceDiscoveryModel] Socket created but not starting discovery (not enabled or forcibly disabled)');
        }
      } else if (status === 'closed' || status === 'error') {
        // When socket is closed or has error, pause discovery
        if (this._discovering) {
          this._stopDiscoveryInternal(false); // Stop without changing active state
        }
      }
    });
    
    console.log('DeviceDiscoveryModel: QuicModel set successfully');
  }
  
  /**
   * Sets the device settings service and initializes the model with current settings
   * @param service Device settings service
   */
  public setSettingsService(service: DeviceSettingsService): void {
    console.log('[DeviceDiscoveryModel] ===== SET SETTINGS SERVICE START =====');
    
    // Store service reference
    this._settingsService = service;

    // Listen for settings changes
    console.log('[DeviceDiscoveryModel] Settings service set');
    
    try {
      const currentSettings = service.getSettings();
      
      // IMPORTANT: Default behavior is to have discovery DISABLED
      // This is controlled by SettingsManager.getDefaultDeviceSettings()
      // If discoveryEnabled is false in settings, we force-disable discovery
      const isDiscoveryEnabled = currentSettings?.discoveryEnabled === true;
      
      // Initialize with current settings - this will set forcibly disabled if needed
      console.log('[DeviceDiscoveryModel] Initializing with current settings');
      
      // Remember previous state to detect changes
      const wasDisabled = this._forciblyDisabled;
      
      // Set the new state based on settings
      this._forciblyDisabled = !isDiscoveryEnabled;
      
      console.log(`[DeviceDiscoveryModel] Initial discovery state: enabled=${isDiscoveryEnabled}, forciblyDisabled=${this._forciblyDisabled}`);
      
      // If we're changing state from enabled to disabled, stop discovery immediately
      if (!wasDisabled && this._forciblyDisabled && this._discovering) {
        console.log('[DeviceDiscoveryModel] Discovery is now disabled by settings but was running - stopping immediately');
        
        // Use stopDiscovery rather than a direct state change to ensure proper cleanup
        this.stopDiscovery().catch(error => {
          console.error('[DeviceDiscoveryModel] Error stopping discovery after settings change:', error);
        });
      }
      
      // Set up event listener after initial setup
      console.log('[DeviceDiscoveryModel] Setting up onSettingsChanged listener');
      service.onSettingsChanged.listen(this.handleSettingsChanged.bind(this));
      
      console.log('[DeviceDiscoveryModel] ===== SET SETTINGS SERVICE END =====');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error initializing with settings:', error);
      
      // In case of error, default to disabled for safety
      this._forciblyDisabled = true;
      
      console.log('[DeviceDiscoveryModel] ===== SET SETTINGS SERVICE END (ERROR) =====');
    }
  }
  
  /**
   * Handle settings changes from the settings service
   */
  private async handleSettingsChanged(): Promise<void> {
    if (!this._settingsService) {
      console.warn('[DeviceDiscoveryModel] handleSettingsChanged called with no settings service');
      return;
    }
    
    try {
      // Log the function call for debugging
      console.log('[DeviceDiscoveryModel] ===== SETTINGS CHANGED TRIGGERED =====');
      console.log('[DeviceDiscoveryModel] handleSettingsChanged called at:', new Date().toISOString());
      
      // Get settings safely with proper error handling
      let settings;
      try {
        settings = this._settingsService.getSettings();
        if (!settings) {
          throw new Error('Settings object is null or undefined');
        }
        console.log('[DeviceDiscoveryModel] Retrieved settings successfully:', 
          JSON.stringify({
            discoveryEnabled: settings.discoveryEnabled,
            autoConnect: settings.autoConnect,
            discoveryPort: settings.discoveryPort
          })
        );
      } catch (settingsError) {
        console.error('[DeviceDiscoveryModel] Failed to get settings:', settingsError);
        return; // Exit early if we can't get settings
      }
      
      // CRITICAL FIX: Check if only lastConnected timestamps changed
      // If so, ignore this event completely
      if (this._lastProcessedSettings) {
        // Check if only timestamps changed but no meaningful settings
        const onlyTimestampsChanged = 
          settings.discoveryEnabled === this._lastProcessedSettings.discoveryEnabled &&
          settings.discoveryPort === this._lastProcessedSettings.discoveryPort &&
          settings.autoConnect === this._lastProcessedSettings.autoConnect &&
          settings.addOnlyConnectedDevices === this._lastProcessedSettings.addOnlyConnectedDevices &&
          JSON.stringify(settings.defaultDataPresentation) === JSON.stringify(this._lastProcessedSettings.defaultDataPresentation) &&
          Object.keys(settings.devices).length === Object.keys(this._lastProcessedSettings.devices).length;
          
        if (onlyTimestampsChanged) {
          // Check each device to confirm only lastConnected changed
          let onlyLastConnectedChanged = true;
          for (const deviceId of Object.keys(settings.devices)) {
            // Skip devices that weren't in the previous settings
            if (!this._lastProcessedSettings.devices[deviceId]) {
              onlyLastConnectedChanged = false;
              break;
            }
            
            const currentDevice = settings.devices[deviceId];
            const previousDevice = this._lastProcessedSettings.devices[deviceId];
            
            // If any property besides lastConnected changed, we need to process this
            if (currentDevice.name !== previousDevice.name ||
                currentDevice.enabled !== previousDevice.enabled ||
                currentDevice.autoConnect !== previousDevice.autoConnect ||
                JSON.stringify(currentDevice.dataPresentation) !== JSON.stringify(previousDevice.dataPresentation)) {
              onlyLastConnectedChanged = false;
              break;
            }
          }
          
          if (onlyLastConnectedChanged) {
            console.log('[DeviceDiscoveryModel] Settings event contains only timestamp updates, ignoring');
            return; // Skip processing this event - it's just timestamp updates
          }
        }
      }
      
      // Store these settings as the last processed
      this._lastProcessedSettings = JSON.parse(JSON.stringify(settings));
      
      console.log('[DeviceDiscoveryModel] ===== SETTINGS CHANGED EVENT START =====');
      console.log('[DeviceDiscoveryModel] Settings changed event received at:', new Date().toISOString());
      
      // Get discovery enabled state with validation
      const isEnabled = !!settings.discoveryEnabled; // Force to boolean
      console.log(`[DeviceDiscoveryModel] Settings changed, discovery enabled: ${isEnabled} (${typeof isEnabled})`);
      
      // Check current state for diagnostics
      console.log(`[DeviceDiscoveryModel] Current state before update: forciblyDisabled=${this._forciblyDisabled}, discovering=${this._discovering}, socket exists=${!!this._discoverySocket}`);
      
      // 1. Update forcibly disabled flag
      this.setForciblyDisabled(!isEnabled);
      console.log(`[DeviceDiscoveryModel] State after setForciblyDisabled: forciblyDisabled=${this._forciblyDisabled}, discovering=${this._discovering}, socket exists=${!!this._discoverySocket}`);
      
      // 2. Take action based on settings with proper error handling for each step
      if (!isEnabled && this.isDiscovering()) {
        // When disabled and currently discovering, stop discovery
        console.log('[DeviceDiscoveryModel] Settings disabled discovery, stopping discovery');
        
        try {
          await this.stopDiscovery(true);
          console.log('[DeviceDiscoveryModel] Successfully stopped discovery after settings change');
          
          // Verify the operation worked
          if (this.isDiscovering()) {
            console.warn('[DeviceDiscoveryModel] Discovery still running after stopDiscovery, attempting once more');
            await this.forceStopDiscovery();
            
            // Final verification
            if (this.isDiscovering()) {
              console.error('[DeviceDiscoveryModel] Failed to stop discovery after multiple attempts');
              // Force state directly as last resort
              this._discovering = false;
              this._forciblyDisabled = true;
            }
          }
        } catch (stopError) {
          console.error('[DeviceDiscoveryModel] Error stopping discovery after settings change:', stopError);
          
          // Emergency recovery - directly update state
          this._discovering = false;
          if (this._discoverySocket) {
            try {
              await this._discoverySocket.close();
            } catch (closeError) {
              console.error('[DeviceDiscoveryModel] Failed emergency socket close:', closeError);
            } finally {
              this._discoverySocket = null;
              console.log('[DeviceDiscoveryModel] Set discovery socket to null in emergency recovery');
            }
          }
        }
      } else if (isEnabled && !this.isDiscovering() && this._initialized) {
        // When enabled and not currently discovering, start discovery
        console.log('[DeviceDiscoveryModel] Settings enabled discovery, starting discovery');
        
        try {
          // Always ensure we're not forcibly disabled when discovery is enabled
          if (this._forciblyDisabled) {
            console.log('[DeviceDiscoveryModel] Forcibly disabled is still true, setting to false before starting discovery');
            this._forciblyDisabled = false;
          }
          
          // Force start discovery regardless of state
          console.log('[DeviceDiscoveryModel] Explicitly starting discovery process');
          await this.startDiscovery();
          console.log('[DeviceDiscoveryModel] Successfully started discovery after settings change');
          
          // Verify discovery has started
          if (!this._discovering) {
            console.warn('[DeviceDiscoveryModel] Discovery didn\'t start properly, attempting direct state control');
            this._discovering = true;
            
            // If we have a socket, send an immediate discovery request
            if (this._discoverySocket) {
              try {
                console.log('[DeviceDiscoveryModel] Sending immediate discovery request');
                await this.sendDiscoveryRequest();
              } catch (sendError) {
                console.error('[DeviceDiscoveryModel] Error sending immediate discovery request:', sendError);
              }
            }
          }
        } catch (startError) {
          console.error('[DeviceDiscoveryModel] Error starting discovery after settings change:', startError);
          // Try another approach - force initialize and restart
          try {
            console.log('[DeviceDiscoveryModel] Trying recovery approach: reinitialize and restart discovery');
            await this.shutdown();
            await this.init();
            await this.startDiscovery();
            console.log('[DeviceDiscoveryModel] Recovery approach successful');
          } catch (recoveryError) {
            console.error('[DeviceDiscoveryModel] Recovery approach failed:', recoveryError);
          }
        }
      } else {
        console.log(`[DeviceDiscoveryModel] No action needed for settings change, current state: ${this.isDiscovering() ? 'discovering' : 'not discovering'}`);
      }
      
      // Final state check
      console.log(`[DeviceDiscoveryModel] Final state after handleSettingsChanged: forciblyDisabled=${this._forciblyDisabled}, discovering=${this._discovering}, isDiscovering()=${this.isDiscovering()}, socket exists=${!!this._discoverySocket}`);
      console.log('[DeviceDiscoveryModel] ===== SETTINGS CHANGED EVENT END =====');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Uncaught error in handleSettingsChanged:', error);
      
      // Make sure we leave the model in a consistent state
      if (this._forciblyDisabled && this._discovering) {
        console.warn('[DeviceDiscoveryModel] Inconsistent state detected, forcing discovering=false');
        this._discovering = false;
      }
    }
  }
  
  /**
   * Force stop discovery with multiple approaches to ensure it's really stopped
   */
  public async forceStopDiscovery(): Promise<void> {
    console.log('[DeviceDiscoveryModel] Force stopping discovery');
    
    // First try regular stop
    try {
      await this.stopDiscovery();
      console.log('[DeviceDiscoveryModel] Successfully stopped discovery');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error stopping discovery:', error);
      
      // Even if there was an error, try to clean up resources
      try {
        await this._forceSocketsCleanup();
        console.log('[DeviceDiscoveryModel] Completed socket cleanup after failed stop');
      } catch (cleanupError) {
        console.error('[DeviceDiscoveryModel] Failed to clean up sockets:', cleanupError);
      }
    }
    
    // Verify discovery is really stopped
    if (this.isDiscovering()) {
      console.warn('[DeviceDiscoveryModel] WARNING: Still reporting as discovering after stop attempts');
      
      // Force our state to not discovering
      this._discovering = false;
      console.log('[DeviceDiscoveryModel] Forced discovering state to false');
      
      // Emit stopped event to ensure listeners are notified
      this.onDiscoveryStopped.emit();
    } else {
      console.log('[DeviceDiscoveryModel] Verified discovery is fully stopped');
    }
  }
  
  /**
   * Update discovery configuration
   */
  public updateConfig(config: Partial<DeviceDiscoveryConfig>): void {
    this._config = {
      ...this._config,
      ...config
    };
    debug('Updated config to %o', this._config);
  }
  
  /**
   * Initialize the model with QuicModel and settings
   */
  public async init(): Promise<void> {
    console.log('[DeviceDiscoveryModel] ===== INIT START =====');
    
    // Exit if already initialized
    if (this._initialized) {
      debug('Already initialized, exiting init()');
      console.log('[DeviceDiscoveryModel] Already initialized, exiting init()');
      console.log('[DeviceDiscoveryModel] ===== INIT END (ALREADY INITIALIZED) =====');
      return;
    }
    
    // Mark as initializing
    if (this._initializing) {
      debug('Already initializing, exiting init()');
      console.log('[DeviceDiscoveryModel] Already initializing, exiting init()');
      console.log('[DeviceDiscoveryModel] ===== INIT END (ALREADY INITIALIZING) =====');
      return;
    }
    
    this._initializing = true;
    
    try {
      // Initialize configuration with defaults
      this._initializeConfiguration();
      
      // Clean up any existing resources first
      await this._cleanupExistingResources();
      
      // We need QuicModel available
      if (!this._quicModel) {
        debug('QuicModel not set, attempting to initialize through singleton');
        console.log('[DeviceDiscoveryModel] QuicModel not set, attempting to initialize through singleton');
        
        try {
          const QuicModelModule = await import('./QuicModel');
          const QuicModel = QuicModelModule.QuicModel;
          console.log('[DeviceDiscoveryModel] Imported QuicModel');
          
          // Ensure QuicModel is initialized before we use it
          console.log('[DeviceDiscoveryModel] Ensuring QuicModel is initialized');
          await QuicModel.ensureInitialized();
          
          this._quicModel = QuicModel.getInstance();
          console.log('[DeviceDiscoveryModel] Got QuicModel instance successfully');
        } catch (error) {
          console.error('[DeviceDiscoveryModel] Failed to get QuicModel instance:', error);
          throw new Error('Failed to initialize: QuicModel not available');
        }
      }
      
      // Mark as initialized before we check settings
      this._initialized = true;
      
      // CRITICAL: Check settings BEFORE we do anything with discovery
      // This is the definitive place where we determine if discovery should be enabled
      let shouldStartDiscovery = false;
      
      // Check settings service for discovery enabled state
      if (this._settingsService) {
        try {
          const settings = this._settingsService.getSettings();
          const discoveryEnabled = settings?.discoveryEnabled === true;
          console.log(`[DeviceDiscoveryModel] Settings indicate discovery should be ${discoveryEnabled ? 'ENABLED' : 'DISABLED'}`);
          
          // Set forciblyDisabled based on settings - this is our main control flag
          this._forciblyDisabled = !discoveryEnabled;
          
          // Only start discovery if explicitly enabled
          shouldStartDiscovery = discoveryEnabled;
        } catch (error) {
          console.error('[DeviceDiscoveryModel] Error checking settings during init:', error);
          // Default to disabled if we can't check settings
          this._forciblyDisabled = true;
          shouldStartDiscovery = false;
        }
      } else {
        console.log('[DeviceDiscoveryModel] No settings service available, defaulting to discovery DISABLED');
        this._forciblyDisabled = true;
        shouldStartDiscovery = false;
      }
      
      // Start discovery only if explicitly enabled through settings
      if (shouldStartDiscovery) {
        console.log('[DeviceDiscoveryModel] Starting discovery during init because it is enabled in settings');
        try {
          await this.startDiscovery();
          console.log('[DeviceDiscoveryModel] Successfully started discovery during init');
        } catch (error) {
          console.error('[DeviceDiscoveryModel] Failed to start discovery during init:', error);
        }
      } else {
        console.log('[DeviceDiscoveryModel] Discovery DISABLED by settings during initialization');
        // Ensure discover state is definitely off
        this._discovering = false;
      }
      
      // Mark as no longer initializing
      this._initializing = false;
      console.log('[DeviceDiscoveryModel] Initialization complete');
      console.log('[DeviceDiscoveryModel] ===== INIT END (SUCCESS) =====');
    } catch (error) {
      // Reset initialization state
      this._initializing = false;
      this._initialized = false;
      
      // Log error
      debug('Initialization failed: %o', error);
      console.error('[DeviceDiscoveryModel] Initialization failed:', error);
      console.error('[DeviceDiscoveryModel] ===== INIT END (ERROR) =====');
      
      // Emit error event
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      
      // Rethrow
      throw error;
    }
  }
  
  /**
   * Clean up any existing resources to ensure a clean initialization
   * Designed to never hang - each operation has clear success/failure paths
   */
  private async _cleanupExistingResources(): Promise<void> {
    console.log('[DeviceDiscoveryModel] Cleaning up existing resources before initialization');
    
    // Step 1: Close any existing socket reference
    if (this._discoverySocket) {
      try {
        await this._discoverySocket.close();
        console.log('[DeviceDiscoveryModel] Closed existing socket reference');
      } catch (error: unknown) {
        // If close fails, just log and continue
        console.warn('[DeviceDiscoveryModel] Error closing existing socket:', error);
      } finally {
        // Always null the reference regardless of close result
        this._discoverySocket = null;
        console.log('[DeviceDiscoveryModel] Cleared existing socket reference');
      }
    }
    
    // Step 2: Release through QuicModel if available
    if (this._quicModel) {
      try {
        await this._quicModel.releaseDiscoverySocket(DeviceDiscoveryModel.SOCKET_USER_ID);
        console.log('[DeviceDiscoveryModel] Released socket from QuicModel');
      } catch (error: unknown) {
        // If release fails, just log and continue
        console.warn('[DeviceDiscoveryModel] Error releasing socket from QuicModel:', error);
      }
    }
    
    // Step 3: Forcibly clean up socket resources at the OS level
    try {
      await this._forceSocketsCleanup();
      console.log('[DeviceDiscoveryModel] Forced socket cleanup completed');
    } catch (error: unknown) {
      console.warn('[DeviceDiscoveryModel] Error during forced socket cleanup:', error);
    }
    
    // Step 4: Final cleanup - clear any intervals that might be running
    if (this._discoveryInterval) {
      clearInterval(this._discoveryInterval);
      this._discoveryInterval = null;
      console.log('[DeviceDiscoveryModel] Cleared discovery interval');
    }
    
    if (this._pruneInterval) {
      clearInterval(this._pruneInterval);
      this._pruneInterval = null;
      console.log('[DeviceDiscoveryModel] Cleared prune interval');
    }
    
    console.log('[DeviceDiscoveryModel] Resource cleanup completed');
  }
  
  /**
   * Initialize configuration with defaults
   */
  private _initializeConfiguration(): void {
    // Initialize config with defaults if not provided
    if (!this._config) {
      this._config = {
        discoveryPort: 49497,
        discoveryInterval: 5000,
        maxAge: 30000,
        host: '255.255.255.255'
      };
    }
    
    // Set default values for required fields
    this._config.discoveryPort = this._config.discoveryPort || 49497;
    this._config.discoveryInterval = this._config.discoveryInterval || 5000;
    this._config.maxAge = this._config.maxAge || 30000;
    this._config.host = this._config.host || '255.255.255.255';
    
    // Set up fallback ports to try if primary port is unavailable
    this._fallbackPorts = [49498, 49499, 49500, 49501, 49502];
    
    console.log('[DeviceDiscoveryModel] Configuration initialized:', this._config);
  }
  
  /**
   * Start the discovery process.
   * If discovery is disabled by settings, this will not start.
   */
  public async startDiscovery(): Promise<void> {
    console.log('[DeviceDiscoveryModel] Starting discovery, current state:', { 
      discovering: this._discovering, 
      forciblyDisabled: this._forciblyDisabled,
      socketExists: !!this._discoverySocket 
    });

    // Exit if already discovering
    if (this._discovering) {
      console.log('[DeviceDiscoveryModel] Discovery already running');
      return;
    }

    // Check if discovery is forcibly disabled by settings
    if (this._forciblyDisabled) {
      console.log('[DeviceDiscoveryModel] Cannot start discovery - disabled by settings');
      return;
    }
    
    // Double-check with settings service if available (this is important to prevent race conditions)
    if (this._settingsService) {
      try {
        const settings = this._settingsService.getSettings();
        const discoveryEnabled = settings?.discoveryEnabled === true;
        
        if (!discoveryEnabled) {
          console.log('[DeviceDiscoveryModel] Settings service indicates discovery should be disabled');
          this._forciblyDisabled = true;
          console.log('[DeviceDiscoveryModel] Set forciblyDisabled=true based on current settings');
          return;
        }
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error checking settings during startDiscovery:', error);
        // Continue since we already checked _forciblyDisabled
      }
    }

    try {
      // Verify QuicModel is available
      if (!this._quicModel) {
        throw new Error('Cannot start discovery: QuicModel not available');
      }
      
      // Get or create discovery socket - REUSE EXISTING SOCKET if available
      if (!this._discoverySocket) {
        console.log('[DeviceDiscoveryModel] No existing socket, acquiring UDP socket for discovery');
        
        // Always perform a proactive cleanup before attempting to acquire a socket
        // This helps prevent "address in use" errors by ensuring resources are released
        console.log('[DeviceDiscoveryModel] Performing proactive socket cleanup before acquisition');
        await this._forceSocketsCleanup();
        
        // Wait for OS resources to be released
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Try primary port first, then fallback ports if needed
        let socket = null;
        let lastError = null;
        let usedPort = this._config.discoveryPort;
        let portsToTry = [this._config.discoveryPort, ...this._fallbackPorts];
        
        // Try each port in sequence
        for (const port of portsToTry) {
          try {
            console.log(`[DeviceDiscoveryModel] Trying to acquire socket on port ${port}`);
            socket = await this._quicModel.acquireDiscoverySocket(
              DeviceDiscoveryModel.SOCKET_USER_ID,
              port
            );
            
            if (socket) {
              console.log(`[DeviceDiscoveryModel] Successfully acquired socket on port ${port}`);
              usedPort = port;
              
              // If we're using a fallback port, update the config
              if (port !== this._config.discoveryPort) {
                console.log(`[DeviceDiscoveryModel] Using fallback port ${port} instead of primary port ${this._config.discoveryPort}`);
                this._config.discoveryPort = port;
              }
              
              break;
            }
          } catch (socketError) {
            lastError = socketError;
            console.error(`[DeviceDiscoveryModel] Failed to acquire socket on port ${port}:`, socketError);
            
            // If this is an "address in use" error, try the next port
            const errorMessage = String(socketError);
            if (errorMessage.includes('Address already in use')) {
              console.log(`[DeviceDiscoveryModel] Port ${port} is in use, will try next fallback port`);
              
              // Perform cleanup before trying the next port
              await this._forceSocketsCleanup();
              await new Promise(resolve => setTimeout(resolve, 500));
            } else {
              // For other errors, also try the next port but with shorter delay
              await new Promise(resolve => setTimeout(resolve, 200));
            }
          }
        }
        
        // Set the socket if we found one
        this._discoverySocket = socket;
        
        // Check if we successfully acquired a socket
        if (!this._discoverySocket) {
          throw new Error(`Failed to acquire discovery socket on any port (primary: ${portsToTry[0]}, fallbacks: ${portsToTry.slice(1).join(', ')}): ${lastError ? String(lastError) : 'Unknown error'}`);
        }
      } else {
        console.log('[DeviceDiscoveryModel] Reusing existing socket');
      }
      
      if (!this._discoverySocket) {
        throw new Error('Failed to acquire discovery socket');
      }
      
      console.log(`[DeviceDiscoveryModel] Using discovery socket: ${this._discoverySocket.id}`);

      // Set up event handlers
      this._discoverySocket.on('message', this.handleDiscoveryResponse.bind(this));
      this._discoverySocket.on('error', (error: Error) => {
        console.error('[DeviceDiscoveryModel] Socket error:', error);
        this.onError.emit(error);
      });

      // Mark as discovering
      this._discovering = true;
      
      // Set up intervals for sending discovery requests and pruning
      this._discoveryInterval = setInterval(() => {
        if (this._discovering && !this._forciblyDisabled) {
          this.sendDiscoveryRequest().catch(error => {
            console.error('[DeviceDiscoveryModel] Error in discovery interval:', error);
          });
        } else {
          console.log('[DeviceDiscoveryModel] Skipping discovery request - discovery disabled');
        }
      }, this._config.discoveryInterval);

      // Send initial discovery request
      await this.sendDiscoveryRequest();
      
      // Emit the started event
      console.log('[DeviceDiscoveryModel] Discovery started successfully');
      this.onDiscoveryStarted.emit();
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error starting discovery:', error);
      
      // Clear discovery state but don't close the socket
      this._stopDiscoveryInternal(false);
      
      // Re-throw the error to notify callers
      throw error instanceof Error ? error : new Error(String(error));
    }
  }
  
  /**
   * Force cleanup of all sockets as a recovery measure for "address in use" errors
   * This is a last resort method to recover from socket errors
   */
  private async _forceSocketsCleanup(): Promise<void> {
    console.log('[DeviceDiscoveryModel] Force cleaning up sockets');
    
    try {
      // First try to close our discovery socket if it exists
      if (this._discoverySocket) {
        try {
          console.log(`[DeviceDiscoveryModel] Closing discovery socket ${this._discoverySocket.id}`);
          // Use the socket's own close method
          await this._discoverySocket.close();
        } catch (err) {
          console.warn(`[DeviceDiscoveryModel] Error closing discovery socket: ${err}`);
        }
        
        this._discoverySocket = null;
      }
      
      // Get UdpModel instance
      const udpModel = this._quicModel?.getUdpModel();
      if (!udpModel) {
        console.warn('[DeviceDiscoveryModel] Cannot perform cleanup - UdpModel not available');
        return;
      }
      
      // Release just the discovery port - targeted approach
      if (this._config.discoveryPort !== undefined) {
        console.log(`[DeviceDiscoveryModel] Releasing discovery port ${this._config.discoveryPort}`);
        await udpModel.releasePort(this._config.discoveryPort);
      }
      
      console.log('[DeviceDiscoveryModel] Socket cleanup complete');
    } catch (err) {
      console.error(`[DeviceDiscoveryModel] Error during force cleanup: ${err}`);
    }
  }
  
  /**
   * Check if discovery is currently active
   * @returns True if discovery is active, false otherwise
   */
  public isDiscovering(): boolean {
    // If forcibly disabled, always report as not discovering
    if (this._forciblyDisabled) {
      console.log(`[DeviceDiscoveryModel] isDiscovering() called, returning false because forciblyDisabled=${this._forciblyDisabled}`);
      return false;
    }
    
    console.log(`[DeviceDiscoveryModel] isDiscovering() called, returning ${this._discovering} (forciblyDisabled=${this._forciblyDisabled})`);
    return this._discovering;
  }
  
  /**
   * Internal method to stop discovery without async operations
   * @param releaseSocket Whether to release the socket (default: false - preserve the socket)
   */
  private _stopDiscoveryInternal(releaseSocket: boolean = false): void {
    // We need to guarantee that we don't send more discovery requests
    // Mark as not discovering immediately to prevent race conditions
    const wasDiscovering = this._discovering;
    this._discovering = false;
    
    // Clear discovery interval
    if (this._discoveryInterval !== null) {
      try {
        clearInterval(this._discoveryInterval);
        this._discoveryInterval = null;
        console.log('[DeviceDiscoveryModel] Cleared discovery interval');
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error clearing discovery interval:', error);
        
        // Force nullify even if there was an error
        if (this._discoveryInterval !== null) {
          console.warn('[DeviceDiscoveryModel] Discovery interval still exists after clearing, forcing null');
          this._discoveryInterval = null;
        }
      }
    }
    
    // Clear prune interval
    if (this._pruneInterval !== null) {
      try {
        clearInterval(this._pruneInterval);
        this._pruneInterval = null;
        console.log('[DeviceDiscoveryModel] Cleared prune interval');
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error clearing prune interval:', error);
      }
    }
    
    if (this._pruneInterval !== null) {
      console.warn('[DeviceDiscoveryModel] Prune interval still exists after clearing, forcing null');
      try {
        clearInterval(this._pruneInterval);
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error during forced clearing of prune interval:', error);
      }
      this._pruneInterval = null;
    }
    
    // Only emit event if we were actually discovering
    if (wasDiscovering) {
      // Emit event
      this.onDiscoveryStopped.emit();
    }
    
    // Optionally release the socket - default is now to preserve
    if (releaseSocket && this._quicModel && this._discoverySocket) {
      console.log('[DeviceDiscoveryModel] Releasing discovery socket (socket will NOT be reused)');
      
      // First get the socket ID and clear the reference to prevent further use
      const socketId = this._discoverySocket ? this._discoverySocket.id : null;
      
      // Remove reference before releasing to prevent any accidental use
      this._discoverySocket = null;
      
      // Then release the socket through QuicModel
      if (socketId !== null && this._quicModel) {
        // We should handle this asynchronously but log any errors
        this._quicModel.releaseDiscoverySocket(DeviceDiscoveryModel.SOCKET_USER_ID)
          .then(() => {
            console.log('[DeviceDiscoveryModel] Successfully released discovery socket');
          })
          .catch(error => {
            console.error('[DeviceDiscoveryModel] Error releasing discovery socket:', error);
          });
      }
    } else {
      // Just log that we're preserving the socket
      if (!releaseSocket && this._discoverySocket) {
        console.log('[DeviceDiscoveryModel] Preserving socket for reuse');
      } else if (releaseSocket) {
        if (!this._quicModel) {
          console.log('[DeviceDiscoveryModel] Cannot release socket - QuicModel not available');
        } else if (!this._discoverySocket) {
          console.log('[DeviceDiscoveryModel] Cannot release socket - No discovery socket exists');
        }
      }
    }
  }

  /**
   * Stop the discovery process.
   * This properly cleans up the discovery process and optionally closes the socket.
   * @param releaseSocket Whether to release the socket (default: false - keep socket for reuse)
   */
  public async stopDiscovery(releaseSocket: boolean = false): Promise<void> {
    console.log('[DeviceDiscoveryModel] Stopping discovery, releaseSocket:', releaseSocket);
    
    // Mark as not discovering immediately - do this first to prevent race conditions
    const wasDiscovering = this._discovering;
    this._discovering = false;
    
    // Clear intervals with proper error handling
    if (this._discoveryInterval !== null) {
      try {
        clearInterval(this._discoveryInterval);
        this._discoveryInterval = null;
        console.log('[DeviceDiscoveryModel] Cleared discovery interval');
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error clearing discovery interval:', error);
      }
    }
    
    if (this._pruneInterval !== null) {
      try {
        clearInterval(this._pruneInterval);
        this._pruneInterval = null;
        console.log('[DeviceDiscoveryModel] Cleared prune interval');
      } catch (error) {
        console.error('[DeviceDiscoveryModel] Error clearing prune interval:', error);
      }
    }
    
    // Handle socket closure with error handling
    try {
      // Call the internal method which handles socket closure
      this._stopDiscoveryInternal(releaseSocket);
      
      // Emit event only if we were actually discovering before
      if (wasDiscovering) {
        try {
          this.onDiscoveryStopped.emit();
          console.log('[DeviceDiscoveryModel] Emitted onDiscoveryStopped event');
        } catch (error) {
          console.error('[DeviceDiscoveryModel] Error emitting onDiscoveryStopped event:', error);
        }
      }
      
      // If requested to release socket, perform a thorough cleanup
      if (releaseSocket && this._discoverySocket) {
        console.log('[DeviceDiscoveryModel] Performing thorough socket cleanup');
        try {
          await this._forceSocketsCleanup();
        } catch (error) {
          console.error('[DeviceDiscoveryModel] Error during socket cleanup:', error);
        }
      }
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error stopping discovery:', error);
      // Try force cleanup as last resort
      if (releaseSocket) {
        try {
          await this._forceSocketsCleanup();
        } catch (innerError) {
          console.error('[DeviceDiscoveryModel] Error during emergency socket cleanup:', innerError);
        }
      }
      throw error;
    }
  }
  
  /**
   * Shutdown the model
   * Cleans up resources and releases references
   */
  public async shutdown(): Promise<void> {
    if (!this._initialized) {
      debug('Not initialized, nothing to shut down');
      return;
    }
    
    debug('Shutting down device discovery');
    console.log('[DeviceDiscoveryModel] Shutting down completely');
    
    try {
      // Stop discovery if active (preserve socket for now)
      if (this._discovering) {
        await this.stopDiscovery();
      }
      
      // First release the socket through QuicModel (this is more reliable)
      if (this._quicModel) {
        try {
          await this._quicModel.releaseDiscoverySocket(DeviceDiscoveryModel.SOCKET_USER_ID);
          console.log('[DeviceDiscoveryModel] Successfully released discovery socket through QuicModel');
        } catch (releaseError) {
          console.error('[DeviceDiscoveryModel] Error releasing socket through QuicModel:', releaseError);
        }
      } else {
        console.warn('[DeviceDiscoveryModel] No QuicModel available for socket release during shutdown');
      }
      
      // Additional direct socket cleanup as a fallback
      if (this._discoverySocket) {
        try {
          const socketId = this._discoverySocket.id;
          console.log(`[DeviceDiscoveryModel] Directly closing socket ${socketId} during shutdown`);
          
          // Store reference and clear immediately to prevent further use
          const socketToClose = this._discoverySocket;
          this._discoverySocket = null;
          
          try {
            await socketToClose.close();
            console.log(`[DeviceDiscoveryModel] Socket ${socketId} directly closed during shutdown`);
          } catch (closeError) {
            console.error('[DeviceDiscoveryModel] Error directly closing socket during shutdown:', closeError);
          }
        } catch (error) {
          console.error('[DeviceDiscoveryModel] Error during socket cleanup in shutdown:', error);
        }
      }
      
      // Wait briefly to ensure OS resources are released
      await new Promise(resolve => setTimeout(resolve, 100));
      
      // Clear all references
      this._discoverySocket = null;
      this._discovering = false;
      this._initialized = false;
      
      console.log('[DeviceDiscoveryModel] Shutdown complete');
    } catch (error) {
      debug('Error during shutdown: %o', error);
      console.error('[DeviceDiscoveryModel] Error during shutdown:', error);
      const err = error instanceof Error ? error : new Error(`Failed to shut down device discovery: ${String(error)}`);
      this.onError.emit(err);
      throw err;
    }
  }
  
  /**
   * Handle device discovery response
   */
  private handleDiscoveryResponse(data: Buffer, rinfo: UdpRemoteInfo): void {
    try {
      // Log raw message details
      const dataStr = data.toString();
      console.log(`[DeviceDiscoveryModel] Received message from ${rinfo.address}:${rinfo.port}, length: ${data.length}`);
      
      // Check if the message might be binary/non-text data
      const firstFewBytes = data.slice(0, Math.min(10, data.length));
      const firstFewBytesHex = firstFewBytes.toString('hex');
      console.log(`[DeviceDiscoveryModel] First bytes (hex): ${firstFewBytesHex}`);
      
      // If message is very short, log the entire message
      if (data.length < 50) {
        console.log(`[DeviceDiscoveryModel] Raw message: "${dataStr}"`);
      } else {
        // Otherwise, log the first 50 characters
        console.log(`[DeviceDiscoveryModel] Message preview: "${dataStr.substring(0, 50)}..."`);
      }
      
      // HANDLE ANNOUNCEMENT MESSAGE: Special case for "ONECORE_DISCOVERY" prefix
      if (dataStr.startsWith('ONECORE_DISCOVERY')) {
        console.log(`[DeviceDiscoveryModel] Received discovery announcement from ${rinfo.address}:${rinfo.port}`);
        // This is just an announcement message, not a full discovery payload
        // We don't need to parse it as JSON, just acknowledge we saw it
        return;
      }
      
      // Check if this is a valid JSON message
      if (!dataStr.startsWith('{')) {
        console.log(`[DeviceDiscoveryModel] Message is not valid JSON (doesn't start with '{')`);
        return;
      }
      
      // Try to parse response as JSON with error handling
      let deviceData;
      try {
        deviceData = JSON.parse(dataStr);
      } catch (parseError) {
        console.error(`[DeviceDiscoveryModel] JSON parse error: ${parseError}`);
        return;
      }
      
      // Validate that this is a discovery message
      if (!deviceData || deviceData.type !== 'discovery') {
        // For ESP32 devices, they might not include a 'type' field but still have deviceId
        if (deviceData && deviceData.deviceId && deviceData.deviceId.startsWith('esp32-')) {
          console.log(`[DeviceDiscoveryModel] Recognized ESP32 device without type field: ${deviceData.deviceId}`);
          // Add type field for downstream processing
          deviceData.type = 'discovery';
        } else {
          console.log(`[DeviceDiscoveryModel] Received non-discovery message type: ${deviceData?.type || 'undefined'}`);
          return;
        }
      }
      
      // Extract device data
      const deviceId = deviceData.deviceId || 'unknown-device';
      const deviceName = deviceData.deviceName || deviceData.name || `ESP32-${deviceId.substring(deviceId.lastIndexOf('-') + 1)}`;
      const deviceType = this.identifyDeviceType(deviceData);
      const rawCapabilities = deviceData.capabilities || [];
      
      // Process capabilities first as strings, then map to our DeviceCapabilities type
      const capabilitiesArray = this.processCapabilities(rawCapabilities);
      const mappedCapabilities = this.mapToDeviceCapabilities(capabilitiesArray);
      
      // Create or update device in our list
      const device: Device = {
        id: deviceId,
        name: deviceName,
        type: deviceType,
        capabilities: mappedCapabilities,
        address: rinfo.address,
        port: rinfo.port,
        hasValidCredential: false, // We would determine this through authentication
        hasValidFirmware: this.checkFirmwareVersion(deviceData.version),
        lastSeen: Date.now()
      };
      
      console.log(`[DeviceDiscoveryModel] Processed device: ${deviceName} (${deviceId}) at ${rinfo.address}:${rinfo.port}`);
      
      // Check if this device is new or updated
      const existingDevice = this._devices.get(deviceId);
      
      if (existingDevice) {
        // Update existing device
        debug('Updating existing device: %s', deviceId);
        
        // Preserve the owner ID if set
        if ('ownerId' in existingDevice) {
          // Create a new device object with the ownerId property from the existing device
          const deviceWithOwner: Device = {
            ...device,
            ownerId: existingDevice.ownerId,
            hasValidCredential: true
          };
          
          // Update the device in our list
          this._devices.set(deviceId, deviceWithOwner);
          
          // Emit device updated event
          this.onDeviceUpdated.emit(deviceWithOwner);
        } else {
          // Update the device in our list
          this._devices.set(deviceId, device);
          
          // Emit device updated event
          this.onDeviceUpdated.emit(device);
        }
      } else {
        // Add new device
        debug('Adding new device: %s', deviceId);
        
        // Check if this is our own device
        if (deviceId === this._config.deviceId) {
          debug('Ignoring discovery of our own device');
          return;
        }
        
        // For ESP32 devices, check if we should add to settings
        if (device.type === 'ESP32' && this._settingsService) {
          // Only add if the device is not already in settings
          this._handleSettingsDevice(device);
        }
        
        // Add the device to our list
        this._devices.set(deviceId, device);
        
        // Emit device discovered event
        this.onDeviceDiscovered.emit(device);
      }
    } catch (err) {
      console.error('Error handling discovery response:', err);
    }
  }
  
  /**
   * Process capabilities from raw device data
   */
  private processCapabilities(rawCapabilities: any[]): string[] {
    if (!Array.isArray(rawCapabilities)) {
      return [];
    }
    
    // Ensure all capabilities are strings
    return rawCapabilities
      .filter(cap => typeof cap === 'string')
      .map(cap => cap.trim());
  }
  
  /**
   * Map string capabilities to DeviceCapabilities object
   */
  private mapToDeviceCapabilities(capabilities: string[]): DeviceCapabilities {
    // Initialize all capabilities to false
    const result: DeviceCapabilities = {
      basicTransfer: false,
      security: false,
      video: false,
      audio: false,
      sensor: false,
      control: false
    };
    
    // Set capabilities based on string values
    for (const cap of capabilities) {
      const lowerCap = cap.toLowerCase();
      
      switch (lowerCap) {
        case DeviceCapabilityType.Storage:
        case DeviceCapabilityType.BasicTransfer:
          result.basicTransfer = true;
          break;
        case DeviceCapabilityType.Messaging:
        case DeviceCapabilityType.Security:
          result.security = true;
          break;
        case DeviceCapabilityType.Sensor:
          result.sensor = true;
          break;
        case DeviceCapabilityType.Compute:
        case DeviceCapabilityType.Control:
          result.control = true;
          break;
        case DeviceCapabilityType.Display:
          // No direct mapping, but could be related to video
          break;
        case DeviceCapabilityType.Audio:
          result.audio = true;
          break;
        case DeviceCapabilityType.Video:
          result.video = true;
          break;
        case DeviceCapabilityType.Location:
        case DeviceCapabilityType.Alert:
          // These don't map directly to our current capabilities
          // Could add these as new capabilities if needed
          break;
      }
    }
    
    return result;
  }
  
  /**
   * Check if firmware version is valid
   */
  private checkFirmwareVersion(version?: string): boolean {
    if (!version) return false;
    
    // Implement firmware validation logic
    // For now, just ensure version is not empty
    return version.trim() !== '';
  }
  
  /**
   * Decode device capabilities
   */
  private decodeCapabilities(capabilitiesBitmap: number): DeviceCapabilities {
    return {
      basicTransfer: (capabilitiesBitmap & 0x01) !== 0,
      security: (capabilitiesBitmap & 0x02) !== 0,
      video: (capabilitiesBitmap & 0x04) !== 0,
      audio: (capabilitiesBitmap & 0x08) !== 0,
      sensor: (capabilitiesBitmap & 0x10) !== 0,
      control: (capabilitiesBitmap & 0x20) !== 0
    };
  }
  
  /**
   * Create discovery data for sending in discovery requests
   * @returns Discovery data object with device information
   */
  private createDiscoveryData(): DiscoveryData {
    try {
      console.log('[DeviceDiscoveryModel] Creating discovery data');
      
      // CRITICAL FIX: ensure default values are always provided
      const defaultData: DiscoveryData = {
        type: 'discovery',
        timestamp: Date.now(),
        deviceId: 'unknown',
        deviceName: 'Unnamed Device',
        deviceType: 'unknown',
        capabilities: [],
        version: '1.0.0'
      };
      
      // Start with defaults and override with config data
      const deviceConfig = this._config;
      if (!deviceConfig) {
        console.warn('[DeviceDiscoveryModel] No device config found, using default discovery data');
        return defaultData;
      }
      
      const discoveryData: DiscoveryData = {
        ...defaultData,
        deviceId: deviceConfig.deviceId || defaultData.deviceId,
        timestamp: Date.now(),
        type: 'discovery',
        capabilities: Array.isArray(deviceConfig.capabilities) ? deviceConfig.capabilities : 
                      (deviceConfig.capabilities ? [] : defaultData.capabilities),
        deviceName: deviceConfig.deviceName || defaultData.deviceName,
        deviceType: deviceConfig.deviceType || defaultData.deviceType,
        version: deviceConfig.version || defaultData.version
      };
      
      // Remove the redundant if blocks since we're now setting all properties above
      
      console.log('[DeviceDiscoveryModel] Created discovery data:', JSON.stringify(discoveryData));
      return discoveryData;
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error creating discovery data:', error);
      // Return minimal valid data to ensure discovery can continue
      return {
        type: 'discovery',
        timestamp: Date.now(),
        deviceId: 'error-recovery',
        deviceName: 'Error Recovery Device',
        deviceType: 'unknown',
        capabilities: [],
        version: '1.0.0'
      };
    }
  }
  
  /**
   * Send a discovery request to find devices on the network
   */
  private async sendDiscoveryRequest(): Promise<void> {
    // Check if discovery is allowed and possible
    if (!this._discovering || this._forciblyDisabled) {
      console.log('[DeviceDiscoveryModel] Not sending discovery request - discovery is disabled');
      return;
    }
    
    // Socket recovery: If socket doesn't exist, try to recreate it
    if (!this._discoverySocket) {
      console.log('[DeviceDiscoveryModel] No discovery socket found, attempting to recreate it');
      try {
        // Only try to recreate if QuicModel exists
        if (!this._quicModel) {
          console.log('[DeviceDiscoveryModel] Cannot recreate socket - QuicModel not available');
          return;
        }
        
        // Attempt to create a new socket with a clear label
        console.log('[DeviceDiscoveryModel] Creating new discovery socket');
        this._discoverySocket = await this._quicModel.createUdpSocket({
          type: 'udp4', 
          reuseAddr: true,
          broadcast: true,
          debug: true,
          debugLabel: 'discovery-socket-recovery'
        });
        
        // Bind to discovery port
        await this._discoverySocket.bind(this._config.discoveryPort);
        
        // Set up event handlers
        this._discoverySocket.on('message', this.handleDiscoveryResponse.bind(this));
        this._discoverySocket.on('error', (error: Error) => {
          console.error('[DeviceDiscoveryModel] Socket error:', error);
          this.onError.emit(error);
        });
        
        console.log(`[DeviceDiscoveryModel] Successfully recreated discovery socket with ID ${this._discoverySocket.id}`);
      } catch (recreateError) {
        console.error('[DeviceDiscoveryModel] Failed to recreate discovery socket:', recreateError);
        this.onError.emit(recreateError instanceof Error ? recreateError : new Error(String(recreateError)));
        return;
      }
    }
    
    try {
      // Create and send the discovery data
      const data = this.createDiscoveryData();
      const jsonData = JSON.stringify(data);
      const buffer = Buffer.from(jsonData);
      
      console.log('[DeviceDiscoveryModel] Sending discovery request');
      await this._discoverySocket.send(buffer, this._config.discoveryPort, '255.255.255.255');
      console.log('[DeviceDiscoveryModel] Discovery request sent');
    } catch (error) {
      console.error('[DeviceDiscoveryModel] Error sending discovery request:', error);
      this.onError.emit(error instanceof Error ? error : new Error(String(error)));
      
      // Socket error recovery - if this was a socket error, clear our reference to force recreation
      if (error && String(error).includes('Socket') && this._discoverySocket) {
        console.log('[DeviceDiscoveryModel] Socket error detected, marking socket for recreation next cycle');
        // Just clear the reference - don't attempt to close it as it might already be invalid
        this._discoverySocket = null;
      }
    }
  }
  
  /**
   * Prune old devices
   * 
   * This method removes devices that haven't been seen in a while.
   */
  public pruneOldDevices(maxAge: number = 30000): void {
    const now = Date.now();
    const lostDevices: string[] = [];
    
    debug('Pruning devices older than %d ms', maxAge);
    
    for (const [deviceId, device] of this._devices.entries()) {
      if (now - device.lastSeen > maxAge) {
        this._devices.delete(deviceId);
        lostDevices.push(deviceId);
        debug('Removed old device: %s', deviceId);
      }
    }
    
    // Emit events for lost devices
    lostDevices.forEach(deviceId => {
      this.onDeviceLost.emit(deviceId);
    });
    
    if (lostDevices.length > 0) {
      debug('Pruned %d old devices', lostDevices.length);
    }
  }
  
  /**
   * Get all discovered devices
   */
  public getDevices(): Device[] {
    return Array.from(this._devices.values());
  }
  
  /**
   * Get a specific device by ID
   */
  public getDevice(deviceId: string): Device | undefined {
    return this._devices.get(deviceId);
  }
  
  /**
   * Ensure the singleton instance is initialized
   * This can be called from anywhere to make sure device discovery exists
   */
  public static async ensureInitialized(config?: Partial<DeviceDiscoveryConfig>): Promise<DeviceDiscoveryModel> {
    const instance = DeviceDiscoveryModel.getInstance(config);
    
    // Check if already initialized
    if (instance._initialized) {
      debug('Already initialized, returning instance');
      return instance;
    }
    
    // Check if already initializing
    if (instance._initializing) {
      debug('Initialization in progress, waiting...');
      
      // Wait for initialization to complete or timeout after 10 seconds
      await new Promise<void>((resolve) => {
        // Set a timeout in case initialization takes too long
        const timeout = setTimeout(() => {
          debug('ensureInitialized: Waited too long for initialization to complete');
          resolve();
        }, 10000);
        
        // Create a visibility check interval
        const checkInterval = setInterval(() => {
          if (!instance._initializing) {
            clearInterval(checkInterval);
            clearTimeout(timeout);
            resolve();
          }
        }, 100);
        
        // Clean up interval when timeout happens
        setTimeout(() => {
          clearInterval(checkInterval);
        }, 10100);
      });
      
      return instance;
    }
    
    // Not initialized or initializing, so initialize
    try {
      await instance.init();
    } catch (error) {
      debug('ensureInitialized: Initialization failed: %o', error);
      const err = error instanceof Error ? error : new Error(`Failed to initialize DeviceDiscoveryModel: ${String(error)}`);
      instance.onError.emit(err);
      throw err;
    }
    
    return instance;
  }

  /**
   * Set whether discovery is forcibly disabled by settings
   * @param disabled Whether discovery is forcibly disabled
   */
  public setForciblyDisabled(disabled: boolean): void {
    console.log(`[DeviceDiscoveryModel] ===== SET FORCIBLY DISABLED START (${disabled}) =====`);
    
    // Only process if the state is changing
    if (this._forciblyDisabled === disabled) {
      console.log(`[DeviceDiscoveryModel] Forcibly disabled already set to ${disabled}, no change needed`);
      console.log(`[DeviceDiscoveryModel] ===== SET FORCIBLY DISABLED END (NO CHANGE) =====`);
      return;
    }
    
    console.log(`[DeviceDiscoveryModel] Setting forcibly disabled to ${disabled} (was: ${this._forciblyDisabled})`);
    console.log(`[DeviceDiscoveryModel] Current state: discovering=${this._discovering}, socket exists=${!!this._discoverySocket}`);
    
    // Update the flag
    this._forciblyDisabled = disabled;
    
    // If disabling, stop discovery immediately and completely
    if (disabled) {
      console.log('[DeviceDiscoveryModel] Forcibly disabled=true, stopping all discovery activities');
      
      // Clear intervals immediately for immediate effect
      try {
        if (this._discoveryInterval !== null) {
          console.log(`[DeviceDiscoveryModel] Clearing discovery interval: ${this._discoveryInterval}`);
          clearInterval(this._discoveryInterval);
          this._discoveryInterval = null;
          console.log('[DeviceDiscoveryModel] Cleared discovery interval due to forcibly disabled');
        } else {
          console.log('[DeviceDiscoveryModel] No discovery interval to clear');
        }
        
        if (this._pruneInterval !== null) {
          console.log(`[DeviceDiscoveryModel] Clearing prune interval: ${this._pruneInterval}`);
          clearInterval(this._pruneInterval);
          this._pruneInterval = null;
          console.log('[DeviceDiscoveryModel] Cleared prune interval due to forcibly disabled');
        } else {
          console.log('[DeviceDiscoveryModel] No prune interval to clear');
        }
      } catch (err) {
        console.error('[DeviceDiscoveryModel] Error clearing intervals:', err);
      }
      
      // Mark as not discovering
      const wasDiscovering = this._discovering;
      console.log(`[DeviceDiscoveryModel] Was discovering before update: ${wasDiscovering}`);
      
      if (this._discovering) {
        console.log('[DeviceDiscoveryModel] Setting _discovering to false due to forcibly disabled');
        this._discovering = false;
      }
      
      // Attempt to close socket immediately
      if (this._discoverySocket) {
        console.log(`[DeviceDiscoveryModel] Closing discovery socket (id: ${this._discoverySocket.id}) due to forcibly disabled`);
        
        // Use a separate async function to avoid blocking
        (async () => {
          console.log('[DeviceDiscoveryModel] Starting async socket cleanup');
          try {
            if (this._discoverySocket) {
              console.log(`[DeviceDiscoveryModel] Calling close() on socket ${this._discoverySocket.id}`);
              await this._discoverySocket.close();
              console.log('[DeviceDiscoveryModel] Closed discovery socket due to forcibly disabled');
              
              // IMPORTANT: Set to null AFTER successful close to prevent race conditions
              this._discoverySocket = null;
              console.log('[DeviceDiscoveryModel] Set discovery socket to null after successful close');
            }
            
            // Final socket cleanup as a safety measure
            console.log('[DeviceDiscoveryModel] Calling _forceSocketsCleanup() for additional safety');
            await this._forceSocketsCleanup();
            
            // Reset port if needed
            if (this._config.discoveryPort) {
              try {
                console.log(`[DeviceDiscoveryModel] Attempting to force release port ${this._config.discoveryPort}`);
                await UdpModel.forceReleasePort(this._config.discoveryPort);
                console.log(`[DeviceDiscoveryModel] Force released port ${this._config.discoveryPort}`);
              } catch (portErr) {
                console.error(`[DeviceDiscoveryModel] Failed to force release port ${this._config.discoveryPort}:`, portErr);
              }
            }
            
            console.log('[DeviceDiscoveryModel] Async socket cleanup completed successfully');
          } catch (err) {
            console.error('[DeviceDiscoveryModel] Error closing socket due to forcibly disabled:', err);
            
            // Attempt emergency cleanup if normal close fails
            try {
              console.log('[DeviceDiscoveryModel] Attempting emergency cleanup after socket close failure');
              await this._forceSocketsCleanup();
              this._discoverySocket = null;
              console.log('[DeviceDiscoveryModel] Emergency cleanup completed');
            } catch (cleanupErr) {
              console.error('[DeviceDiscoveryModel] Emergency cleanup also failed:', cleanupErr);
            }
          } finally {
            // Emit event only if we were previously discovering
            if (wasDiscovering) {
              try {
                console.log('[DeviceDiscoveryModel] Emitting onDiscoveryStopped event');
                this.onDiscoveryStopped.emit();
                console.log('[DeviceDiscoveryModel] Emitted onDiscoveryStopped event due to forcibly disabled');
              } catch (emitErr) {
                console.error('[DeviceDiscoveryModel] Error emitting onDiscoveryStopped event:', emitErr);
              }
            } else {
              console.log('[DeviceDiscoveryModel] Not emitting onDiscoveryStopped event (wasDiscovering=false)');
            }
            
            console.log('[DeviceDiscoveryModel] Async cleanup process complete');
          }
        })();
      } else if (wasDiscovering) {
        // If no socket but we were discovering, still emit the stopped event
        console.log('[DeviceDiscoveryModel] No socket exists but wasDiscovering=true, emitting stopped event');
        try {
          this.onDiscoveryStopped.emit();
          console.log('[DeviceDiscoveryModel] Emitted onDiscoveryStopped event due to forcibly disabled (no socket)');
        } catch (err) {
          console.error('[DeviceDiscoveryModel] Error emitting onDiscoveryStopped event:', err);
        }
      } else {
        console.log('[DeviceDiscoveryModel] No socket exists and wasDiscovering=false, no event needed');
      }
    } else {
      console.log('[DeviceDiscoveryModel] Forcibly disabled set to false, discovery can now be started');
      // When enabling, we don't auto-start discovery
      // The user must explicitly start it or it will start via settings change
    }
    
    console.log(`[DeviceDiscoveryModel] Final state: forciblyDisabled=${this._forciblyDisabled}, discovering=${this._discovering}, socket exists=${!!this._discoverySocket}`);
    console.log(`[DeviceDiscoveryModel] ===== SET FORCIBLY DISABLED END (${disabled}) =====`);
  }

  /**
   * Add discovered device to settings
   */
  private _handleSettingsDevice(device: Device): void {
    if (!this._settingsService) {
      console.log('[DeviceDiscoveryModel] No settings service available, cannot add device to settings');
      return;
    }

    // Create settings device from discovered device
    const settingsDevice: ESP32DeviceSettings = {
      id: device.id,
      name: device.name,
      enabled: true,
      autoConnect: false,
      quicConfig: {
        port: device.port,
        host: device.address,
        secure: false
      },
      dataPresentation: {
        $type$: 'ESP32DataPresentation',
        format: 'json'
      },
      lastConnected: Date.now()
    };

    // Add device to settings
    this._settingsService.addDevice(settingsDevice).catch(error => {
      console.error('[DeviceDiscoveryModel] Error adding device to settings:', error);
    });
  }

  /**
   * Register a device owner
   * 
   * Associates a device with its owner's Person ID
   * 
   * @param deviceId The device ID to register
   * @param ownerPersonId The person ID of the owner
   */
  public async registerDeviceOwner(
    deviceId: string,
    ownerPersonId: SHA256IdHash<Person>
  ): Promise<void> {
    try {
      debug(`Registering owner ${ownerPersonId} for device ${deviceId}`);
      
      // Find the device in our list
      const device = this._devices.get(deviceId);
      if (!device) {
        throw new Error(`Device ${deviceId} not found`);
      }
      
      // Update the device with owner information
      device.ownerId = ownerPersonId;
      device.hasValidCredential = true;
      
      // Update the device in our list
      this._devices.set(deviceId, device);
      
      // Emit device updated event
      this.onDeviceUpdated.emit(device);
      
      debug(`Owner ${ownerPersonId} registered for device ${deviceId}`);
    } catch (error) {
      debug(`Error registering owner for device ${deviceId}: %o`, error);
      throw error;
    }
  }

  /**
   * Identify device type based on device data
   */
  private identifyDeviceType(deviceData: any): string {
    // If device already specifies its type, use that
    if (deviceData.deviceType) {
      if (deviceData.deviceType === 'ESP32') return 'ESP32';
      if (deviceData.deviceType === 'Mobile') return 'Mobile';
      if (deviceData.deviceType === 'Desktop') return 'Desktop';
      if (deviceData.deviceType === 'Server') return 'Server';
    }
    
    // Use heuristics to identify device type
    if (deviceData.platform === 'esp32' || deviceData.platform === 'ESP32') {
      return 'ESP32';
    }
    
    if (deviceData.platform === 'android' || deviceData.platform === 'ios') {
      return 'Mobile';
    }
    
    if (deviceData.platform === 'macos' || deviceData.platform === 'windows' || deviceData.platform === 'linux') {
      return 'Desktop';
    }
    
    // Default to Other if we can't identify the type
    return 'Other';
  }
}

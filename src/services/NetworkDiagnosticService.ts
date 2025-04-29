import { AppModel } from '../models/AppModel';
import { LeuteModel } from '@refinio/one.models';
import { ConnectionsModel } from '@refinio/one.models';
import { DeviceSettingsService } from './DeviceSettingsService';
import { NetworkSettingsService } from './NetworkSettingsService';
import { LeuteConnectService } from './LeuteConnectService';

/**
 * Service for diagnosing network connectivity issues
 */
export class NetworkDiagnosticService {
  private appModel: AppModel;
  private leuteModel: LeuteModel;
  private connectionsModel: ConnectionsModel;
  private deviceSettingsService?: DeviceSettingsService;
  private networkSettingsService?: NetworkSettingsService;
  private leuteConnectService?: LeuteConnectService;

  constructor(appModel: AppModel) {
    this.appModel = appModel;
    this.leuteModel = appModel.leuteModel;
    this.connectionsModel = appModel.connectionsModel;
    
    // We don't throw errors if services aren't available - this is a diagnostic tool
    try {
      this.deviceSettingsService = appModel.deviceSettingsService;
    } catch (e) {
      console.log('(DIAGNOSTIC) DeviceSettingsService not available', e);
    }
    
    try {
      this.networkSettingsService = appModel.networkSettingsService;
    } catch (e) {
      console.log('(DIAGNOSTIC) NetworkSettingsService not available', e);
    }
    
    try {
      this.leuteConnectService = appModel.leuteConnectService;
    } catch (e) {
      console.log('(DIAGNOSTIC) LeuteConnectService not available', e);
    }
  }

  /**
   * Run a complete diagnostic of the network stack
   */
  public async runFullDiagnostic(): Promise<DiagnosticReport> {
    const report: DiagnosticReport = {
      timestamp: new Date().toISOString(),
      modelState: this.diagnoseModels(),
      serviceState: this.diagnoseServices(),
      connectionState: this.diagnoseConnections(),
      deviceState: this.diagnoseDevices(),
      recommendations: []
    };

    // Generate recommendations based on diagnostic results
    this.analyzeAndRecommend(report);
    
    return report;
  }

  /**
   * Diagnose the state of core models
   */
  private diagnoseModels(): ModelState {
    const state: ModelState = {
      leuteModelState: {},
      connectionsModelState: {}
    };

    // Check LeuteModel
    if (this.leuteModel) {
      state.leuteModelState = {
        initialised: this.leuteModel.state.current === 'Initialised',
        availableMethods: Object.keys(this.leuteModel).filter(key => 
          typeof (this.leuteModel as any)[key] === 'function'
        ),
        hasPeople: this.leuteModel.people && this.leuteModel.people.length > 0,
        hasSomeones: this.leuteModel.someones && Object.keys(this.leuteModel.someones).length > 0
      };
    }

    // Check ConnectionsModel
    if (this.connectionsModel) {
      state.connectionsModelState = {
        newRoutesEnabled: this.connectionsModel.newRoutesEnabled,
        onlineState: this.connectionsModel.onlineState,
        availableMethods: Object.keys(this.connectionsModel).filter(key => 
          typeof (this.connectionsModel as any)[key] === 'function'
        ),
        listenerMethods: [
          'onUpdated', 'onOnlineStateChange', 'onConnectionsChange', 'onProtocolStart'
        ].filter(method => 
          typeof (this.connectionsModel as any)[method] === 'object' && 
          typeof (this.connectionsModel as any)[method].listen === 'function'
        )
      };
    }

    return state;
  }

  /**
   * Diagnose the state of network services
   */
  private diagnoseServices(): ServiceState {
    const state: ServiceState = {
      devicesSettingsAvailable: !!this.deviceSettingsService,
      networkSettingsAvailable: !!this.networkSettingsService,
      leuteConnectAvailable: !!this.leuteConnectService
    };

    // Check DeviceSettingsService if available
    if (this.deviceSettingsService) {
      try {
        const settings = this.deviceSettingsService.getSettings();
        state.deviceSettings = {
          discoveryEnabled: settings.discoveryEnabled,
          autoConnect: settings.autoConnect,
          discoveryPort: settings.discoveryPort,
          devicesIsArray: Array.isArray(settings.devices),
          deviceCount: Array.isArray(settings.devices) ? settings.devices.length : undefined
        };
      } catch (e) {
        state.deviceSettingsError = `${e}`;
      }
    }

    // Check NetworkSettingsService if available
    if (this.networkSettingsService) {
      try {
        state.networkSettings = {
          leuteConnected: this.networkSettingsService.isLeuteConnected(),
          discoveryEnabled: this.networkSettingsService.isDeviceDiscoveryEnabled(),
          autoConnectEnabled: this.networkSettingsService.isDeviceAutoConnectEnabled()
        };
      } catch (e) {
        state.networkSettingsError = `${e}`;
      }
    }

    // Check LeuteConnectService if available
    if (this.leuteConnectService) {
      try {
        state.leuteConnect = {
          canConnect: true,
          connectionCount: this.leuteConnectService.getConnections()?.length || 0
        };
      } catch (e) {
        state.leuteConnectError = `${e}`;
      }
    }

    return state;
  }

  /**
   * Diagnose connection state
   */
  private diagnoseConnections(): ConnectionState {
    const state: ConnectionState = {
      activeConnections: 0,
      serverConnected: false,
      connectionMethods: []
    };

    if (this.connectionsModel) {
      try {
        // Check for direct connection methods
        const potentialMethods = ['connect', 'disconnect', 'getActiveConnections'];
        state.connectionMethods = potentialMethods.filter(method => 
          typeof (this.connectionsModel as any)[method] === 'function'
        );

        // Try to determine active connections
        if (state.connectionMethods.includes('getActiveConnections')) {
          const connections = (this.connectionsModel as any).getActiveConnections();
          state.activeConnections = connections?.length || 0;
        }

        // Check online state
        state.serverConnected = this.connectionsModel.onlineState === true;
      } catch (e) {
        state.connectionError = `${e}`;
      }
    }

    return state;
  }

  /**
   * Diagnose device state
   */
  private diagnoseDevices(): DeviceState {
    const state: DeviceState = {
      deviceCount: 0,
      knownDevices: []
    };

    try {
      if (this.deviceSettingsService) {
        const settings = this.deviceSettingsService.getSettings();
        
        if (Array.isArray(settings.devices)) {
          state.deviceCount = settings.devices.length;
          state.knownDevices = settings.devices.map(device => ({
            id: device.id,
            name: device.name,
            lastConnected: device.lastConnected
          }));
        } else {
          state.deviceStructureError = 'devices is not an array';
          // Try to extract devices information if possible
          try {
            if (settings.devices && typeof settings.devices === 'object') {
              state.deviceRawData = JSON.stringify(settings.devices);
            }
          } catch (e) {
            // Ignore extraction errors
          }
        }
      } else if (this.appModel.deviceSettings) {
        // Fallback to checking appModel directly
        const deviceSettings = this.appModel.deviceSettings;
        if (Array.isArray(deviceSettings.devices)) {
          state.deviceCount = deviceSettings.devices.length;
          state.knownDevices = deviceSettings.devices.map(device => ({
            id: device.id,
            name: device.name,
            lastConnected: device.lastConnected
          }));
        } else {
          state.deviceStructureError = 'devices is not an array in appModel.deviceSettings';
          state.deviceRawData = JSON.stringify(deviceSettings);
        }
      }
    } catch (e) {
      state.deviceError = `${e}`;
    }

    return state;
  }

  /**
   * Analyze diagnostic data and generate recommendations
   */
  private analyzeAndRecommend(report: DiagnosticReport): void {
    const { modelState, serviceState, connectionState, deviceState } = report;

    // Check service availability
    if (!serviceState.devicesSettingsAvailable) {
      report.recommendations.push({
        issue: 'Device settings service is not available',
        recommendation: 'Ensure DeviceSettingsService is properly initialized in AppModel',
        severity: 'high'
      });
    }

    // Check for initialization order issues
    if (modelState.leuteModelState && !modelState.leuteModelState.initialised) {
      report.recommendations.push({
        issue: 'LeuteModel is not initialized',
        recommendation: 'Ensure LeuteModel is initialized before attempting network operations',
        severity: 'high'
      });
    }

    // Check for device structure issues
    if (deviceState.deviceStructureError) {
      report.recommendations.push({
        issue: 'Device structure error: ' + deviceState.deviceStructureError,
        recommendation: 'Ensure deviceSettings.devices is properly initialized as an array',
        severity: 'high'
      });
    }

    // Check for settings synchronization issues
    if (serviceState.deviceSettings && serviceState.networkSettings) {
      if (serviceState.deviceSettings.discoveryEnabled !== serviceState.networkSettings.discoveryEnabled) {
        report.recommendations.push({
          issue: 'Settings state inconsistency: discoveryEnabled differs between services',
          recommendation: 'Ensure NetworkSettingsService properly propagates changes to DeviceSettingsService',
          severity: 'medium'
        });
      }
      
      if (serviceState.deviceSettings.autoConnect !== serviceState.networkSettings.autoConnectEnabled) {
        report.recommendations.push({
          issue: 'Settings state inconsistency: autoConnect differs between services',
          recommendation: 'Ensure NetworkSettingsService properly propagates changes to DeviceSettingsService',
          severity: 'medium'
        });
      }
    }

    // Check for connection issues
    if (connectionState.serverConnected && connectionState.activeConnections === 0) {
      report.recommendations.push({
        issue: 'Server appears connected but no active connections',
        recommendation: 'Check that connection handlers are properly configured',
        severity: 'medium'
      });
    }

    // Check for missing methods
    if (modelState.connectionsModelState && 
        !modelState.connectionsModelState.availableMethods.includes('getActiveConnections')) {
      report.recommendations.push({
        issue: 'ConnectionsModel missing getActiveConnections method',
        recommendation: 'Use alternative methods like onConnectionsChange to monitor connections',
        severity: 'medium'
      });
    }
  }

  /**
   * Fix common network issues automatically
   */
  public async attemptAutoRepair(): Promise<RepairResult> {
    const result: RepairResult = {
      repairsAttempted: [],
      successful: false,
      message: ''
    };

    // Run diagnostics first
    const diagnosis = await this.runFullDiagnostic();
    
    // Try to repair based on diagnosis
    if (!diagnosis.serviceState.devicesSettingsAvailable && this.appModel) {
      result.repairsAttempted.push('Initializing DeviceSettingsService');
      try {
        // Initialize DeviceSettingsService if missing
        this.appModel.deviceSettingsService = new DeviceSettingsService(this.appModel);
        this.deviceSettingsService = this.appModel.deviceSettingsService;
        result.successful = true;
        result.message += 'Successfully initialized DeviceSettingsService. ';
      } catch (e) {
        result.message += `Failed to initialize DeviceSettingsService: ${e}. `;
      }
    }

    // Try to fix device settings structure if needed
    if (diagnosis.deviceState.deviceStructureError && this.appModel.deviceSettings) {
      result.repairsAttempted.push('Fixing device settings structure');
      try {
        // Initialize devices as an array if it's not
        if (!Array.isArray(this.appModel.deviceSettings.devices)) {
          this.appModel.deviceSettings.devices = [];
          result.successful = true;
          result.message += 'Fixed devices array structure. ';
        }
      } catch (e) {
        result.message += `Failed to fix device settings structure: ${e}. `;
      }
    }

    // Try to sync settings between services
    if (this.networkSettingsService && this.deviceSettingsService) {
      result.repairsAttempted.push('Synchronizing settings between services');
      try {
        const networkSettings = {
          discoveryEnabled: this.networkSettingsService.isDeviceDiscoveryEnabled(),
          autoConnectEnabled: this.networkSettingsService.isDeviceAutoConnectEnabled()
        };
        
        const deviceSettings = this.deviceSettingsService.getSettings();
        
        // Update device settings based on network settings
        if (deviceSettings.discoveryEnabled !== networkSettings.discoveryEnabled ||
            deviceSettings.autoConnect !== networkSettings.autoConnectEnabled) {
          
          await this.deviceSettingsService.updateSettings({
            discoveryEnabled: networkSettings.discoveryEnabled,
            autoConnect: networkSettings.autoConnectEnabled
          });
          
          result.successful = true;
          result.message += 'Synchronized settings between services. ';
        }
      } catch (e) {
        result.message += `Failed to synchronize settings: ${e}. `;
      }
    }

    return result;
  }
}

// Types
export interface DiagnosticReport {
  timestamp: string;
  modelState: ModelState;
  serviceState: ServiceState;
  connectionState: ConnectionState;
  deviceState: DeviceState;
  recommendations: Recommendation[];
}

export interface ModelState {
  leuteModelState?: {
    initialised?: boolean;
    availableMethods?: string[];
    hasPeople?: boolean;
    hasSomeones?: boolean;
  };
  connectionsModelState?: {
    newRoutesEnabled?: boolean;
    onlineState?: boolean;
    availableMethods?: string[];
    listenerMethods?: string[];
  };
}

export interface ServiceState {
  devicesSettingsAvailable: boolean;
  networkSettingsAvailable: boolean;
  leuteConnectAvailable: boolean;
  deviceSettings?: {
    discoveryEnabled?: boolean;
    autoConnect?: boolean;
    discoveryPort?: number;
    devicesIsArray?: boolean;
    deviceCount?: number;
  };
  deviceSettingsError?: string;
  networkSettings?: {
    leuteConnected?: boolean;
    discoveryEnabled?: boolean;
    autoConnectEnabled?: boolean;
  };
  networkSettingsError?: string;
  leuteConnect?: {
    canConnect?: boolean;
    connectionCount?: number;
  };
  leuteConnectError?: string;
}

export interface ConnectionState {
  activeConnections: number;
  serverConnected: boolean;
  connectionMethods: string[];
  connectionError?: string;
}

export interface DeviceState {
  deviceCount: number;
  knownDevices: DeviceInfo[];
  deviceStructureError?: string;
  deviceError?: string;
  deviceRawData?: string;
}

export interface DeviceInfo {
  id: string;
  name?: string;
  lastConnected?: Date;
}

export interface Recommendation {
  issue: string;
  recommendation: string;
  severity: 'low' | 'medium' | 'high';
}

export interface RepairResult {
  repairsAttempted: string[];
  successful: boolean;
  message: string;
} 
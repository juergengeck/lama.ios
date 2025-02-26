import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

/**
 * Device data presentation format
 */
export type DeviceDataFormat = 'json' | 'binary' | 'text';

/**
 * Device data presentation configuration
 */
export interface ESP32DataPresentation {
  $type$: 'ESP32DataPresentation';
  format: DeviceDataFormat;
}

/**
 * Device QUIC configuration
 */
export interface DeviceQuicConfig {
  port?: number;
  host?: string;
  maxDatagramSize?: number;
  discoveryPort?: number;
}

/**
 * Device settings interface
 */
export interface ESP32DeviceSettings {
  id: string;
  name: string;
  enabled: boolean;
  autoConnect: boolean;
  quicConfig: DeviceQuicConfig;
  dataPresentation: ESP32DataPresentation;
  lastConnected?: number;
  personId?: SHA256IdHash<Person>;
}

/**
 * Device settings group interface
 */
export interface DeviceSettingsGroup {
  $type$: 'Settings.device';
  devices: Record<string, ESP32DeviceSettings>;
  discoveryEnabled: boolean;
  discoveryPort: number;
  autoConnect: boolean;
  defaultDataPresentation: ESP32DataPresentation;
} 
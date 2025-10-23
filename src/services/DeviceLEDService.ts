import { DeviceDiscoveryModel } from '@src/models/network/DeviceDiscoveryModel';
import { DeviceModel } from '@src/models/device/DeviceModel';
import { DeviceType } from '@src/models/network/deviceTypes';
import { getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';

export interface LEDDevice {
  id: string;
  type: string;
  ownerId?: string;
  blueLedStatus?: 'on' | 'off' | 'blink';
}

export interface LEDCommandResult {
  success: boolean;
  error?: string;
}

/**
 * Shared LED control service - single implementation for all screens
 */
export class DeviceLEDService {
  /**
   * Toggle LED on an ESP32 device
   */
  static async toggleLED(device: LEDDevice): Promise<LEDCommandResult> {
    console.log('[DeviceLEDService] Toggle LED for:', device.id);

    // Type guard - only support ESP32
    if (device.type !== DeviceType.ESP32) {
      const error = 'LED control is only available for ESP32 devices';
      console.warn('[DeviceLEDService]', error);
      return { success: false, error };
    }

    // Ownership validations
    if (!device.ownerId) {
      const error = `Device ${device.id} is not owned - cannot control LED`;
      console.warn('[DeviceLEDService]', error);
      return { success: false, error };
    }

    const currentUserId = getInstanceOwnerIdHash();
    if (device.ownerId !== currentUserId) {
      const error = `Ownership mismatch - device owner: ${device.ownerId}, current user: ${currentUserId}`;
      console.warn('[DeviceLEDService]', error);
      return { success: false, error };
    }

    try {
      const deviceModel = DeviceModel.getInstance();
      const deviceDiscoveryModel = deviceModel['_deviceDiscoveryModel'];

      if (!deviceDiscoveryModel) {
        const error = 'DeviceDiscoveryModel not available';
        console.warn('[DeviceLEDService]', error);
        return { success: false, error };
      }

      const esp32Manager = await deviceDiscoveryModel.getESP32ConnectionManager();
      if (!esp32Manager) {
        const error = 'ESP32ConnectionManager not available';
        console.warn('[DeviceLEDService]', error);
        return { success: false, error };
      }

      // Check authentication state
      const esp32Device = esp32Manager.getDevice(device.id);
      if (!esp32Device || !esp32Device.isAuthenticated) {
        const error = `Device ${device.id} is not authenticated yet`;
        console.warn('[DeviceLEDService]', error);
        return { success: false, error };
      }

      const nextStatus: 'on' | 'off' = device.blueLedStatus === 'on' ? 'off' : 'on';
      const command = {
        type: 'led_control' as const,
        command: 'led',
        deviceId: device.id,
        action: nextStatus === 'on' ? 'blue_on' : 'blue_off',
        timestamp: Date.now(),
        manual: true
      };

      const response = await esp32Manager.sendCommand(device.id, command);

      if (response.status === 'success' || response.status === 'sent') {
        console.log('[DeviceLEDService] LED command sent successfully');

        // Update the LED status in DeviceDiscoveryModel immediately
        // This ensures the UI reflects the change before the device confirms it
        deviceDiscoveryModel.updateDeviceLEDStatus(device.id, nextStatus);

        // Persist LED state to storage for recovery after restart
        try {
          await deviceModel.updateDeviceState(device.id, { blueLedStatus: nextStatus });
          console.log('[DeviceLEDService] ✅ Persisted LED state:', nextStatus);
        } catch (persistError) {
          console.warn('[DeviceLEDService] Failed to persist LED state:', persistError);
          // Continue - the LED command was still sent successfully
        }

        return { success: true };
      } else {
        const error = response.error || response.message || 'LED command failed';
        console.error('[DeviceLEDService]', error);
        return { success: false, error };
      }
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      console.error('[DeviceLEDService] LED command failed with error:', err);
      return { success: false, error };
    }
  }
}

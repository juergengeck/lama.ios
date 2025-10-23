/**
 * Shared service for device ownership operations
 * Used by both DeviceListScreen and HierarchicalDeviceList
 */

import { DeviceDiscoveryModel } from '@src/models/network/DeviceDiscoveryModel';
import { getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';

export interface DeviceForOwnership {
  id: string;
  type: string;
  address: string;
  port: number;
  ownerId?: string;
  online?: boolean;
  connected?: boolean;
}

export interface OwnershipResult {
  success: boolean;
  error?: string;
  wasTimeout?: boolean;
}

export class DeviceOwnershipService {
  /**
   * Claim ownership of a device
   * Returns true if successful, false otherwise
   */
  public static async claimOwnership(device: DeviceForOwnership): Promise<OwnershipResult> {
    const currentUserPersonId = getInstanceOwnerIdHash();

    console.log(`[DeviceOwnershipService] Claiming ownership of ${device.id}`);
    console.log(`[DeviceOwnershipService] Device info:`, {
      id: device.id,
      type: device.type,
      address: device.address,
      port: device.port,
      online: device.online,
      currentOwner: device.ownerId
    });

    // Check if already owned
    if (device.ownerId === currentUserPersonId) {
      console.log(`[DeviceOwnershipService] Device ${device.id} already owned by current user`);
      return { success: true };
    }

    const discoveryModel = DeviceDiscoveryModel.getInstance();

    try {
      // First attempt
      console.log(`[DeviceOwnershipService] First claim attempt for ${device.id}`);
      let success = await discoveryModel.claimDeviceOwnership(device.id);

      if (success) {
        console.log(`[DeviceOwnershipService] ✅ Device ${device.id} claimed successfully on first attempt`);
        return { success: true };
      }

      // Retry once on timeout
      console.log(`[DeviceOwnershipService] First attempt failed, retrying ${device.id} after 500ms...`);
      await new Promise(resolve => setTimeout(resolve, 500));

      success = await discoveryModel.claimDeviceOwnership(device.id);

      if (success) {
        console.log(`[DeviceOwnershipService] ✅ Device ${device.id} claimed successfully on retry`);
        return { success: true, wasTimeout: true };
      }

      console.warn(`[DeviceOwnershipService] ❌ Failed to claim ${device.id} after retry`);
      return { success: false, error: 'Claim timed out after retry', wasTimeout: true };

    } catch (error) {
      console.error(`[DeviceOwnershipService] ❌ Error claiming ${device.id}:`, error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Remove ownership of a device
   */
  public static async removeOwnership(device: DeviceForOwnership): Promise<OwnershipResult> {
    console.log(`[DeviceOwnershipService] Removing ownership of ${device.id}`);

    const discoveryModel = DeviceDiscoveryModel.getInstance();

    try {
      // If device is offline/not connected, force removal
      const forceRemove = !device.online || !device.connected;
      if (forceRemove) {
        console.log(`[DeviceOwnershipService] Device ${device.id} is offline/not connected - using force remove`);
      }

      await discoveryModel.removeDeviceOwnership(device.id, forceRemove);

      console.log(`[DeviceOwnershipService] ✅ Removed ownership of ${device.id}`);
      return { success: true };

    } catch (error) {
      console.error(`[DeviceOwnershipService] ❌ Error removing ownership of ${device.id}:`, error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Toggle ownership (claim if unowned, remove if owned)
   */
  public static async toggleOwnership(device: DeviceForOwnership): Promise<OwnershipResult> {
    const currentUserPersonId = getInstanceOwnerIdHash();
    const isOwned = device.ownerId === currentUserPersonId;

    if (isOwned) {
      return await this.removeOwnership(device);
    } else {
      return await this.claimOwnership(device);
    }
  }
}

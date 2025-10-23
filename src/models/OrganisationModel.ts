import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { getObjectWithType } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import type { OrganisationRegistry, Organisation, Department, Room } from '@OneObjectInterfaces';
import { getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';

// Define state and event types for consistency with AppModel pattern
export type OrganisationModelState = 'Uninitialised' | 'Initialising' | 'Initialised';
export type OrganisationModelEvent = 'init' | 'ready' | 'error';

/**
 * Model for managing organizations, departments, and rooms
 * Maintains a root list of organisations and traverses the object graph
 */
export default class OrganisationModel extends StateMachine<OrganisationModelState, OrganisationModelEvent> {
  private registryHash?: SHA256Hash<OrganisationRegistry>;
  private organisationIds: Set<SHA256IdHash<Organisation>> = new Set();

  // Events for UI updates
  public readonly onDeviceAssigned = new OEvent<(deviceId: string, roomHash: SHA256Hash) => void>();
  public readonly onDeviceRemoved = new OEvent<(deviceId: string, roomHash: SHA256Hash) => void>();

  constructor() {
    super();

    // Set up states properly following AppModel pattern
    this.addState('Uninitialised');
    this.addState('Initialising');
    this.addState('Initialised');
    this.setInitialState('Uninitialised');

    // Set up events
    this.addEvent('init');
    this.addEvent('ready');
    this.addEvent('error');

    // Set up transitions
    this.addTransition('init', 'Uninitialised', 'Initialising');
    this.addTransition('ready', 'Initialising', 'Initialised');
    this.addTransition('error', 'Initialising', 'Uninitialised');
  }

  async init(): Promise<void> {
    if (this.currentState !== 'Uninitialised') {
      console.log('[OrganisationModel] Already initialized, state:', this.currentState);
      return;
    }

    console.log('[OrganisationModel] Starting initialization...');
    this.triggerEvent('init'); // Uninitialised -> Initialising

    try {
      // Check if recipes are available
      const { hasRecipe, getKnownTypes } = await import('@refinio/one.core/lib/object-recipes.js');
      const hasOrgRegistry = hasRecipe('OrganisationRegistry');
      console.log('[OrganisationModel] OrganisationRegistry recipe available:', hasOrgRegistry);
      if (!hasOrgRegistry) {
        console.error('[OrganisationModel] OrganisationRegistry recipe NOT registered - this should not happen!');
        // List all registered recipes for debugging
        const knownTypes = getKnownTypes();
        console.log('[OrganisationModel] 📋 Total registered recipes:', knownTypes.length);
        console.log('[OrganisationModel] 📋 All registered recipe types:', knownTypes.sort().join(', '));

        // Check for similar names
        const orgRelated = knownTypes.filter(t => t.toLowerCase().includes('organ'));
        console.log('[OrganisationModel] 🔍 Organisation-related types:', orgRelated);
      }

      const owner = getInstanceOwnerIdHash();

      // Calculate the registry idHash based on owner (ID field)
      const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
      const registryIdObject = {
        $type$: 'OrganisationRegistry' as const,
        owner
      };
      const registryIdHash = await calculateIdHashOfObj(registryIdObject) as SHA256IdHash<OrganisationRegistry>;

      // Try to load existing registry
      try {
        const versionedRegistry = await getObjectByIdHash<OrganisationRegistry>(registryIdHash);
        if (versionedRegistry?.obj) {
          this.registryHash = versionedRegistry.hash;
          this.organisationIds = new Set(versionedRegistry.obj.organisations || []);
          console.log('[OrganisationModel] Loaded registry with', this.organisationIds.size, 'organisations');
        }
      } catch (error) {
        // Registry doesn't exist yet - create it
        console.log('[OrganisationModel] No existing registry, creating new one');
        await this.saveRegistry();
      }

      console.log('[OrganisationModel] ✅ Initialized');
      this.triggerEvent('ready'); // Initialising -> Initialised
    } catch (error) {
      console.error('[OrganisationModel] ❌ Failed to initialize:', error);
      this.triggerEvent('error'); // Initialising -> Uninitialised
      throw error;
    }
  }

  /**
   * Save the registry to storage
   */
  private async saveRegistry(): Promise<void> {
    const registry: OrganisationRegistry = {
      $type$: 'OrganisationRegistry',
      owner: getInstanceOwnerIdHash(),
      organisations: Array.from(this.organisationIds)
    };

    const result = await storeVersionedObject(registry);
    this.registryHash = result.hash;
    console.log('[OrganisationModel] Saved registry with', this.organisationIds.size, 'organisations');
  }

  /**
   * Create a new organization
   */
  async createOrganisation(name: string, description?: string, owner?: SHA256IdHash): Promise<SHA256IdHash> {
    if (this.currentState !== 'Initialised') {
      throw new Error('OrganisationModel not initialized');
    }

    const organisation: Organisation = {
      $type$: 'Organisation',
      name,
      description,
      owner: owner || getInstanceOwnerIdHash(),
      created: Date.now(),
      modified: Date.now(),
      departments: []
    };

    const result = await storeVersionedObject(organisation);

    // Add to registry
    this.organisationIds.add(result.idHash);
    await this.saveRegistry();

    console.log('[OrganisationModel] Created organisation:', name, 'with idHash:', result.idHash);
    return result.idHash;
  }

  /**
   * Get all organizations (latest versions)
   */
  async getAllOrganisations(): Promise<Array<{ hash: SHA256Hash; idHash: SHA256IdHash; organisation: Organisation }>> {
    if (this.currentState !== 'Initialised') {
      console.warn('[OrganisationModel] Not initialized, current state:', this.currentState);
      return [];
    }

    const orgsWithHashes: Array<{ hash: SHA256Hash; idHash: SHA256IdHash; organisation: Organisation }> = [];

    // Read each organisation from storage by idHash (gets latest version)
    for (const idHash of this.organisationIds) {
      try {
        const versionedOrg = await getObjectByIdHash<Organisation>(idHash);
        if (versionedOrg?.obj) {
          orgsWithHashes.push({
            hash: versionedOrg.hash,
            idHash: versionedOrg.idHash,
            organisation: versionedOrg.obj
          });
        }
      } catch (error) {
        console.warn('[OrganisationModel] Failed to load organisation:', idHash, error);
      }
    }

    console.log('[OrganisationModel] Loaded', orgsWithHashes.length, 'organisations');
    return orgsWithHashes;
  }

  /**
   * Create a department within an organization
   */
  async createDepartment(
    organisationIdHash: SHA256IdHash,
    name: string,
    description?: string
  ): Promise<SHA256IdHash> {
    if (this.currentState !== 'Initialised') {
      throw new Error('OrganisationModel not initialized');
    }

    // Get the parent organisation
    const versionedOrg = await getObjectByIdHash<Organisation>(organisationIdHash);
    if (!versionedOrg?.obj) {
      throw new Error('Organisation not found');
    }

    const department: Department = {
      $type$: 'Department',
      name,
      description,
      owner: getInstanceOwnerIdHash(),
      organisation: organisationIdHash,
      created: Date.now(),
      modified: Date.now(),
      rooms: []
    };

    const deptResult = await storeVersionedObject(department);

    // Add department to organisation's departments array
    const org = versionedOrg.obj;
    const updatedOrg: Organisation = {
      ...org,
      modified: Date.now(),
      departments: [...(org.departments || []), deptResult.idHash]
    };

    await storeVersionedObject(updatedOrg);

    console.log('[OrganisationModel] Created department:', name, 'with idHash:', deptResult.idHash);
    return deptResult.idHash;
  }

  /**
   * Get all departments by traversing from organizations
   */
  async getAllDepartments(): Promise<Array<{ hash: SHA256Hash; idHash: SHA256IdHash; department: Department }>> {
    if (this.currentState !== 'Initialised') {
      console.warn('[OrganisationModel] Not ready for departments query');
      return [];
    }

    const deptsWithHashes: Array<{ hash: SHA256Hash; idHash: SHA256IdHash; department: Department }> = [];

    // Get all organisations and traverse to departments
    const orgs = await this.getAllOrganisations();

    for (const { organisation } of orgs) {
      if (!organisation.departments) continue;

      for (const deptIdHash of organisation.departments) {
        try {
          const versionedDept = await getObjectByIdHash<Department>(deptIdHash);
          if (versionedDept?.obj) {
            deptsWithHashes.push({
              hash: versionedDept.hash,
              idHash: versionedDept.idHash,
              department: versionedDept.obj
            });
          }
        } catch (error) {
          console.warn('[OrganisationModel] Failed to load department:', deptIdHash, error);
        }
      }
    }

    console.log('[OrganisationModel] Loaded', deptsWithHashes.length, 'departments');
    return deptsWithHashes;
  }

  /**
   * Get a specific organization by idHash
   */
  private async getOrganisation(idHash: SHA256IdHash): Promise<Organisation | null> {
    try {
      const versionedOrg = await getObjectByIdHash<Organisation>(idHash);
      return versionedOrg?.obj || null;
    } catch (error) {
      console.error('[OrganisationModel] Error getting organisation:', error);
      return null;
    }
  }

  /**
   * Create a room within a department
   */
  async createRoom(
    departmentIdHash: SHA256IdHash,
    name: string,
    description?: string
  ): Promise<SHA256IdHash> {
    if (this.currentState !== 'Initialised') {
      throw new Error('OrganisationModel not initialized');
    }

    // Get the parent department
    const versionedDept = await getObjectByIdHash<Department>(departmentIdHash);
    if (!versionedDept?.obj) {
      throw new Error('Department not found');
    }

    const room: Room = {
      $type$: 'Room',
      name,
      description,
      owner: getInstanceOwnerIdHash(),
      department: departmentIdHash,
      created: Date.now(),
      modified: Date.now(),
      devices: []
    };

    const roomResult = await storeVersionedObject(room);

    // Add room to department's rooms array
    const dept = versionedDept.obj;
    const updatedDept: Department = {
      ...dept,
      modified: Date.now(),
      rooms: [...(dept.rooms || []), roomResult.idHash]
    };

    await storeVersionedObject(updatedDept);

    console.log('[OrganisationModel] Created room:', name, 'with idHash:', roomResult.idHash);
    return roomResult.idHash;
  }

  /**
   * Get all rooms by traversing from departments
   */
  async getAllRooms(): Promise<Array<{ hash: SHA256Hash; idHash: SHA256IdHash; room: Room }>> {
    if (this.currentState !== 'Initialised') {
      console.warn('[OrganisationModel] Not ready for rooms query');
      return [];
    }

    const roomsWithHashes: Array<{ hash: SHA256Hash; idHash: SHA256IdHash; room: Room }> = [];

    // Get all departments and traverse to rooms
    const depts = await this.getAllDepartments();

    for (const { department } of depts) {
      if (!department.rooms) continue;

      for (const roomIdHash of department.rooms) {
        try {
          const versionedRoom = await getObjectByIdHash<Room>(roomIdHash);
          if (versionedRoom?.obj) {
            roomsWithHashes.push({
              hash: versionedRoom.hash,
              idHash: versionedRoom.idHash,
              room: versionedRoom.obj
            });
          }
        } catch (error) {
          console.warn('[OrganisationModel] Failed to load room:', roomIdHash, error);
        }
      }
    }

    console.log('[OrganisationModel] Loaded', roomsWithHashes.length, 'rooms');
    return roomsWithHashes;
  }

  /**
   * Add a device to a room
   */
  async addDeviceToRoom(roomHash: SHA256Hash, deviceId: string): Promise<void> {
    if (this.currentState !== 'Initialised') {
      throw new Error('OrganisationModel not initialized');
    }

    console.log('[OrganisationModel] addDeviceToRoom called - roomHash:', roomHash, 'deviceId:', deviceId);

    // Get the room using getObjectWithType (takes content hash) not getObjectByIdHash (takes idHash)
    // getAllRooms() returns content hashes (dataHash), not identity hashes (idHash)
    const room = await getObjectWithType(roomHash, 'Room') as Room;

    console.log('[OrganisationModel] Room retrieved:', room ? room.name : 'NOT FOUND');
    console.log('[OrganisationModel] Room object:', JSON.stringify(room, null, 2));

    if (!room || room.$type$ !== 'Room') {
      console.error('[OrganisationModel] ❌ Room not found for hash:', roomHash);
      throw new Error('Room not found');
    }

    if (!room.department) {
      console.error('[OrganisationModel] ❌ Room missing department field:', roomHash);
      throw new Error('Room missing department field');
    }

    // Get the Device ONE.core object from DeviceModel
    const { DeviceModel } = await import('./device/DeviceModel');
    const deviceModel = DeviceModel.getInstance();

    if (!deviceModel || !deviceModel.isInitialized()) {
      throw new Error('DeviceModel not initialized');
    }

    // Get the device to ensure it exists and get its idHash
    const device = await deviceModel.getDevice(deviceId);
    if (!device) {
      throw new Error(`Device ${deviceId} not found in DeviceModel`);
    }

    // Device is already a versioned object, so we can use its idHash directly
    // The Device ID is based on: owner + name (see DeviceRecipe)
    const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
    const deviceIdObject = {
      $type$: 'Device',
      owner: device.owner,
      name: device.name
    } as const;
    const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash;

    console.log('[OrganisationModel] Adding device to room:', {
      deviceId,
      deviceIdHash,
      deviceOwner: device.owner,
      deviceName: device.name,
      roomName: room.name,
      roomHash
    });

    // Add device idHash to room if not already present
    const devices = room.devices || [];

    // Check if device is already in room
    if (devices.includes(deviceIdHash)) {
      console.log('[OrganisationModel] Device', deviceId, 'already in room', room.name);

      // Verify the device can actually be loaded by this idHash
      try {
        const testLoad = await getObjectByIdHash(deviceIdHash);
        if (!testLoad || !testLoad.obj) {
          console.warn('[OrganisationModel] Device idHash exists in room but cannot be loaded - removing and re-adding');
          // Remove broken reference and re-add below
          const filteredDevices = devices.filter(id => id !== deviceIdHash);
          const cleanedRoom: Room = {
            $type$: 'Room',
            name: room.name,
            ...(room.description !== undefined && { description: room.description }),
            owner: room.owner,
            department: room.department,
            created: room.created,
            modified: Date.now(),
            devices: [...filteredDevices, deviceIdHash]
          };
          await storeVersionedObject(cleanedRoom);
          console.log('[OrganisationModel] ✅ Cleaned and re-added device', deviceId, 'to room', room.name);
          this.onDeviceAssigned.emit(deviceId, roomHash);
          return;
        }
      } catch (err) {
        console.error('[OrganisationModel] Error verifying device in room:', err);
      }

      // Device is valid, emit event anyway for UI refresh
      this.onDeviceAssigned.emit(deviceId, roomHash);
      return;
    }

    // Create updated room object (new version)
    const updatedRoom: Room = {
      $type$: 'Room',
      name: room.name,
      ...(room.description !== undefined && { description: room.description }),
      owner: room.owner,
      department: room.department,
      created: room.created,
      modified: Date.now(),
      devices: [...devices, deviceIdHash]
    };

    // Store new version of the room
    const updatedResult = await storeVersionedObject(updatedRoom);
    console.log('[OrganisationModel] Created new room version with hash:', updatedResult.hash);
    console.log('[OrganisationModel] ✅ Added device', deviceId, '(idHash:', deviceIdHash, ') to room', room.name);

    // Issue organizational ownership credential
    try {
      // Get organisation and department hashes
      const departmentObj = await getObjectWithType(room.department, 'Department');
      if (!departmentObj) {
        throw new Error('Department not found');
      }

      const organisationIdHash = (departmentObj as any).organisation as SHA256Hash;
      const departmentIdHash = room.department;
      const roomIdHash = updatedResult.idHash as SHA256IdHash;

      // Issue the credential documenting ownership and organizational assignment
      await deviceModel.issueOrganizationalOwnershipCredential(
        deviceId,
        organisationIdHash,
        departmentIdHash,
        roomIdHash
      );

      console.log('[OrganisationModel] ✅ Issued organizational ownership credential for device', deviceId);
    } catch (error) {
      console.error('[OrganisationModel] ❌ Failed to issue organizational ownership credential:', error);
      // Don't fail the room assignment if credential issuance fails
    }

    // Emit event for UI refresh
    this.onDeviceAssigned.emit(deviceId, roomHash);
  }

  /**
   * Remove a device from a room
   */
  async removeDeviceFromRoom(roomHash: SHA256Hash, deviceId: string): Promise<void> {
    if (this.currentState !== 'Initialised') {
      throw new Error('OrganisationModel not initialized');
    }

    // Get the room using getObjectWithType (for versioned objects)
    const room = await getObjectWithType(roomHash, 'Room') as Room;

    if (!room || room.$type$ !== 'Room') {
      throw new Error('Room not found');
    }

    if (!room.department) {
      throw new Error('Room missing department field');
    }

    // Get the Device ONE.core object from DeviceModel
    const { DeviceModel } = await import('./device/DeviceModel');
    const deviceModel = DeviceModel.getInstance();

    if (!deviceModel || !deviceModel.isInitialized()) {
      throw new Error('DeviceModel not initialized');
    }

    // Get the device to get its idHash
    const device = await deviceModel.getDevice(deviceId);
    if (!device) {
      console.warn('[OrganisationModel] Device', deviceId, 'not found in DeviceModel');
      return;
    }

    // Calculate the device's idHash (based on owner + name)
    const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
    const deviceIdObject = {
      $type$: 'Device',
      owner: device.owner,
      name: device.name
    } as const;
    const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash;

    // Remove device idHash from room
    if (room.devices && room.devices.includes(deviceIdHash)) {
      // Create updated room object (new version)
      // Explicitly include all required fields, omit optional fields if undefined
      const updatedRoom: Room = {
        $type$: 'Room',
        name: room.name,
        ...(room.description !== undefined && { description: room.description }),
        owner: room.owner,
        department: room.department,
        created: room.created,
        modified: Date.now(),
        devices: room.devices.filter(id => id !== deviceIdHash)
      };

      // Store new version of the room
      const updatedResult = await storeVersionedObject(updatedRoom);

      // No need to post to channel again - idHash is already there from creation
      // storeVersionedObject updates the version graph, getObjectByIdHash will return latest version

      console.log('[OrganisationModel] ✅ Removed device', deviceId, '(hash:', deviceIdHash, ') from room', room.name);

      // Emit event for UI refresh
      this.onDeviceRemoved.emit(deviceId, roomHash);
    }
  }

  /**
   * Get the full organisation path for a device (Organisation - Department - Room)
   * Returns null if device is not assigned to a room
   */
  async getDeviceOrganisationPath(deviceId: string): Promise<{
    organisation: Organisation;
    department: Department;
    room: Room;
    path: string;
  } | null> {
    if (this.currentState !== 'Initialised') {
      return null;
    }

    try {
      // Get the Device ONE.core object from DeviceModel to get its idHash
      const { DeviceModel } = await import('./device/DeviceModel');
      const deviceModel = DeviceModel.getInstance();

      if (!deviceModel || !deviceModel.isInitialized()) {
        return null;
      }

      const device = await deviceModel.getDevice(deviceId);
      if (!device) {
        return null;
      }

      // Calculate the device's idHash
      const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
      const deviceIdObject = {
        $type$: 'Device',
        owner: device.owner,
        name: device.name
      } as const;
      const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash;

      // Find room containing the device idHash
      const rooms = await this.getAllRooms();
      const roomEntry = rooms.find(r => r.room.devices?.includes(deviceIdHash));

      if (!roomEntry) {
        return null;
      }

      const room = roomEntry.room;

      // Get department (versioned object)
      const versionedDept = await getObjectByIdHash<Department>(room.department);
      const department = versionedDept?.obj;

      if (!department || department.$type$ !== 'Department') {
        return null;
      }

      // Get organisation (versioned object)
      const versionedOrg = await getObjectByIdHash<Organisation>(department.organisation);
      const organisation = versionedOrg?.obj;

      if (!organisation || organisation.$type$ !== 'Organisation') {
        return null;
      }

      const path = `${organisation.name} - ${department.name} - ${room.name}`;

      return {
        organisation,
        department,
        room,
        path
      };
    } catch (error) {
      console.error('[OrganisationModel] Error getting device path:', error);
      return null;
    }
  }

  /**
   * Get all rooms a device is assigned to
   */
  async getDeviceRooms(deviceId: string): Promise<Array<{ hash: SHA256Hash; room: Room }>> {
    if (this.currentState !== 'Initialised') {
      return [];
    }

    try {
      // Get the Device ONE.core object from DeviceModel to get its idHash
      const { DeviceModel } = await import('./device/DeviceModel');
      const deviceModel = DeviceModel.getInstance();

      if (!deviceModel || !deviceModel.isInitialized()) {
        return [];
      }

      const device = await deviceModel.getDevice(deviceId);
      if (!device) {
        return [];
      }

      // Calculate the device's idHash
      const { calculateIdHashOfObj } = await import('@refinio/one.core/lib/util/object.js');
      const deviceIdObject = {
        $type$: 'Device',
        owner: device.owner,
        name: device.name
      } as const;
      const deviceIdHash = await calculateIdHashOfObj(deviceIdObject) as SHA256IdHash;

      const rooms = await this.getAllRooms();
      return rooms.filter(r => r.room.devices?.includes(deviceIdHash));
    } catch (error) {
      console.error('[OrganisationModel] Error getting device rooms:', error);
      return [];
    }
  }
}
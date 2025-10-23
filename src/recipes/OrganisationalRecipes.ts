import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Recipe } from '@refinio/one.core/lib/recipes.js';

/**
 * Organisation Recipes for ONE.core
 *
 * Defines the structure for organizational hierarchy: Organisation -> Department -> Room -> Devices
 */

// Registry recipe - stores the root list of organisations (versioned object)
export const OrganisationRegistryRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'OrganisationRegistry',
  rule: [
    {
      itemprop: 'owner',
      itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) },
      isId: true
    },
    {
      itemprop: 'organisations',
      itemtype: {
        type: 'array',
        item: { type: 'referenceToId', allowedTypes: new Set(['Organisation']) }
      }
    }
  ]
};

// Recipe definitions
export const OrganisationRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'Organisation',
  rule: [
    { itemprop: 'name', isId: true, itemtype: { type: 'string' } },
    { itemprop: 'description', itemtype: { type: 'string' }, optional: true },
    { itemprop: 'owner', itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) } },
    { itemprop: 'created', itemtype: { type: 'number' } },
    { itemprop: 'modified', itemtype: { type: 'number' } },
    { itemprop: 'departments', itemtype: { type: 'array', item: { type: 'referenceToId', allowedTypes: new Set(['Department']) } }, optional: true },
    { itemprop: 'settings', itemtype: { type: 'map', key: { type: 'string' }, value: { type: 'string' } }, optional: true }
  ]
};

export const DepartmentRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'Department',
  rule: [
    { itemprop: 'name', isId: true, itemtype: { type: 'string' } },
    { itemprop: 'organisation', isId: true, itemtype: { type: 'referenceToId', allowedTypes: new Set(['Organisation']) } },
    { itemprop: 'description', itemtype: { type: 'string' }, optional: true },
    { itemprop: 'owner', itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) } },
    { itemprop: 'created', itemtype: { type: 'number' } },
    { itemprop: 'modified', itemtype: { type: 'number' } },
    { itemprop: 'rooms', itemtype: { type: 'array', item: { type: 'referenceToId', allowedTypes: new Set(['Room']) } }, optional: true },
    { itemprop: 'settings', itemtype: { type: 'map', key: { type: 'string' }, value: { type: 'string' } }, optional: true }
  ]
};

export const RoomRecipe: Recipe = {
  $type$: 'Recipe',
  name: 'Room',
  rule: [
    { itemprop: 'name', isId: true, itemtype: { type: 'string' } },
    { itemprop: 'department', isId: true, itemtype: { type: 'referenceToId', allowedTypes: new Set(['Department']) } },
    { itemprop: 'description', itemtype: { type: 'string' }, optional: true },
    { itemprop: 'owner', itemtype: { type: 'referenceToId', allowedTypes: new Set(['Person']) } },
    { itemprop: 'created', itemtype: { type: 'number' } },
    { itemprop: 'modified', itemtype: { type: 'number' } },
    { itemprop: 'devices', itemtype: { type: 'array', item: { type: 'referenceToId', allowedTypes: new Set(['Device']) } }, optional: true },
    { itemprop: 'settings', itemtype: { type: 'map', key: { type: 'string' }, value: { type: 'string' } }, optional: true }
  ]
};

// Type declarations matching @OneObjectInterfaces.d.ts
export interface OrganisationRegistry {
  $type$: 'OrganisationRegistry';
  owner: SHA256IdHash<Person>;
  organisations: SHA256IdHash<Organisation>[];
}

export interface Organisation {
  $type$: 'Organisation';
  name: string;
  description?: string;
  owner: SHA256IdHash<Person>;
  created: number;
  modified: number;
  departments?: SHA256IdHash<Department>[];
  settings?: Map<string, string>;
}

export interface Department {
  $type$: 'Department';
  name: string;
  organisation: SHA256IdHash<Organisation>;
  description?: string;
  owner: SHA256IdHash<Person>;
  created: number;
  modified: number;
  rooms?: SHA256IdHash<Room>[];
  settings?: Map<string, string>;
}

export interface Room {
  $type$: 'Room';
  name: string;
  department: SHA256IdHash<Department>;
  description?: string;
  owner: SHA256IdHash<Person>;
  created: number;
  modified: number;
  devices?: SHA256IdHash[];
  settings?: Map<string, string>;
}

// Add ONE Core type augmentation - REQUIRED for recipe registration
declare module '@OneObjectInterfaces' {
  interface OneVersionedObjectInterfaces {
    OrganisationRegistry: OrganisationRegistry;
    Organisation: Organisation;
    Department: Department;
    Room: Room;
  }

  interface OneIdObjectInterfaces {
    OrganisationRegistry: Pick<OrganisationRegistry, '$type$' | 'owner'>;
    Organisation: Pick<Organisation, '$type$' | 'name'>;
    Department: Pick<Department, '$type$' | 'name' | 'organisation'>;
    Room: Pick<Room, '$type$' | 'name' | 'department'>;
  }
}

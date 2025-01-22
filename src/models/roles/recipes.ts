/**
 * Role Model Recipes
 * 
 * Defines recipes for role management models.
 * Core recipes (like Access, Group) are handled by one.core.
 * This module only defines app-specific role recipes.
 */

import type { Recipe } from '@refinio/one.core/lib/recipes';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { OneObjectTypeNames } from '@refinio/one.core/lib/recipes';

// Use core Group type
export type { Group } from '@refinio/one.core/lib/recipes';

// No app-specific role recipes needed - using core ones
export const RoleRecipes: Recipe[] = [];

// No app-specific reverse maps needed - using core ones
export const RoleReverseMaps: [string, Set<string>][] = [];
export const RoleReverseMapsForIdObjects: [string, Set<string>][] = [];

export default {
    RoleRecipes,
    RoleReverseMaps,
    RoleReverseMapsForIdObjects,
};
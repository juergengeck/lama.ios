/**
 * @deprecated This manager duplicates one.core's instance management functionality.
 * Use one.core's instance management directly:
 * - For instance creation: use initInstance from @refinio/one.core/lib/instance
 * - For cleanup: use closeAndDeleteCurrentInstance from @refinio/one.core/lib/instance
 * - For instance access: use getCurrentInstance from @refinio/one.core/lib/instance
 */

import type { Instance } from '@refinio/one.core/lib/recipes.js';
import { closeAndDeleteCurrentInstance } from '@refinio/one.core/lib/instance.js';
import { createError } from '@refinio/one.core/lib/errors.js';

class InstanceManager {
    private instance: Instance | null = null;

    /**
     * @deprecated Use getCurrentInstance from one.core directly
     */
    getInstance(): Instance | null {
        return this.instance;
    }

    /**
     * @deprecated Use one.core's instance management directly
     */
    setInstance(instance: Instance): void {
        this.instance = instance;
    }

    /**
     * @deprecated Use closeAndDeleteCurrentInstance from one.core directly
     */
    async cleanup(): Promise<void> {
        if (this.instance) {
            await closeAndDeleteCurrentInstance();
            this.instance = null;
        }
    }
}

// Export singleton instance
export const instanceManager = new InstanceManager();

export default {
    instanceManager,
};
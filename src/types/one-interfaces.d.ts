/**
 * ONE Object Interfaces
 * 
 * Extends the ONE object interfaces with our custom types.
 */

import type { RoleCertificate } from '../models/roles/recipes';

export interface UITracker {
    elementId: string;
    action: string;
    timestamp: number;
    screenContext?: string;
    metadata?: Record<string, unknown>;
}

declare module '@OneObjectInterfaces' {
    interface OneCertificateInterfaces {
        RoleCertificate: RoleCertificate;
        TrustKeysCertificate: {
            $type$: 'TrustKeysCertificate';
            profile: string;
        };
    }

    interface OneUnversionedObjectInterfaces {
        UITracker: UITracker;
    }
} 

// Add empty default export since this is a type-only file
export default {};
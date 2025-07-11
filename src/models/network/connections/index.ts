/**
 * Lama ConnectionsModel Integration
 * 
 * This module provides lama-specific utilities and configurations for working
 * with the one.models ConnectionsModel while maintaining full compatibility.
 * 
 * Rather than copying the entire ConnectionsModel, this approach:
 * 1. Re-exports the original ConnectionsModel from one.models
 * 2. Provides lama-specific configuration presets
 * 3. Adds utility functions for lama's multi-transport architecture
 * 4. Maintains compatibility with existing TransportManager
 */

// Re-export the original ConnectionsModel and types
export { default as ConnectionsModel } from '@refinio/one.models/lib/models/ConnectionsModel.js';

// Import necessary types for our utilities
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { createMessageBus } from '@refinio/one.core/lib/message-bus.js';
import type Plugin from '@refinio/one.models/lib/misc/Connection/Connection';

const MessageBus = createMessageBus('LamaConnectionsUtils');

/**
 * Lama-specific configuration presets for ConnectionsModel
 * These presets provide common configurations used in lama's architecture
 */
export const LamaConnectionsPresets = {
    /**
     * Full networking configuration (matches one.leute)
     * Used when ConnectionsModel handles all networking
     */
    FULL_NETWORKING: {
        acceptIncomingConnections: true,
        establishOutgoingConnections: true,
        allowPairing: true,
        acceptUnknownInstances: true,
        acceptUnknownPersons: false,
        allowDebugRequests: true,
        pairingTokenExpirationDuration: 60000 * 15, // 15 minutes
        noImport: false,
        noExport: false
    },

    /**
     * Pairing-only configuration
     * Used when TransportManager handles networking but pairing is needed
     */
    PAIRING_ONLY: {
        acceptIncomingConnections: false,
        establishOutgoingConnections: false,
        allowPairing: true,
        acceptUnknownInstances: true,
        acceptUnknownPersons: false,
        allowDebugRequests: true,
        pairingTokenExpirationDuration: 60000 * 15, // 15 minutes
        noImport: false,
        noExport: false
    },

    /**
     * Minimal configuration for development/testing
     */
    MINIMAL: {
        acceptIncomingConnections: false,
        establishOutgoingConnections: false,
        allowPairing: true, // Pairing module must exist for listeners, even if not used
        acceptUnknownInstances: false,
        acceptUnknownPersons: false,
        allowDebugRequests: true,
        pairingTokenExpirationDuration: 60000, // 1 minute
        noImport: true,
        noExport: true
    },

    /**
     * Development configuration with enhanced debugging
     */
    DEVELOPMENT: {
        acceptIncomingConnections: true,
        establishOutgoingConnections: true,
        allowPairing: true,
        acceptUnknownInstances: true,
        acceptUnknownPersons: true, // Allow unknown persons for testing
        allowDebugRequests: true,
        pairingTokenExpirationDuration: 60000 * 30, // 30 minutes
        noImport: false,
        noExport: false
    }
} as const;

/**
 * Lama-specific ConnectionsModel configuration builder
 * Helps create configurations tailored for lama's needs
 */
export class LamaConnectionsConfigBuilder {
    private config: any = {};

    /**
     * Start with a preset configuration
     */
    static fromPreset(preset: keyof typeof LamaConnectionsPresets): LamaConnectionsConfigBuilder {
        const builder = new LamaConnectionsConfigBuilder();
        builder.config = { ...LamaConnectionsPresets[preset] };
        return builder;
    }

    /**
     * Set the communication server URL
     */
    withCommServerUrl(url: string): LamaConnectionsConfigBuilder {
        this.config.commServerUrl = url;
        return this;
    }

    /**
     * Enable or disable pairing
     */
    withPairing(enabled: boolean): LamaConnectionsConfigBuilder {
        this.config.allowPairing = enabled;
        return this;
    }

    /**
     * Set pairing token expiration duration
     */
    withPairingExpiration(duration: number): LamaConnectionsConfigBuilder {
        this.config.pairingTokenExpirationDuration = duration;
        return this;
    }

    /**
     * Enable or disable incoming connections
     */
    withIncomingConnections(enabled: boolean): LamaConnectionsConfigBuilder {
        this.config.acceptIncomingConnections = enabled;
        return this;
    }

    /**
     * Enable or disable outgoing connections
     */
    withOutgoingConnections(enabled: boolean): LamaConnectionsConfigBuilder {
        this.config.establishOutgoingConnections = enabled;
        return this;
    }

    /**
     * Enable or disable debug requests
     */
    withDebugRequests(enabled: boolean): LamaConnectionsConfigBuilder {
        this.config.allowDebugRequests = enabled;
        return this;
    }

    /**
     * Configure for TransportManager integration
     * Disables ConnectionsModel networking but keeps pairing
     */
    forTransportManager(): LamaConnectionsConfigBuilder {
        this.config.acceptIncomingConnections = false;
        this.config.establishOutgoingConnections = false;
        this.config.allowPairing = true; // Keep pairing for protocol compatibility
        return this;
    }

    /**
     * Configure for standalone operation (no TransportManager)
     */
    forStandalone(): LamaConnectionsConfigBuilder {
        this.config.acceptIncomingConnections = true;
        this.config.establishOutgoingConnections = true;
        this.config.allowPairing = true;
        return this;
    }

    /**
     * Build the final configuration
     */
    build(): any {
        MessageBus.send('log', 'Lama ConnectionsModel configuration built:', this.config);
        return { ...this.config };
    }
}

/**
 * Utility functions for working with ConnectionsModel in lama
 */
export const LamaConnectionsUtils = {
    /**
     * Create a configuration for lama's TransportManager architecture
     */
    createTransportManagerConfig(commServerUrl: string): any {
        return LamaConnectionsConfigBuilder
            .fromPreset('PAIRING_ONLY')
            .withCommServerUrl(commServerUrl)
            .forTransportManager()
            .build();
    },

    /**
     * Create a configuration for standalone operation (like one.leute)
     */
    createStandaloneConfig(commServerUrl: string): any {
        return LamaConnectionsConfigBuilder
            .fromPreset('FULL_NETWORKING')
            .withCommServerUrl(commServerUrl)
            .forStandalone()
            .build();
    },

    /**
     * Create a development configuration with enhanced debugging
     */
    createDevelopmentConfig(commServerUrl: string): any {
        return LamaConnectionsConfigBuilder
            .fromPreset('DEVELOPMENT')
            .withCommServerUrl(commServerUrl)
            .build();
    },

    /**
     * Log connection statistics for debugging
     */
    logConnectionStats(connectionsModel: any, prefix: string = '[Lama]'): void {
        try {
            const connections = connectionsModel.connectionsInfo();
            const onlineState = connectionsModel.onlineState;
            
            MessageBus.send('log', `${prefix} Connection Statistics:`, {
                totalConnections: connections.length,
                onlineState,
                connections: connections.map((conn: any) => ({
                    id: conn.id,
                    state: conn.state,
                    personId: conn.personId,
                    instanceId: conn.instanceId
                }))
            });
        } catch (error) {
            MessageBus.send('log', `${prefix} Failed to get connection stats:`, error);
        }
    },

    /**
     * Check if a person is connected
     */
    isPersonConnected(connectionsModel: any, personId: SHA256IdHash<Person>): boolean {
        try {
            const connections = connectionsModel.connectionsInfo();
            return connections.some((conn: any) => conn.personId === personId);
        } catch (error) {
            MessageBus.send('log', 'Failed to check person connection:', error);
            return false;
        }
    }
};

/**
 * Type definitions for lama-specific extensions
 */
export interface LamaConnectionsModelInstance {
    // Re-export all original ConnectionsModel methods
    init(blacklistGroup?: any): Promise<void>;
    shutdown(): Promise<void>;
    connectionsInfo(filterConnectionInfos?: any): any[];
    debugDump(header?: string): void;
    enableAllConnections(): Promise<void>;
    disableAllConnections(): Promise<void>;
    
    // Properties
    onlineState: boolean;
    newRoutesEnabled: boolean;
    pairing: any;
    onOnlineStateChange: any;
    onConnectionsChange: any;
    onProtocolStart: any;
}

/**
 * Factory function to create a ConnectionsModel with lama-specific configuration
 */
export function createLamaConnectionsModel(
    leuteModel: any,
    preset: keyof typeof LamaConnectionsPresets,
    commServerUrl: string,
    customizations?: any
): any {
    const ConnectionsModel = require('@refinio/one.models/lib/models/ConnectionsModel.js').default;
    
    const config = LamaConnectionsConfigBuilder
        .fromPreset(preset)
        .withCommServerUrl(commServerUrl)
        .build();

    // Apply any custom configurations
    const finalConfig = { ...config, ...customizations };

    MessageBus.send('log', 'Creating Lama ConnectionsModel with config:', finalConfig);
    
    return new ConnectionsModel(leuteModel, finalConfig);
}

/**
 * Default export for convenience
 */
export default {
    LamaConnectionsPresets,
    LamaConnectionsConfigBuilder,
    LamaConnectionsUtils,
    createLamaConnectionsModel
}; 
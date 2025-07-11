/**
 * ConnectionFactory - Wraps Connection constructor to ensure ChumPlugin is added immediately
 * 
 * This follows the one.leute pattern of ensuring every Connection instance has the ChumPlugin
 * loaded before any messages are processed, preventing JSON parse errors on the "synchronisation" message.
 */

import { ChumPlugin } from '../plugins/ChumPlugin';
import { getLogger } from '../../../utils/logger';

const log = getLogger('ConnectionFactory');

/**
 * Wraps the original Connection constructor to automatically add ChumPlugin
 */
export function createConnectionFactory() {
    // Get the original Connection constructor
    const OriginalConnection = require('@refinio/one.models/lib/misc/Connection/Connection.js').default;
    
    if (!OriginalConnection) {
        throw new Error('Could not find original Connection constructor');
    }
    
    // Create wrapper constructor
    function WrappedConnection(...args: any[]) {
        log.info('🏭 Creating Connection with automatic ChumPlugin injection');
        
        // Create the original connection
        const connection = new OriginalConnection(...args);
        
        // Immediately add ChumPlugin before any messages can be processed
        try {
            connection.addPlugin(new ChumPlugin(), { before: 'PromisePlugin' });
            log.info('✅ ChumPlugin successfully added to new Connection');
        } catch (error) {
            log.error('❌ Failed to add ChumPlugin to Connection:', error);
            throw error;
        }
        
        return connection;
    }
    
    // Copy static properties and prototype
    Object.setPrototypeOf(WrappedConnection.prototype, OriginalConnection.prototype);
    Object.setPrototypeOf(WrappedConnection, OriginalConnection);
    
    // Copy static properties
    Object.getOwnPropertyNames(OriginalConnection).forEach(name => {
        if (name !== 'length' && name !== 'name' && name !== 'prototype') {
            Object.defineProperty(WrappedConnection, name, 
                Object.getOwnPropertyDescriptor(OriginalConnection, name) || {}
            );
        }
    });
    
    return WrappedConnection;
}

/**
 * Installs the Connection factory globally by monkey-patching the module cache
 */
export function installConnectionFactory(): void {
    try {
        log.info('🔧 Installing global ConnectionFactory with ChumPlugin injection');
        
        const connectionModulePath = require.resolve('@refinio/one.models/lib/misc/Connection/Connection.js');
        const wrappedConstructor = createConnectionFactory();
        
        // Replace the default export in the module cache
        if (require.cache[connectionModulePath]) {
            require.cache[connectionModulePath].exports.default = wrappedConstructor;
            log.info('✅ ConnectionFactory installed successfully - all new Connections will have ChumPlugin');
        } else {
            log.warn('⚠️ Connection module not yet loaded - factory will be installed when first required');
            
            // Hook into the require system to catch when the module is first loaded
            const Module = require('module');
            const originalRequire = Module.prototype.require;
            
            Module.prototype.require = function(id: string) {
                const result = originalRequire.apply(this, arguments);
                
                if (id === '@refinio/one.models/lib/misc/Connection/Connection.js' || 
                    id.endsWith('/misc/Connection/Connection.js')) {
                    if (result.default && typeof result.default === 'function') {
                        result.default = wrappedConstructor;
                        log.info('✅ ConnectionFactory installed via require hook');
                    }
                }
                
                return result;
            };
        }
        
    } catch (error) {
        log.error('❌ Failed to install ConnectionFactory:', error);
        throw error;
    }
} 
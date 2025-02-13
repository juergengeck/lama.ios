/**
 * Message Bus Debug Listener
 * 
 * Listens to one.core's message bus and logs all events to help with debugging.
 */

import { createMessageBus } from '@refinio/one.core/lib/message-bus';

// Create message bus instances for different components
const debugBus = createMessageBus('debug');
const modelsDebugBus = createMessageBus('one.models');
const initDebugBus = createMessageBus('Initialization');
const leuteDebugBus = createMessageBus('LeuteModel');
const channelDebugBus = createMessageBus('ChannelManager');
const connectionsDebugBus = createMessageBus('ConnectionsModel');
const oneCoreDebugBus = createMessageBus('one.core');
const cryptoHelpersBus = createMessageBus('crypto-helpers');
const registrationBus = createMessageBus('Registration');
const storageBus = createMessageBus('Storage');
const multiUserBus = createMessageBus('MultiUser');

export function setupMessageBusDebug() {
    console.log('[MessageBus] Setting up debug listeners');

    // Only listen for errors and critical events
    const buses = {
        debug: debugBus,
        'one.models': modelsDebugBus,
        'Init': initDebugBus,
        'LeuteModel': leuteDebugBus,
        'ChannelManager': channelDebugBus,
        'ConnectionsModel': connectionsDebugBus,
        'one.core': oneCoreDebugBus,
        'crypto-helpers': cryptoHelpersBus,
        'Registration': registrationBus,
        'Storage': storageBus,
        'MultiUser': multiUserBus
    };

    // Set up error listeners for all buses
    Object.entries(buses).forEach(([name, bus]) => {
        // Listen for errors, except for Storage
        if (name !== 'Storage') {
            bus.on('error.*', (src: string, ...data: unknown[]) => {
                console.error(`[${name} Error] ${src}:`, ...data);
            });
        }

        // Listen for critical events and registration/storage events
        if (name === 'Init' || name === 'crypto-helpers' || 
            name === 'Registration' || name === 'MultiUser') {
            bus.on('critical.*', (src: string, ...data: unknown[]) => {
                console.log(`[${name}] ${src}:`, ...data);
            });
            bus.on('info.*', (src: string, ...data: unknown[]) => {
                console.log(`[${name}] ${src}:`, ...data);
            });
        }
    });

    console.log('[MessageBus] Debug listeners ready');
}

export default {
    setupMessageBusDebug,
};
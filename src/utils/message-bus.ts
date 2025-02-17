/**
 * Message Bus Debug Listener
 * 
 * Listens to one.core's message bus and logs all events to help with debugging.
 */

import { createMessageBus } from '@refinio/one.core/lib/message-bus';

export function setupMessageBusDebug() {
    console.log('[MessageBus] Setting up debug listeners');

    // Create message bus instances for different components
    const buses = {
        debug: createMessageBus('debug'),
        'one.models': createMessageBus('one.models'),
        'Init': createMessageBus('Initialization'),
        'LeuteModel': createMessageBus('LeuteModel'),
        'ChannelManager': createMessageBus('ChannelManager'),
        'ConnectionsModel': createMessageBus('ConnectionsModel'),
        'one.core': createMessageBus('one.core'),
        'Registration': createMessageBus('Registration'),
        'Storage': createMessageBus('Storage'),
        'MultiUser': createMessageBus('MultiUser')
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
        if (name === 'Init' || name === 'Registration' || name === 'MultiUser') {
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
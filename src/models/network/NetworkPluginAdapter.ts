import ConnectionPlugin, {
  type ConnectionIncomingEvent,
  type ConnectionOutgoingEvent
} from '@refinio/one.models/lib/misc/Connection/ConnectionPlugin';
import type { NetworkPlugin } from './NetworkPlugin';

/**
 * An adapter that makes our NetworkPlugin compatible with the one.models Connection
 * plugin system.
 *
 * It translates incoming connection events (open, close, message) into calls
 * on the NetworkPlugin instance.
 */
export class NetworkPluginAdapter extends ConnectionPlugin {
  private networkPlugin: NetworkPlugin;

  constructor(networkPlugin: NetworkPlugin) {
    // The name 'NetworkPluginAdapter' is for debugging purposes in one.models
    super('NetworkPluginAdapter');
    this.networkPlugin = networkPlugin;
  }

  /**
   * Handles events coming from the WebSocket/lower-level plugins.
   * This is where we hook into the connection lifecycle.
   */
  transformIncomingEvent(event: ConnectionIncomingEvent): ConnectionIncomingEvent | null {
    switch (event.type) {
      case 'opened':
        this.networkPlugin.onConnectionOpened();
        break;
      case 'closed':
        this.networkPlugin.onConnectionClosed();
        break;
      case 'message':
        // Handle ping messages before they reach JSON-parsing plugins
        if (typeof event.data === 'string' && event.data === 'ping') {
          console.log(`[NetworkPluginAdapter] 📥 RECV ping - intercepting before JSON plugins`);
          
          // Let our NetworkPlugin handle the ping (it will send pong)
          this.networkPlugin.onMessage(event.data);
          
          // Return null to stop the ping message from propagating to other plugins
          // This prevents JSON-parsing plugins from trying to parse "ping" as JSON
          return null;
        }
        
        // For all other messages, let our NetworkPlugin handle them
        this.networkPlugin.onMessage(event.data);
        break;
    }
    // Return the event to allow it to continue through the plugin chain
    return event;
  }

  /**
   * Handles events going out towards the WebSocket.
   * We don't need to modify outgoing events for now.
   */
  transformOutgoingEvent(event: ConnectionOutgoingEvent): ConnectionOutgoingEvent | null {
    // We don't need to modify outgoing events for this adapter
    // Return the event to allow it to continue through the plugin chain
    return event;
  }
} 
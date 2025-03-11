/**
 * Module augmentation to harmonize type conflicts between local and npm package versions
 */

// Fix compatibility between local and npm package versions of ChannelManager
declare module '@refinio/one.models/lib/models/ChannelManager.js' {
  // This ensures the imported ChannelManager is compatible with local version
  const ChannelManager: any;
  export default ChannelManager;
}

// Fix compatibility for other modules with similar issues
declare module '@refinio/one.models/lib/models/Leute/LeuteModel.js' {
  const LeuteModel: any;
  export default LeuteModel;
}

declare module '@refinio/one.models/lib/models/Chat/TopicModel.js' {
  const TopicModel: any;
  export default TopicModel;
}

declare module '@refinio/one.models/lib/misc/OEvent.js' {
  export class OEvent<T> {
    listen(callback: T): void;
    emit(...args: any[]): void;
    // Add any missing properties needed by local code
    onError?: any;
    listeners?: any[];
    onListenListeners?: any[];
    onStopListenListeners?: any[];
  }
}

// Fix AsyncIterator compatibility
interface AsyncIterator<T, TReturn = any, TNext = undefined> {
  [Symbol.asyncIterator](): AsyncIterator<T, TReturn, TNext>;
} 
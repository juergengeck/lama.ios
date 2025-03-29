/**
 * Type declarations for application-specific ONE object types
 * Following the pattern outlined in one.core README
 */
declare module '@OneCoreTypes' {
  // Register our application versioned object types
  export interface OneVersionedObjectInterfaces {
    // LLM is a versioned object type since it has metadata that changes over time
    LLM: LLM;
  }

  // Register our application unversioned object types
  export interface OneUnversionedObjectInterfaces {
    // Add application-specific unversioned object types here
  }

  // Register our application ID object types
  export interface OneIdObjectInterfaces {
    // Add application-specific ID object types here
  }

  // Import the LLM type definition from @OneObjectInterfaces
  import type { LLM } from '@OneObjectInterfaces';

  // App-specific interfaces can be added here
} 
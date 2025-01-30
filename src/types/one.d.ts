/// <reference path="../../node_modules/@refinio/one.core/@OneObjectInterfaces.d.ts" />
/// <reference path="../../node_modules/@refinio/one.models/@OneObjectInterfaces.d.ts" />

declare module '@OneObjectInterfaces' {
  export interface OneUnversionedObjectInterfaces {
    // Extend with any additional types if needed
  }

  export interface OneVersionedObjectInterfaces {
    AIModelMetadata: import('../models/ai/AIModelManager').AIModelMetadata;
  }
}

declare module '@refinio/one.core' {
  export * from '@refinio/one.core/lib';
}

declare module '@refinio/one.models' {
  export * from '@refinio/one.models/lib';
  export interface Questionnaire {
    url?: string;
    name?: string;
    title?: string;
  }
} 
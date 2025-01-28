import type { ModelMetadataStorage } from './models/ai/ModelManager';

declare module '@OneObjectInterfaces' {
  export interface OneVersionedObjectInterfaces {
    ModelMetadataStorage: ModelMetadataStorage;
  }
  
  export interface OneIdObjectInterfaces {
    ModelMetadataStorage: Pick<ModelMetadataStorage, '$type$' | 'blobHash'>;
  }
} 
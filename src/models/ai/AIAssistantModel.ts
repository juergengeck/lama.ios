import { CoreMLModel } from './CoreMLModel';
import { MLXModel } from './MLXModel';
import { Platform } from 'react-native';
import { AIProvider } from './types';
import { LLM } from '../../types/llm';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects';

// ... existing imports ...

export class AIAssistantModel {
  // ... existing properties ...

  /**
   * Get the appropriate model implementation based on backend and platform
   */
  private getModelImplementation(metadata: LLM): AIProvider {
    if (!metadata.localModel?.path) {
      throw new Error('Model path not found');
    }

    // Check if model specifies a backend
    const backend = metadata.localModel?.backend || 'mlx'; // Default to MLX

    // On iOS, prefer CoreML for supported models
    if (Platform.OS === 'ios' && backend === 'coreml') {
      return new CoreMLModel(metadata.localModel.path, {
        contextSize: metadata.contextLength,
        batchSize: 512,
        memoryLimit: 0 // No limit
      });
    }

    // Use MLX as fallback on iOS/macOS
    if (Platform.OS === 'ios' || Platform.OS === 'macos') {
      return new MLXModel(metadata.localModel.path, {
        contextSize: metadata.contextLength,
        batchSize: 512
      });
    }

    throw new Error('No supported model implementation available for this platform');
  }

  /**
   * Initialize a model from configuration
   */
  async initializeModel(modelConfig: LLM): Promise<void> {
    if (!modelConfig.personId) {
      throw new Error('Model configuration must include personId');
    }

    try {
      // Initialize model implementation
      const modelImpl = this.getModelImplementation(modelConfig);
      await modelImpl.initialize();

      // Store model metadata
      const model: LLM = {
        $type$: 'LLM',
        name: modelConfig.name,
        filename: modelConfig.filename,
        modelType: modelConfig.modelType,
        deleted: modelConfig.deleted,
        createdAt: modelConfig.createdAt,
        size: modelConfig.size,
        capabilities: modelConfig.capabilities,
        lastInitialized: Date.now(),
        lastUsed: modelConfig.lastUsed,
        usageCount: modelConfig.usageCount,
        personId: modelConfig.personId,
        architecture: modelConfig.architecture,
        parameters: modelConfig.parameters,
        contextLength: modelConfig.contextLength,
        threads: modelConfig.threads,
        quantization: modelConfig.quantization,
        localModel: modelConfig.localModel
      };

      await storeVersionedObject(model);
    } catch (error) {
      console.error('[AIAssistantModel] Failed to initialize model:', error);
      throw error;
    }
  }

  // ... rest of the class implementation ...
} 
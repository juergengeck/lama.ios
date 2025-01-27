import { useCallback, useEffect, useState } from 'react';
import { useOne } from '@/providers/app/OneProvider';
import { AIAssistantModel } from '../../models/AIAssistantModel';
import { ExpoFullmoon, type FullmoonConfig } from 'expo-fullmoon';
import { type SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import { type BLOB } from '@refinio/one.core/lib/recipes';
import { type Model } from '../../models/Model';
import { type LocalAISettings } from '../../types/ai';

interface ModelMetadata {
  name?: string;
  architecture?: string;
  parameters?: number;
  contextLength?: number;
  quantization?: string;
}

interface ModelInfo {
  name: string;
  version: string;
  size: number;
  hash: SHA256Hash<BLOB>;
  isDownloaded: boolean;
  metadata?: ModelMetadata;
}

interface DownloadProgress {
  totalBytes: number;
  receivedBytes: number;
  percent: number;
}

interface UseFullmoonModelOptions {
  onError?: (error: Error) => void;
  onProgress?: (progress: DownloadProgress) => void;
}

export function useFullmoonModel({ onError, onProgress }: UseFullmoonModelOptions = {}) {
  const { model } = useOne();
  const [isSupported, setIsSupported] = useState<boolean>(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress>({
    totalBytes: 0,
    receivedBytes: 0,
    percent: 0
  });
  const [fullmoon] = useState(() => new ExpoFullmoon());

  // Check if native LLM is supported
  useEffect(() => {
    async function checkSupport() {
      try {
        if (!model) {
          setIsSupported(false);
          return;
        }
        const supported = await fullmoon.checkMetalSupport();
        setIsSupported(supported);
      } catch (err) {
        console.log('Native LLM not supported:', err);
        setIsSupported(false);
      }
    }
    checkSupport();
  }, [model, fullmoon]);

  // If not supported, return early with empty implementations
  if (!isSupported) {
    return {
      downloading: false,
      progress: { totalBytes: 0, receivedBytes: 0, percent: 0 },
      isSupported: false,
      getAvailableModels: async () => [],
      downloadModel: async () => { throw new Error('Native LLM not supported'); },
      deleteModel: async () => { throw new Error('Native LLM not supported'); },
      getCurrentModel: async () => undefined
    };
  }

  // Get available models
  const getAvailableModels = useCallback(async (): Promise<ModelInfo[]> => {
    try {
      if (!model) return [];
      const aiModel = (model as Model).topicModel as unknown as AIAssistantModel;
      const config = aiModel.getProviderConfig('local');
      if (!config || !('modelBlobHash' in config.settings) || !config.settings.modelBlobHash) return [];

      // Cast modelBlobHash to SHA256Hash<BLOB> since it comes from one.core storage
      const hash = config.settings.modelBlobHash as unknown as SHA256Hash<BLOB>;

      return [{
        name: config.settings.modelName ?? 'Unknown Model',
        version: 'unknown',
        size: 0,
        hash,
        isDownloaded: true,
        metadata: {
          name: config.settings.modelName,
          architecture: config.settings.architecture
        }
      }];
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to get available models');
      onError?.(error);
      throw error;
    }
  }, [model, onError]);

  // Download a model
  const downloadModel = useCallback(async (url: string, metadata: ModelMetadata): Promise<void> => {
    try {
      setDownloading(true);
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error('Failed to download model');
      }

      // Update progress
      const totalBytes = Number(response.headers.get('content-length')) || 0;
      let receivedBytes = 0;

      const reader = response.body?.getReader();
      if (!reader) throw new Error('Failed to read response');

      const chunks: Uint8Array[] = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        receivedBytes += value.length;
        const progress = {
          totalBytes,
          receivedBytes,
          percent: totalBytes ? (receivedBytes / totalBytes) * 100 : 0
        };
        setProgress(progress);
        onProgress?.(progress);
      }

      // Combine chunks into a single buffer
      const buffer = new Uint8Array(receivedBytes);
      let position = 0;
      for (const chunk of chunks) {
        buffer.set(chunk, position);
        position += chunk.length;
      }

      // Update model path in settings
      if (!model) return;
      const aiModel = (model as Model).topicModel as unknown as AIAssistantModel;
      const config = aiModel.getProviderConfig('local');
      if (config && 'threads' in config.settings) {
        const settings: LocalAISettings = {
          ...config.settings,
          modelName: metadata.name,
          architecture: metadata.architecture,
          modelBlobHash: buffer.toString(), // Convert buffer to string
          threads: config.settings.threads,
          batchSize: config.settings.batchSize,
          temperature: config.settings.temperature
        };
        await aiModel.updateProviderConfig('local', {
          ...config,
          settings
        });
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to download model');
      onError?.(error);
      throw error;
    } finally {
      setDownloading(false);
    }
  }, [model, onError, onProgress]);

  // Delete a model
  const deleteModel = useCallback(async (hash: SHA256Hash<BLOB>): Promise<void> => {
    try {
      // Update model path in settings if this was the current model
      if (!model) return;
      const aiModel = (model as Model).topicModel as unknown as AIAssistantModel;
      const config = aiModel.getProviderConfig('local');
      if (config && 'modelBlobHash' in config.settings && config.settings.modelBlobHash === hash) {
        await aiModel.updateProviderConfig('local', {
          settings: {
            ...config.settings,
            modelBlobHash: undefined,
            modelName: undefined,
            architecture: undefined
          } as LocalAISettings
        });
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to delete model');
      onError?.(error);
      throw error;
    }
  }, [model, onError]);

  // Get current model info
  const getCurrentModel = useCallback(async (): Promise<ModelInfo | undefined> => {
    if (!model) return undefined;
    const aiModel = (model as Model).topicModel as unknown as AIAssistantModel;
    const config = aiModel.getProviderConfig('local');
    if (!config || !('modelBlobHash' in config.settings) || !config.settings.modelBlobHash) return undefined;

    // Cast modelBlobHash to SHA256Hash<BLOB> since it comes from one.core storage
    const hash = config.settings.modelBlobHash as unknown as SHA256Hash<BLOB>;

    return {
      name: config.settings.modelName ?? 'Unknown Model',
      version: 'unknown',
      size: 0,
      hash,
      isDownloaded: true,
      metadata: {
        name: config.settings.modelName,
        architecture: config.settings.architecture
      }
    };
  }, [model]);

  return {
    downloading,
    progress,
    isSupported: true,
    getAvailableModels,
    downloadModel,
    deleteModel,
    getCurrentModel
  };
} 
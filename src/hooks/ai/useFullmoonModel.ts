import { useCallback, useEffect, useState } from 'react';
import { useOne } from '@/providers/app/OneProvider';
import { AIAssistantModel } from '../../models/AIAssistantModel';
import * as FileSystem from 'expo-file-system';

interface ModelInfo {
  name: string;
  version: string;
  size: number;
  path: string;
  isDownloaded: boolean;
  hash?: string;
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

  // Check if native LLM is supported
  useEffect(() => {
    async function checkSupport() {
      try {
        if (!model) {
          setIsSupported(false);
          return;
        }
        const aiModel = model.getModel(AIAssistantModel);
        const provider = aiModel.getEnabledAIProvider();
        setIsSupported(!!provider);
      } catch (err) {
        console.log('Native LLM not supported:', err);
        setIsSupported(false);
      }
    }
    checkSupport();
  }, [model]);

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

  // Get model directory path
  const getModelDir = useCallback(async () => {
    const dir = `${FileSystem.documentDirectory}fullmoon/models`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    return dir;
  }, []);

  // Get available models
  const getAvailableModels = useCallback(async (): Promise<ModelInfo[]> => {
    try {
      const dir = await getModelDir();
      const files = await FileSystem.readDirectoryAsync(dir);
      
      const models = await Promise.all(files.map(async (file) => {
        const path = `${dir}/${file}`;
        const info = await FileSystem.getInfoAsync(path, { size: true });
        if (!info.exists) {
          return null;
        }
        const [name, version] = file.split('-v');
        
        return {
          name,
          version: version?.replace('.gguf', '') ?? '1.0',
          size: info.size,
          path,
          isDownloaded: true
        };
      }));

      return models.filter((model): model is ModelInfo => model !== null);
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to get available models');
      onError?.(error);
      throw error;
    }
  }, [getModelDir, onError]);

  // Download a model
  const downloadModel = useCallback(async (url: string, filename: string): Promise<void> => {
    try {
      setDownloading(true);
      const dir = await getModelDir();
      const path = `${dir}/${filename}`;

      const downloadResumable = FileSystem.createDownloadResumable(
        url,
        path,
        {},
        (downloadProgress) => {
          if (downloadProgress.totalBytesExpectedToWrite) {
            const progress = {
              totalBytes: downloadProgress.totalBytesExpectedToWrite,
              receivedBytes: downloadProgress.totalBytesWritten,
              percent: downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite * 100
            };
            setProgress(progress);
            onProgress?.(progress);
          }
        }
      );

      const result = await downloadResumable.downloadAsync();
      if (!result) {
        throw new Error('Download failed');
      }

      // Update model path in settings
      const aiModel = model?.getModel(AIAssistantModel);
      const config = aiModel?.getProviderConfig('local');
      if (config) {
        await aiModel?.updateProviderConfig('local', {
          settings: {
            ...config.settings,
            modelPath: path
          }
        });
      }
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to download model');
      onError?.(error);
      throw error;
    } finally {
      setDownloading(false);
    }
  }, [getModelDir, model, onError, onProgress]);

  // Delete a model
  const deleteModel = useCallback(async (path: string): Promise<void> => {
    try {
      await FileSystem.deleteAsync(path);

      // Update model path in settings
      const aiModel = model?.getModel(AIAssistantModel);
      const config = aiModel?.getProviderConfig('local');
      if (config?.settings.modelPath === path) {
        await aiModel?.updateProviderConfig('local', {
          settings: {
            ...config.settings,
            modelPath: ''
          }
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
    const aiModel = model?.getModel(AIAssistantModel);
    const config = aiModel?.getProviderConfig('local');
    if (!config?.settings.modelPath) return undefined;

    const path = config.settings.modelPath;
    const info = await FileSystem.getInfoAsync(path, { size: true });
    if (!info.exists) return undefined;

    const filename = path.split('/').pop() ?? '';
    const [name, version] = filename.split('-v');

    return {
      name,
      version: version?.replace('.gguf', '') ?? '1.0',
      size: info.size,
      path,
      isDownloaded: true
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
import { useCallback, useEffect, useState } from 'react';
import { useInstance } from '@refinio/one.core/lib/hooks';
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

interface FileInfo {
  exists: boolean;
  uri: string;
  size?: number;
  isDirectory?: boolean;
}

interface DownloadResult {
  uri: string;
  status: number;
  headers: Record<string, string>;
  md5?: string;
  size: number;
}

interface UseFullmoonModelOptions {
  onError?: (error: Error) => void;
  onProgress?: (progress: DownloadProgress) => void;
}

export function useFullmoonModel({ onError, onProgress }: UseFullmoonModelOptions = {}) {
  const instance = useInstance();
  const model = instance.getModel(AIAssistantModel);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress>({
    totalBytes: 0,
    receivedBytes: 0,
    percent: 0
  });

  // Get model directory path
  const getModelDir = useCallback(async () => {
    const dir = `${FileSystem.documentDirectory}fullmoon/models`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    return dir;
  }, []);

  // Get info about available models
  const getAvailableModels = useCallback(async (): Promise<ModelInfo[]> => {
    try {
      const dir = await getModelDir();
      const files = await FileSystem.readDirectoryAsync(dir);
      
      return Promise.all(files.map(async file => {
        const path = `${dir}/${file}`;
        const info = await FileSystem.getInfoAsync(path) as FileInfo;
        const [name, version] = file.split('-v');
        
        return {
          name,
          version: version?.replace('.gguf', '') ?? '1.0',
          size: info.size ?? 0,
          path,
          isDownloaded: info.exists
        };
      }));
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to get available models');
      onError?.(error);
      throw error;
    }
  }, [getModelDir, onError]);

  // Download a model
  const downloadModel = useCallback(async (
    url: string,
    name: string,
    version: string
  ): Promise<ModelInfo> => {
    try {
      setDownloading(true);
      setProgress({
        totalBytes: 0,
        receivedBytes: 0,
        percent: 0
      });

      const dir = await getModelDir();
      const filename = `${name}-v${version}.gguf`;
      const path = `${dir}/${filename}`;

      // Check if already exists
      const existing = await FileSystem.getInfoAsync(path) as FileInfo;
      if (existing.exists) {
        return {
          name,
          version,
          size: existing.size ?? 0,
          path,
          isDownloaded: true
        };
      }

      // Download file with progress tracking
      const downloadResumable = FileSystem.createDownloadResumable(
        url,
        path,
        {
          md5: true,
          headers: {
            'Accept': 'application/octet-stream'
          }
        },
        (downloadProgress) => {
          if (downloadProgress.totalBytesExpectedToWrite > 0) {
            const currentProgress = {
              totalBytes: downloadProgress.totalBytesExpectedToWrite,
              receivedBytes: downloadProgress.totalBytesWritten,
              percent: (downloadProgress.totalBytesWritten / downloadProgress.totalBytesExpectedToWrite) * 100
            };
            setProgress(currentProgress);
            onProgress?.(currentProgress);
          }
        }
      );

      const download = await downloadResumable.downloadAsync() as DownloadResult;
      
      // Compute hash for validation
      const response = await fetch(url + '.sha256');
      const expectedHash = await response.text();
      
      // Update model path in settings
      const config = model.getProviderConfig('local');
      if (config) {
        await model.updateProviderConfig('local', {
          settings: {
            ...config.settings,
            modelPath: path,
            modelHash: expectedHash.trim()
          }
        });
      }

      return {
        name,
        version,
        size: download.size,
        path: download.uri,
        isDownloaded: true,
        hash: expectedHash.trim()
      };
    } catch (err) {
      const error = err instanceof Error ? err : new Error('Failed to download model');
      onError?.(error);
      throw error;
    } finally {
      setDownloading(false);
      setProgress({
        totalBytes: 0,
        receivedBytes: 0,
        percent: 0
      });
    }
  }, [getModelDir, model, onError, onProgress]);

  // Delete a model
  const deleteModel = useCallback(async (path: string): Promise<void> => {
    try {
      await FileSystem.deleteAsync(path);

      // Update model path in settings if it matches
      const config = model.getProviderConfig('local');
      if (config?.settings.modelPath === path) {
        await model.updateProviderConfig('local', {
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
    const config = model.getProviderConfig('local');
    if (!config?.settings.modelPath) return undefined;

    const path = config.settings.modelPath;
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists) return undefined;

    const filename = path.split('/').pop() ?? '';
    const [name, version] = filename.split('-v');

    return {
      name,
      version: version?.replace('.gguf', '') ?? '1.0',
      size: info.size ?? 0,
      path,
      isDownloaded: true
    };
  }, [model]);

  return {
    downloading,
    progress,
    getAvailableModels,
    downloadModel,
    deleteModel,
    getCurrentModel
  };
} 
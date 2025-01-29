import React, { useState, useCallback } from 'react';
import { View, StyleSheet } from 'react-native';
import { Text, List, IconButton, useTheme } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useInstance } from '../../providers/app/useInstance';

// Types
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { LLMDefinition, LLMManager } from '../../types/ai';

interface Model extends BaseModel {
  getModelManager: () => LLMManager;
}

// Utility functions
function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unitIndex = 0;
  
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

function formatNumber(num: number): string {
  if (num >= 1e9) return `${(num / 1e9).toFixed(1)}B`;
  if (num >= 1e6) return `${(num / 1e6).toFixed(1)}M`;
  if (num >= 1e3) return `${(num / 1e3).toFixed(1)}K`;
  return num.toString();
}

export function ModelSettings() {
  const { t } = useTranslation('settings');
  const theme = useTheme();
  const { instance } = useInstance() as { instance: Model | undefined };
  const [error, setError] = useState<string | null>(null);

  const modelManager = instance?.getModelManager();
  if (!modelManager) {
    return (
      <List.Item
        title={t('settings.ai.models.noModelManager')}
        description={t('settings.ai.models.error.noModelManagerDescription')}
        titleStyle={{ color: theme.colors.onSurfaceVariant }}
      />
    );
  }

  let models: LLMDefinition[] = [];
  try {
    const modelList = modelManager.listModels();
    if (Array.isArray(modelList)) {
      models = modelList;
    }
  } catch (err) {
    console.error('[ModelSettings] Failed to list models:', err);
    setError(t('settings.ai.models.error.listFailed'));
  }

  return (
    <>
      {error && (
        <List.Item
          title={error}
          titleStyle={{ color: theme.colors.error }}
        />
      )}

      {models.length === 0 ? (
        <List.Item
          title={t('settings.ai.models.noModels')}
          description={t('settings.ai.models.error.noModelsDescription')}
          titleStyle={{ color: theme.colors.onSurfaceVariant }}
        />
      ) : (
        models.map((model: LLMDefinition) => (
          <List.Item
            key={model.id}
            title={model.name}
            description={`${formatSize(model.size)} • ${formatNumber(model.parameters)} parameters`}
            right={props => (
              <View style={styles.actions}>
                <IconButton
                  icon="delete"
                  iconColor={theme.colors.error}
                  onPress={() => {
                    try {
                      modelManager.deleteModel(model.id);
                    } catch (err) {
                      console.error('[ModelSettings] Failed to delete model:', err);
                      setError(t('settings.ai.models.error.deleteFailed'));
                    }
                  }}
                />
                <IconButton
                  icon="download"
                  iconColor={theme.colors.primary}
                  onPress={() => {
                    try {
                      const modelFile = modelManager.loadModel(model.id);
                      if (modelFile) {
                        // Download logic here
                      }
                    } catch (err) {
                      console.error('[ModelSettings] Failed to load model:', err);
                      setError(t('settings.ai.models.error.loadFailed'));
                    }
                  }}
                />
              </View>
            )}
          />
        ))
      )}

      <List.Item
        title={t('settings.ai.models.import.fromFile')}
        description={t('settings.ai.models.import.error.noFile')}
        right={props => (
          <IconButton
            icon="file-upload"
            iconColor={theme.colors.primary}
            onPress={() => {
              // Handle model import from file
            }}
          />
        )}
      />
      <List.Item
        title={t('settings.ai.models.import.fromUrl')}
        description={t('settings.ai.models.import.error.failed')}
        right={props => (
          <IconButton
            icon="link"
            iconColor={theme.colors.primary}
            onPress={() => {
              // Handle model import from URL
            }}
          />
        )}
      />
    </>
  );
}

const styles = StyleSheet.create({
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
}); 

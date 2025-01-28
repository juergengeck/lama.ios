import React from 'react';
import { View, StyleSheet } from 'react-native';
import { Surface, Text, useTheme } from 'react-native-paper';
import { Button } from '@/components/Button';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';

interface ModelInfo {
  hash: SHA256Hash<BLOB>;
  path: string;
  size: number;
  name?: string;
  architecture?: string;
  parameters?: number;
  contextLength?: number;
  quantization?: string;
  metadata?: {
    name?: string;
    architecture?: string;
    parameters?: number;
    contextLength?: number;
    quantization?: string;
  };
}

interface StoredModel extends ModelInfo {
  downloadDate: Date;
}

interface ModelCardProps {
  model: ModelInfo | StoredModel;
  onDelete?: (hash: SHA256Hash<BLOB>) => void;
  onDownload?: (model: ModelInfo) => void;
  downloading?: boolean;
}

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
  if (num >= 1e9) {
    return `${(num / 1e9).toFixed(1)}B`;
  }
  if (num >= 1e6) {
    return `${(num / 1e6).toFixed(1)}M`;
  }
  if (num >= 1e3) {
    return `${(num / 1e3).toFixed(1)}K`;
  }
  return num.toString();
}

export function ModelCard({ model, onDelete, onDownload, downloading }: ModelCardProps) {
  const theme = useTheme();
  
  return (
    <Surface style={[styles.modelCard, { backgroundColor: theme.colors.surfaceVariant }]} elevation={1}>
      <View style={styles.modelInfo}>
        {'downloadDate' in model ? (
          <>
            <Text style={[styles.modelHash, { color: theme.colors.onSurfaceVariant }]}>{model.hash.slice(0, 8)}...</Text>
            {model.metadata?.name && (
              <Text style={[styles.modelName, { color: theme.colors.onSurface }]}>{model.metadata.name}</Text>
            )}
            <Text style={[styles.modelSize, { color: theme.colors.onSurfaceVariant }]}>Size: {formatSize(model.size)}</Text>
            {model.metadata?.architecture && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                {model.metadata.architecture} ({model.metadata.quantization})
              </Text>
            )}
            {model.metadata?.parameters && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                Parameters: {formatNumber(model.metadata.parameters)}
              </Text>
            )}
            {model.metadata?.contextLength && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                Context: {formatNumber(model.metadata.contextLength)} tokens
              </Text>
            )}
            <Text style={[styles.modelDate, { color: theme.colors.onSurfaceVariant }]}>
              Downloaded: {model.downloadDate.toLocaleDateString()}
            </Text>
          </>
        ) : (
          <>
            <Text style={[styles.modelName, { color: theme.colors.onSurface }]}>{model.name}</Text>
            <Text style={[styles.modelSize, { color: theme.colors.onSurfaceVariant }]}>Size: {formatSize(model.size)}</Text>
            {model.architecture && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                {model.architecture} ({model.quantization})
              </Text>
            )}
            {model.parameters && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                Parameters: {formatNumber(model.parameters)}
              </Text>
            )}
            {model.contextLength && (
              <Text style={[styles.modelMeta, { color: theme.colors.onSurfaceVariant }]}>
                Context: {formatNumber(model.contextLength)} tokens
              </Text>
            )}
          </>
        )}
      </View>
      <View style={styles.buttonContainer}>
        {onDelete && (
          <Button
            title="Delete"
            onPress={() => onDelete(model.hash as SHA256Hash<BLOB>)}
            mode="outlined"
            style={styles.button}
            textStyle={{ color: theme.colors.error }}
            icon="delete"
          />
        )}
        {onDownload && model && !('downloadDate' in model) && (
          <Button
            title="Download"
            onPress={() => onDownload(model)}
            loading={downloading}
            disabled={downloading}
            style={styles.button}
            icon="download"
          />
        )}
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  modelCard: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  modelInfo: {
    marginBottom: 16,
  },
  modelHash: {
    fontSize: 12,
    marginBottom: 4,
  },
  modelName: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  modelSize: {
    fontSize: 14,
    marginBottom: 4,
  },
  modelMeta: {
    fontSize: 14,
    marginBottom: 4,
  },
  modelDate: {
    fontSize: 12,
    marginTop: 8,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  button: {
    minWidth: 100,
  }
}); 
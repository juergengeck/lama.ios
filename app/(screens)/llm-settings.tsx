/**
 * LLM Settings Screen
 * Manages provider configurations for language models.
 * Uses the LLM manager as single source of truth.
 */

import React, { useState, useCallback, useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app';
import { useTheme } from 'react-native-paper';
import LLMProviderSettings from '@src/components/settings/LLMProviderSettings';
import LoadingView from '@src/components/LoadingView';
import ErrorView from '@src/components/ErrorView';
import type { LLMSettings, EnableProviderUpdate, UpdateProviderSettingsCommand } from '@src/recipes/llm-types';
import type { LLMManager } from '@src/models/ai/LLMManager';
import { ProviderRegistry } from '@src/models/ai/providers/config';

export default function LLMSettingsScreen() {
  const { t } = useTranslation('llm');
  const { instance } = useInstance();
  const theme = useTheme();
  
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [settings, setSettings] = useState<LLMSettings[]>([]);
  const [llmManager, setLLMManager] = useState<LLMManager | null>(null);

  // Load settings from LLM manager
  useEffect(() => {
    let mounted = true;

    const loadSettings = async () => {
      if (!instance) {
        if (mounted) {
          setError(new Error('App not initialized'));
          setIsLoading(false);
        }
        return;
      }

      try {
        const manager = await instance.getModelManager();
        if (!mounted) return;

        setLLMManager(manager);
        const ai = await instance.settingsManager.getValue('ai');
        console.log('[LLMSettings] Initial AI settings:', ai);
        
        // Initialize settings if they don't exist
        let providers: LLMSettings[];
        if (!ai?.providers || Object.keys(ai.providers).length === 0) {
          console.log('[LLMSettings] No providers found, initializing defaults');
          providers = await manager.initializeDefaultProviders();
        } else {
          console.log('[LLMSettings] Using existing providers:', Object.keys(ai.providers));
          providers = ProviderRegistry.getInstance().sortProviders(Object.values(ai.providers));
        }
        
        console.log('[LLMSettings] Final providers:', providers.map(p => p.type));
        setSettings(providers);
        setError(null);
        setIsLoading(false);
      } catch (err) {
        console.error('[LLMSettings] Failed to load settings:', err);
        if (mounted) {
          setError(err instanceof Error ? err : new Error('Failed to load settings'));
          setIsLoading(false);
        }
      }
    };

    loadSettings();
    return () => { mounted = false; };
  }, [instance]);

  // Handle provider updates
  const handleProviderUpdate = useCallback(async (
    providerId: LLMSettings['type'],
    update: EnableProviderUpdate | UpdateProviderSettingsCommand
  ) => {
    if (!llmManager || !instance?.settingsManager) return;
    
    try {
      if ('enabled' in update) {
        await llmManager.enableProvider(providerId, update.enabled);
      } else if ('settings' in update) {
        await llmManager.updateProviderSettings(providerId, update.settings);
      }

      // Refresh settings after update
      const ai = await instance.settingsManager.getValue('ai');
      if (ai?.providers) {
        const sortedSettings = ProviderRegistry.getInstance().sortProviders(Object.values(ai.providers));
        setSettings(sortedSettings);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err : new Error('Failed to update provider'));
    }
  }, [llmManager, instance]);

  if (isLoading) {
    return <LoadingView message={t('status.initializing')} />;
  }

  if (error) {
    return <ErrorView error={error} onRetry={() => setError(null)} />;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ScrollView 
        style={styles.scrollView}
        contentContainerStyle={styles.content}
      >
        {ProviderRegistry.PROVIDER_ORDER.map((type) => {
          const config = settings.find(s => s.type === type);
          if (!config) return null;
          return (
            <LLMProviderSettings
              key={type}
              providerId={type}
              settings={config}
              onUpdate={(update) => handleProviderUpdate(type, update)}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 16,
  },
});
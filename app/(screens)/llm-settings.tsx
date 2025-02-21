/**
 * LLM Settings Screen
 * Manages provider configurations for language models.
 * Uses the LLM manager as single source of truth.
 */

import React, { useState, useCallback, useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app';
import { useTheme, Text } from 'react-native-paper';
import { LLMProviderSettings } from '@src/components/settings/LLMProviderSettings';
import LoadingView from '@src/components/LoadingView';
import ErrorView from '@src/components/ErrorView';
import ScreenLayout from '@src/components/layout/ScreenLayout';
import type { LLMSettings, EnableProviderUpdate, UpdateProviderSettingsCommand } from '@src/recipes/llm';
import type { LLMManager } from '@src/models/llm/LLMManager';
import { ProviderRegistry } from '@src/models/llm/providers/config';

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
        const llm = await instance.settingsManager.getValue('llm');
        console.log('[LLMSettings] Initial LLM settings:', llm);
        
        // Initialize settings if they don't exist
        const registry = ProviderRegistry.getInstance();
        let providers: LLMSettings[];
        
        if (!llm?.providers || Object.keys(llm.providers).length === 0) {
          console.log('[LLMSettings] No providers found, initializing defaults');
          providers = registry.getOrderedDefaultSettings();
          
          // Store the default settings
          const defaultLLMSettings = {
            $type$: 'Settings.llm' as const,
            providers: providers.reduce((acc, settings) => ({
              ...acc,
              [settings.type]: {
                ...settings,
                capabilities: settings.capabilities || ['chat', 'inference'],
                lastUpdated: Date.now()
              }
            }), {}),
            summaryConfig: {
              enabled: false,
              maxLength: 500,
              version: 1
            },
            version: 1
          };
          
          await instance.settingsManager.setValue('llm', defaultLLMSettings);
        } else {
          console.log('[LLMSettings] Using existing providers:', Object.keys(llm.providers));
          // Ensure all providers exist
          const existingProviders = new Set(Object.keys(llm.providers));
          const allProviders = { ...llm.providers };
          
          // Add any missing providers with default settings
          for (const type of registry.getProviderOrder()) {
            if (!existingProviders.has(type)) {
              console.log('[LLMSettings] Adding missing provider:', type);
              const defaultConfig = registry.getDefaultConfig(type);
              allProviders[type] = {
                ...defaultConfig,
                capabilities: defaultConfig.capabilities || ['chat', 'inference'],
                lastUpdated: Date.now()
              };
            }
          }
          
          providers = registry.sortProviders(Object.values(allProviders));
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
      console.log(`[LLMSettings] Updating provider ${providerId}:`, update);
      
      if ('enabled' in update) {
        await llmManager.updateProviderSettings(providerId, { enabled: update.enabled });
        // Only refresh all settings when enabling/disabling
        const llm = await instance.settingsManager.getValue('llm');
        console.log(`[LLMSettings] After enable/disable update for ${providerId}:`, llm?.providers?.[providerId]);
        if (llm?.providers) {
          const sortedSettings = ProviderRegistry.getInstance().sortProviders(Object.values(llm.providers));
          setSettings(sortedSettings);
        }
      } else if ('settings' in update) {
        await llmManager.updateProviderSettings(providerId, update.settings);
        console.log(`[LLMSettings] After settings update for ${providerId}:`, update.settings);
        // For settings updates, only update the specific provider
        setSettings(prev => prev.map(s => 
          s.type === providerId ? { ...s, ...update.settings } : s
        ));
      }
      setError(null);
    } catch (err) {
      console.error(`[LLMSettings] Error updating provider ${providerId}:`, err);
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
    <ScreenLayout>
      <View style={styles.providerList}>
        {ProviderRegistry.PROVIDER_ORDER.map((type) => {
          console.log('[LLMSettings] Rendering provider:', type);
          const config = settings.find(s => s.type === type);
          console.log('[LLMSettings] Provider config:', type, config ? 'found' : 'missing');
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
      </View>
    </ScreenLayout>
  );
}

const styles = StyleSheet.create({
  providerList: {
    gap: 16,
  },
});
import { useInstance } from '@src/providers/app/useInstance';
import { useEffect, useState } from 'react';
import type { AIProviderConfig, AISummaryConfig } from '@src/types/ai';
import type { Model } from '@refinio/one.models/lib/models/Model.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { AIAssistantModel } from '@src/models/AIAssistantModel';

interface ExtendedModel extends Model {
  topicModel: TopicModel;
  leuteModel: LeuteModel;
  channelManager: ChannelManager;
}

const DEFAULT_PROVIDER_CONFIGS: Record<string, AIProviderConfig> = {
  local: {
    id: 'local',
    name: 'Local LLM',
    enabled: false,
    settings: {
      modelPath: '',
      threads: 4,
      batchSize: 512,
      temperature: 0.7
    },
    lastUpdated: Date.now()
  },
  cloud: {
    id: 'cloud',
    name: 'Cloud LLM',
    enabled: false,
    settings: {
      endpoint: '',
      maxTokens: 2048,
      temperature: 0.7,
      apiKey: ''
    },
    lastUpdated: Date.now()
  }
};

const DEFAULT_SUMMARY_CONFIG: AISummaryConfig = {
  enabled: false,
  maxTokens: 100,
  temperature: 0.7,
  topP: 1,
  frequencyPenalty: 0,
  presencePenalty: 0
};

/**
 * Hook to manage AI settings
 */
export function useAISettings() {
  const { instance } = useInstance() as { instance: ExtendedModel | undefined };
  const [aiModel, setAiModel] = useState<AIAssistantModel>();
  const [topicId, setTopicId] = useState<string>();
  const [providerConfigs, setProviderConfigs] = useState<Record<string, AIProviderConfig>>(DEFAULT_PROVIDER_CONFIGS);
  const [summaryConfig, setSummaryConfig] = useState<AISummaryConfig>(DEFAULT_SUMMARY_CONFIG);

  useEffect(() => {
    if (!instance?.topicModel || !instance?.leuteModel || !instance?.channelManager) return;

    const initAI = async () => {
      const model = new AIAssistantModel(
        instance.topicModel, 
        instance.leuteModel,
        instance.channelManager
      );
      const id = await model.createNewTopic('AI Assistant');
      await model.enterTopicRoom(id);
      setTopicId(id);
      setAiModel(model);

      // Initialize with default configs if none exist
      const localConfig = model.getProviderConfig('local');
      const cloudConfig = model.getProviderConfig('cloud');
      
      if (!localConfig) {
        await model.updateProviderConfig('local', DEFAULT_PROVIDER_CONFIGS.local);
      }
      if (!cloudConfig) {
        await model.updateProviderConfig('cloud', DEFAULT_PROVIDER_CONFIGS.cloud);
      }

      // Update state with current configs
      setProviderConfigs({
        local: model.getProviderConfig('local') || DEFAULT_PROVIDER_CONFIGS.local,
        cloud: model.getProviderConfig('cloud') || DEFAULT_PROVIDER_CONFIGS.cloud
      });
    };

    initAI();
  }, [instance]);

  const updateProvider = async (providerId: string, config: Partial<AIProviderConfig>) => {
    if (!aiModel) return;
    await aiModel.updateProviderConfig(providerId, config);
    
    // Update local state
    setProviderConfigs(prev => ({
      ...prev,
      [providerId]: {
        ...prev[providerId],
        ...config,
        settings: {
          ...prev[providerId].settings,
          ...config.settings
        },
        lastUpdated: Date.now()
      }
    }));
  };

  const updateSummary = async (config: Partial<AISummaryConfig>) => {
    if (!aiModel) return;
    
    // For now, we'll just update the local state since summary config
    // is not directly supported by AIAssistantModel
    setSummaryConfig(prev => ({
      ...prev,
      ...config
    }));

    // If summary is being enabled/disabled, update the local provider
    if (typeof config.enabled !== 'undefined') {
      await aiModel.setProviderEnabled('local', config.enabled);
    }
  };

  return {
    providerConfigs,
    summaryConfig,
    updateProvider,
    updateSummary
  };
} 
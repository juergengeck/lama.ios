import { useModel } from './OneProvider';
import type { Model } from '@refinio/one.models/lib/models/Model.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { LLMManager } from '@src/models/ai/LLMManager';
import type AIAssistantModel from '@src/models/AIAssistantModel';
import { getAuthenticator } from '@src/initialization';

/**
 * Hook to access instance state and model properties safely
 * Provides typed access to the most commonly used models
 */
export function useInstance() {
  // Use the new useModel hook to get the model
  const { model } = useModel();
  
  // Get authenticator directly instead of from OneProvider
  const authenticator = getAuthenticator();
  const authState = authenticator?.authState?.currentState || 'logged_out';
  const isAuthenticated = authState === 'logged_in';
  
  console.log(`[useInstance] model defined: ${!!model}, authState: ${authState}, modelState: ${model?.state?.currentState}`);
  
  // Explicitly type returned models for better type checking
  return {
    instance: model,
    authState,
    isAuthenticated,
    // Safely expose common models with proper types
    models: model ? {
      topicModel: model.topicModel as TopicModel,
      channelManager: model.channelManager as ChannelManager,
      leuteModel: model.leuteModel as LeuteModel,
      llmManager: model.llmManager as LLMManager,
      aiAssistantModel: model.aiAssistantModel as AIAssistantModel | undefined
    } : null
  };
} 
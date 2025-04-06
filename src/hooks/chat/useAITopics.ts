import { useState, useEffect, useRef } from 'react';
import { useModel } from '../model';

/**
 * Hook to get AI topics that are available or being initialized
 * This hook handles initialization sequence issues and ensures topics are only shown when they're ready
 * @returns Array of AI topic information objects
 */
export function useAITopics(): Array<{id: string, name: string, isLoading: boolean}> {
  const [aiTopics, setAiTopics] = useState<Array<{id: string, name: string, isLoading: boolean}>>([]);
  const oneContext = useModel();
  const model = oneContext?.model;
  
  // Main effect to fetch AI topics once model is ready
  useEffect(() => {
    // If model is not ready, return empty array
    if (!model || model.state?.currentState !== 'Initialised') {
      console.log('[useAITopics] Model not initialized yet');
      return;
    }
    
    // Safely access aiAssistantModel
    const aiAssistantModel = model.aiAssistantModel;
    if (!aiAssistantModel) {
      console.log('[useAITopics] AIAssistantModel not available yet');
      return;
    }

    console.log('[useAITopics] AIAssistantModel state:', {
      isReady: aiAssistantModel.isReady ? aiAssistantModel.isReady() : 'N/A',
      hasGetAllAITopicIds: !!aiAssistantModel.getAllAITopicIds,
      hasIsTopicLoading: !!aiAssistantModel.isTopicLoading
    });
    
    // Define update function
    const updateTopics = () => {
      try {
        // Get topic IDs directly from AIAssistantModel
        console.log('[useAITopics] About to call getAllAITopicIds()');
        const topicIds = aiAssistantModel.getAllAITopicIds ? aiAssistantModel.getAllAITopicIds() : [];
        console.log(`[useAITopics] Retrieved ${topicIds.length} topic IDs from AIAssistantModel:`, topicIds);
        
        // Convert topic IDs to topic info objects
        const topics = topicIds.map(id => {
          // Extract model name from topic ID for display
          const modelName = id.replace('chat-with-', '')
            .split('-')
            .map(word => word.charAt(0).toUpperCase() + word.slice(1))
            .join(' ');
          
          const isLoading = typeof aiAssistantModel.isTopicLoading === 'function' ? 
            aiAssistantModel.isTopicLoading(id) : false;
          
          return {
            id,
            name: `Chat with ${modelName}`,
            isLoading
          };
        });
        
        console.log(`[useAITopics] Final AI topics list: ${topics.length} topics`);
        setAiTopics(topics);
      } catch (error) {
        console.error('[useAITopics] Error getting AI topics info:', error);
        setAiTopics([]);
      }
    };
    
    // Get initial topics
    updateTopics();
    
    // Set up listeners for updates
    let topicLoadingUnsubscribe: { remove: () => void } | undefined;
    let modelUpdateUnsubscribe: { remove: () => void } | undefined;
    
    try {
      // Listen for topic loading state changes
      if (aiAssistantModel.onTopicLoadingStateChanged?.listen) {
        topicLoadingUnsubscribe = aiAssistantModel.onTopicLoadingStateChanged.listen(() => {
          console.log('[useAITopics] Topic loading state changed, refreshing topics');
          updateTopics();
        });
      }
      
      // Also listen for model updates
      try {
        // Use type assertion to access private methods
        const aiAssistantModelAny = aiAssistantModel as any;
        if (typeof aiAssistantModelAny.getLLMManager === 'function') {
          const llmManager = aiAssistantModelAny.getLLMManager();
          if (llmManager && llmManager.onModelsUpdated?.listen) {
            modelUpdateUnsubscribe = llmManager.onModelsUpdated.listen(() => {
              console.log('[useAITopics] Models updated, refreshing topics');
              updateTopics();
            });
          }
        }
      } catch (e) {
        console.warn('[useAITopics] Error setting up model update listener:', e);
      }
    } catch (e) {
      console.warn('[useAITopics] Error setting up listeners:', e);
    }
    
    return () => {
      try {
        if (topicLoadingUnsubscribe && typeof topicLoadingUnsubscribe.remove === 'function') {
          topicLoadingUnsubscribe.remove();
        }
        if (modelUpdateUnsubscribe && typeof modelUpdateUnsubscribe.remove === 'function') {
          modelUpdateUnsubscribe.remove();
        }
      } catch (e) {
        console.warn('[useAITopics] Error cleaning up listeners:', e);
      }
    };
  }, [model]); 
  
  return aiTopics;
} 
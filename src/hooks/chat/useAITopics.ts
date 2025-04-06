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
      return;
    }
    
    // Safely access aiAssistantModel
    const aiAssistantModel = model.aiAssistantModel;
    if (!aiAssistantModel) {
      console.log('[useAITopics] AIAssistantModel not available yet');
      return;
    }
    
    // Define update function
    const updateTopics = () => {
      try {
        let topicsFound = false;
        let topics: Array<{id: string, name: string, isLoading: boolean}> = [];
        
        // First try to get direct info from the AIAssistantModel
        if (typeof aiAssistantModel.getAITopicsInfo === 'function') {
          const topicInfo = aiAssistantModel.getAITopicsInfo() || [];
          console.log(`[useAITopics] Retrieved ${topicInfo.length} topics from AIAssistantModel.getAITopicsInfo()`);
          
          if (topicInfo.length > 0) {
            topics = topicInfo;
            topicsFound = true;
          }
        }
        
        // If no topics found directly, try alternative methods
        if (!topicsFound && typeof aiAssistantModel.getAllAITopicIds === 'function') {
          const topicIds = aiAssistantModel.getAllAITopicIds() || [];
          console.log(`[useAITopics] Retrieved ${topicIds.length} topic IDs from AIAssistantModel.getAllAITopicIds()`);
          
          if (topicIds.length > 0) {
            // Convert IDs to topic info objects
            const derivedTopics = topicIds.map(id => {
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
            
            topics = derivedTopics;
            topicsFound = true;
          }
        }
        
        // If still no topics, check if we need to directly query the LLMManager
        if (!topicsFound && topics.length === 0) {
          try {
            // Use type assertion to access private methods
            const aiAssistantModelAny = aiAssistantModel as any;
            if (typeof aiAssistantModelAny.getLLMManager === 'function') {
              const llmManager = aiAssistantModelAny.getLLMManager();
              if (llmManager && typeof llmManager.cachedListModels === 'function') {
                const models = llmManager.cachedListModels() || [];
                console.log(`[useAITopics] Retrieved ${models.length} models from LLMManager`);
                
                if (models.length > 0) {
                  // Create topics from models
                  const topicsFromModels = models.map((llm: any) => {
                    if (!llm || !llm.name) return null;
                    
                    const topicId = `chat-with-${llm.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}`;
                    const isLoading = typeof aiAssistantModel.isTopicLoading === 'function' ? 
                      aiAssistantModel.isTopicLoading(topicId) : false;
                      
                    return {
                      id: topicId,
                      name: `Chat with ${llm.name}`,
                      isLoading
                    };
                  }).filter(Boolean);
                  
                  if (topicsFromModels.length > 0) {
                    topics = topicsFromModels as any[];
                    topicsFound = true;
                  }
                }
              }
            }
          } catch (err) {
            console.warn('[useAITopics] Error getting models from LLMManager:', err);
          }
        }
        
        console.log(`[useAITopics] Final AI topics list: ${topics.length} topics`);
        setAiTopics(topics);
      } catch (error) {
        console.warn('[useAITopics] Error getting AI topics info:', error);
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
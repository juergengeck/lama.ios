/**
 * Hooks for chat topic management
 */

import { useCallback, useEffect, useState } from 'react';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type TopicRoom from '@refinio/one.models/lib/models/Chat/TopicRoom.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { Order } from '@refinio/one.models/lib/models/ChannelManager.js';
import { useModelState } from '../useModelState';
import { useModel } from '../model';
import type { TopicListItem } from '@/types/chat';

export interface Topic {
  id: string;
  name: string;
}

/**
 * Hook to get the topic ID for a chat between two users
 */
export function useTopicId(
  topicModel: TopicModel,
  myPersonId?: SHA256IdHash<Person>,
  otherPersonId?: SHA256IdHash<Person>
): string | undefined {
  const [topicId, setTopicId] = useState<string>();

  useEffect(() => {
    if (!myPersonId || !otherPersonId) return;

    async function createTopic() {
      try {
        // Get the ChannelManager from the TopicModel
        const channelManager = (topicModel as any).channelManager;
        if (!channelManager) {
          console.error('ChannelManager not available from TopicModel');
          return;
        }

        // Try to create the topic safely, which will return existing topic if it exists
        // This is the reliable way to get a topic - createOneToOneTopic is idempotent
        // and will return existing topic if found
        const topic = await topicModel.createOneToOneTopic(
          myPersonId as SHA256IdHash<Person>, 
          otherPersonId as SHA256IdHash<Person>
        );
        setTopicId(topic.id);
      } catch (error) {
        console.error('Error creating one-to-one topic:', error);
      }
    }

    createTopic();
  }, [topicModel, myPersonId, otherPersonId]);

  return topicId;
}

/**
 * Hook to get a topic room by channel ID using content-addressed storage pattern
 */
export function useTopicRoomByChannelId(
  topicModel: TopicModel,
  channelId?: string
): TopicRoom | undefined {
  const [topicRoom, setTopicRoom] = useState<TopicRoom>();

  useEffect(() => {
    if (!channelId) return;
    const id = channelId; // Create a stable reference to the non-undefined value

    let disconnect: (() => void) | undefined;
    let isSubscribed = true;

    async function enterRoom() {
      try {
        console.log(`[useTopicRoomByChannelId] Starting to enter room for topic ID: ${id}`);
        
        // Get the topic hash first
        console.log(`[useTopicRoomByChannelId] Getting topic hash for ID: ${id}`);
        const topicHash = await topicModel.topics.queryHashById(id);
        if (!topicHash) {
          console.error('[useTopicRoomByChannelId] Topic not found:', id);
          return;
        }
        console.log(`[useTopicRoomByChannelId] Found topic hash: ${topicHash}`);

        // Get the topic object
        console.log(`[useTopicRoomByChannelId] Getting topic object for ID: ${id}`);
        const topic = await topicModel.topics.queryById(id);
        if (!topic) {
          console.error('[useTopicRoomByChannelId] Topic data not found:', id);
          return;
        }
        console.log(`[useTopicRoomByChannelId] Found topic: ${JSON.stringify({
          id: topic.id,
          name: topic.name,
          channel: topic.channel
        })}`);

        // Enter the room with verified topic
        console.log(`[useTopicRoomByChannelId] Entering topic room for ID: ${id}`);
        const room = await topicModel.enterTopicRoom(id);
        console.log(`[useTopicRoomByChannelId] Successfully entered room for topic: ${id}`);
        
        if (isSubscribed) {
          setTopicRoom(room);
          console.log(`[useTopicRoomByChannelId] Set topic room state for ID: ${id}`);

          // Subscribe to new messages using a stable callback
          const onNewMessage = () => {
            console.log(`[useTopicRoomByChannelId] New message received in topic: ${id}`);
          };
          disconnect = room.onNewMessageReceived(onNewMessage);
          console.log(`[useTopicRoomByChannelId] Subscribed to new messages for topic: ${id}`);
        }
      } catch (error) {
        console.error(`[useTopicRoomByChannelId] Error entering topic room for ID ${id}:`, error);
        // Additional details for debugging
        if (error instanceof Error) {
          console.error(`[useTopicRoomByChannelId] Error type: ${error.name}`);
          console.error(`[useTopicRoomByChannelId] Error message: ${error.message}`);
          console.error(`[useTopicRoomByChannelId] Error stack: ${error.stack}`);
        }
      }
    }

    enterRoom();

    // Cleanup when unmounting or channelId changes
    return () => {
      isSubscribed = false;
      if (disconnect) {
        disconnect();
      }
    };
  }, [channelId, topicModel]);

  return topicRoom;
}

/**
 * Hook to fetch and filter topics
 * This version includes better error handling and initialization checks
 * @param topicModel TopicModel instance 
 * @param channelManager ChannelManager instance
 * @param limit Maximum number of topics to return
 * @param includeSystemTopics Whether to ensure system topics are included (default: true)
 * @returns Array of TopicListItem objects
 */
export function useTopics(
  topicModel?: TopicModel,
  channelManager?: ChannelManager,
  limit: number = 10,
  includeSystemTopics: boolean = true
): TopicListItem[] {
  const [topics, setTopics] = useState<TopicListItem[]>([]);
  const oneContext = useModel();
  const model = oneContext?.model;
  const isReady = useModelState().isReady;

  useEffect(() => {
    // Skip if dependencies aren't ready
    if (!topicModel || !channelManager) {
      console.log('[useTopics] Missing required dependencies:', {
        hasTopicModel: !!topicModel,
        hasChannelManager: !!channelManager,
        isReady
      });
      return;
    }

    // Check if model is in Initialised state 
    const isModelInitialized = model?.state?.currentState === 'Initialised';
    if (!isModelInitialized) {
      console.log('[useTopics] Model not initialized yet, skipping topic loading');
      return;
    }

    console.log('[useTopics] Loading topics with model and dependencies available');

    const loadTopics = async () => {
      try {
        const topicItems: TopicListItem[] = [];
        const systemTopics: any[] = [];
        
        // Get topics from the topic registry
        console.log('[useTopics] Getting topics from registry');
        try {
          // Use registry query instead of getAllTopicRooms to be compatible with all TopicModel implementations
          if (topicModel.topics) {
            console.log('[useTopics] Topics registry available');
            
            // First check for system topics specifically
            if (includeSystemTopics) {
              console.log('[useTopics] Checking for system topics');
              
              // Check for EveryoneTopic
              try {
                // Pass an empty object as the second argument to meet the expected parameter count
                const everyoneTopic = await (topicModel.topics.queryById as any)('EveryoneTopic', {});
                if (everyoneTopic) {
                  console.log('[useTopics] Found EveryoneTopic');
                  systemTopics.push(everyoneTopic);
                }
              } catch (err) {
                console.warn('[useTopics] Error querying EveryoneTopic:', err);
              }
              
              // Check for GlueTopic
              try {
                // Pass an empty object as the second argument to meet the expected parameter count
                const glueTopic = await (topicModel.topics.queryById as any)('GlueTopic', {});
                if (glueTopic) {
                  console.log('[useTopics] Found GlueTopic');
                  systemTopics.push(glueTopic);
                }
              } catch (err) {
                console.warn('[useTopics] Error querying GlueTopic:', err);
              }
            }
          }
        } catch (error) {
          console.error('[useTopics] Error accessing topics registry:', error);
        }
        
        // Add system topics to the list
        for (const systemTopic of systemTopics) {
          if (!systemTopic || !systemTopic.id) continue;
          
          // Get basic topic info
          const topicId = systemTopic.id;
          const topicName = systemTopic.name || 
                          (topicId === 'EveryoneTopic' ? 'Everyone' : 'Glue');
          
          // Get participants for system topic
          const participants: string[] = [];
          const channelId = systemTopic.channel;
          
          if (channelId && channelManager) {
            try {
              // First check if channelManager has the expected method
              if (typeof (channelManager as any).getChannelInfo === 'function') {
                // Use a type assertion for getChannelInfo
                const info = await (channelManager as any).getChannelInfo(channelId);
                if (info && info.members) {
                  for (const member of info.members) {
                    if (member) participants.push(member);
                  }
                }
              } else if (typeof channelManager.getChannelMembers === 'function') {
                // Alternative API that might be available
                const members = await channelManager.getChannelMembers(channelId);
                if (members && Array.isArray(members)) {
                  for (const member of members) {
                    if (member) participants.push(member);
                  }
                }
              } else {
                console.log('[useTopics] Channel manager does not have expected APIs for member access');
              }
            } catch (error) {
              console.warn(`[useTopics] Error getting channel info for system topic:`, error);
            }
          }
          
          // Add to results
          topicItems.push({
            id: topicId,
            name: topicName,
            lastMessage: '',
            lastMessageTimestamp: Date.now() + 10000, // Set to future time to ensure they appear at top
            participants,
            participantCount: participants.length || 1,
            isSystemTopic: true
          });
        }
        
        // Try to get chat topics from the AI model if available
        try {
          if (model?.aiAssistantModel?.getAITopicsInfo) {
            const aiTopics = model.aiAssistantModel.getAITopicsInfo();
            console.log('[useTopics] Found AI topics:', aiTopics?.length || 0);
            
            for (const aiTopic of (aiTopics || [])) {
              // Skip topics we already have from system topics
              if (topicItems.some(item => item.id === aiTopic.id)) continue;
              
              // Add AI topic
              topicItems.push({
                id: aiTopic.id,
                name: aiTopic.name,
                lastMessage: '',
                lastMessageTimestamp: Date.now() + 5000, // High priority but below system topics
                participants: [],
                participantCount: 1,
                isAITopic: true,
                isLoading: aiTopic.isLoading
              });
            }
          }
        } catch (error) {
          console.warn('[useTopics] Error getting AI topics:', error);
        }
        
        // Sort by timestamp (most recent first)
        topicItems.sort((a, b) => {
          if (!a.lastMessageTimestamp) return 1;
          if (!b.lastMessageTimestamp) return -1;
          return b.lastMessageTimestamp - a.lastMessageTimestamp;
        });
        
        console.log(`[useTopics] Final topics list: ${topicItems.length} topics`);
        
        setTopics(topicItems);
      } catch (error) {
        console.error('[useTopics] Error loading topics:', error);
        setTopics([]);
      }
    };
    
    loadTopics();
    
    // Set up event listeners with proper error handling
    const cleanupFunctions: (() => void)[] = [];
    
    try {
      // Set up topic listeners with safety checks
      if (model && topicModel) {
        // Safely check for topic added event
        if ((topicModel as any).onTopicAdded && typeof (topicModel as any).onTopicAdded.listen === 'function') {
          const unsubscribe = (topicModel as any).onTopicAdded.listen((topicId: string) => {
            console.log(`[useTopics] Topic added event for ${topicId}`);
            loadTopics();
          });
          
          if (typeof unsubscribe === 'function') {
            cleanupFunctions.push(unsubscribe);
          }
        }
        
        // Safely check for topic removed event
        if ((topicModel as any).onTopicRemoved && typeof (topicModel as any).onTopicRemoved.listen === 'function') {
          const unsubscribe = (topicModel as any).onTopicRemoved.listen((topicId: string) => {
            console.log(`[useTopics] Topic removed event for ${topicId}`);
            loadTopics();
          });
          
          if (typeof unsubscribe === 'function') {
            cleanupFunctions.push(unsubscribe);
          }
        }
      }
      
      // Safely check for channel updated event
      if (channelManager?.onUpdated && typeof channelManager.onUpdated.listen === 'function') {
        const unsubscribe = channelManager.onUpdated.listen(
          (
            channelInfoIdHash: any, 
            channelId: string,
            channelOwner: any | null, 
            timeOfEarliestChange: Date,
            changedElements?: any[]
          ) => {
            console.log(`[useTopics] Channel updated event for ${channelId}`);
            loadTopics();
          }
        );
        
        if (typeof unsubscribe === 'function') {
          cleanupFunctions.push(unsubscribe);
        }
      }
    } catch (error) {
      console.error('[useTopics] Error setting up event listeners:', error);
    }
    
    // Clean up all listeners on unmount
    return () => {
      try {
        for (const cleanup of cleanupFunctions) {
          if (typeof cleanup === 'function') {
            cleanup();
          }
        }
      } catch (error) {
        console.error('[useTopics] Error removing event listeners:', error);
      }
    };
  }, [topicModel, channelManager, model, includeSystemTopics, isReady]);
  
  return topics;
}

/**
 * Hook to track topic loading states for AI topics
 * @param topicId The topic ID to check loading state for
 * @returns true if the topic is loading, false if it's ready
 */
export function useTopicLoadingState(topicId?: string): boolean {
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const oneContext = useModel();
  const model = oneContext?.model;
  
  useEffect(() => {
    if (!topicId || !model || !model.aiAssistantModel) {
      return;
    }
    
    const aiModel = model.aiAssistantModel;
    
    // Immediately check current loading state
    const currentLoadingState = aiModel.isTopicLoading(topicId);
    setIsLoading(currentLoadingState);
    
    // Subscribe to loading state changes
    const unsubscribe = aiModel.onTopicLoadingStateChanged.listen((changedTopicId: string, isTopicLoading: boolean) => {
      if (changedTopicId === topicId) {
        setIsLoading(isTopicLoading);
      }
    });

    return () => {
      if (unsubscribe && typeof unsubscribe.remove === 'function') {
        unsubscribe.remove();
      }
    };
  }, [topicId, model]);
  
  return isLoading;
} 
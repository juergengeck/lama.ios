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
    if (!topicModel || !channelManager || !model) {
      console.log('[useTopics] Missing dependencies:', {
        hasTopicModel: !!topicModel,
        hasChannelManager: !!channelManager,
        isReady,
        hasModel: !!model
      });
      return;
    }

    // Continue even if isReady is false but we have all required components
    console.log('[useTopics] Loading topics with model and dependencies available (isReady:', isReady, ')');

    const loadTopics = async () => {
      try {
        // Get all topic rooms
        console.log('[useTopics] Calling topicModel.getAllTopicRooms()');
        
        // Handle the case where getAllTopicRooms doesn't exist - use alternative methods
        let rooms = {};
        if (typeof topicModel.getAllTopicRooms === 'function') {
          rooms = await topicModel.getAllTopicRooms() || {};
        } else {
          console.log('[useTopics] getAllTopicRooms not found, using alternative method');
          // Alternative implementation: Query topics directly from the store
          try {
            // Get all topics from the topics collection
            if (topicModel.topics && typeof topicModel.topics.getAll === 'function') {
              const allTopics = await topicModel.topics.getAll();
              console.log('[useTopics] Got topics from store, count:', Object.keys(allTopics || {}).length);
              
              // Convert topics to room-like objects
              rooms = Object.values(allTopics || {}).reduce((acc, topic) => {
                if (topic && topic.id) {
                  acc[topic.id] = {
                    id: topic.id,
                    name: topic.name || topic.id,
                    mainChannelId: topic.channel
                  };
                }
                return acc;
              }, {});
            } else {
              console.warn('[useTopics] Cannot access topics collection, using empty rooms list');
            }
          } catch (error) {
            console.error('[useTopics] Error getting topics from store:', error);
          }
        }
        
        console.log('[useTopics] Topic rooms result:', rooms ? `Found ${Object.keys(rooms).length} rooms` : 'No rooms found');
        if (!rooms || Object.keys(rooms).length === 0) {
          console.log('[useTopics] No rooms found, will only check for system topics');
        }

        // Check for system topics specifically (EveryoneTopic and GlueTopic)
        console.log('[useTopics] Checking for system topics in model');
        console.log('[useTopics] model.everyoneTopic available:', !!model.everyoneTopic);
        console.log('[useTopics] model.glueTopic available:', !!model.glueTopic);
        console.log('[useTopics] includeSystemTopics:', includeSystemTopics);
        
        const topicItems: TopicListItem[] = [];
        const systemTopics: any[] = [];
        
        // Only process system topics if includeSystemTopics is true
        if (includeSystemTopics) {
          // Try loading system topics directly first
          console.log('[useTopics] Checking for EveryoneTopic directly in topic store');
          const everyoneTopic = await topicModel.topics.queryById('EveryoneTopic');
          console.log('[useTopics] Result of direct EveryoneTopic query:', !!everyoneTopic);
          
          console.log('[useTopics] Checking for GlueTopic directly in topic store');
          const glueTopic = await topicModel.topics.queryById('GlueTopic');
          console.log('[useTopics] Result of direct GlueTopic query:', !!glueTopic);
          
          // Now check if they exist in the model properties
          if (model.everyoneTopic) {
            console.log('[useTopics] Model has everyoneTopic property');
            const everyoneTopicFromModel = await topicModel.topics.queryById('EveryoneTopic');
            if (everyoneTopicFromModel) {
              console.log('[useTopics] Found EveryoneTopic in topic store, adding to system topics');
              systemTopics.push(everyoneTopicFromModel);
            } else {
              console.warn('[useTopics] EveryoneTopic exists in model but not found in topic store');
              // Try to use the model's version directly
              if (typeof model.everyoneTopic === 'object' && model.everyoneTopic !== null && 'id' in model.everyoneTopic) {
                console.log('[useTopics] Using everyoneTopic directly from model');
                systemTopics.push(model.everyoneTopic);
              }
            }
          } else {
            console.log('[useTopics] Model does not have everyoneTopic property');
            // Add it anyway if we found it directly
            if (everyoneTopic) {
              console.log('[useTopics] Using EveryoneTopic found directly in topic store');
              systemTopics.push(everyoneTopic);
            }
          }
          
          if (model.glueTopic) {
            console.log('[useTopics] Model has glueTopic property');
            const glueTopicFromModel = await topicModel.topics.queryById('GlueTopic');
            if (glueTopicFromModel) {
              console.log('[useTopics] Found GlueTopic in topic store, adding to system topics');
              systemTopics.push(glueTopicFromModel);
            } else {
              console.warn('[useTopics] GlueTopic exists in model but not found in topic store');
              // Try to use the model's version directly
              if (typeof model.glueTopic === 'object' && model.glueTopic !== null && 'id' in model.glueTopic) {
                console.log('[useTopics] Using glueTopic directly from model');
                systemTopics.push(model.glueTopic);
              }
            }
          } else {
            console.log('[useTopics] Model does not have glueTopic property');
            // Add it anyway if we found it directly
            if (glueTopic) {
              console.log('[useTopics] Using GlueTopic found directly in topic store');
              systemTopics.push(glueTopic);
            }
          }

          // Create hard-coded system topics as a fallback if none were found
          if (systemTopics.length === 0 && (everyoneTopic || glueTopic)) {
            console.log('[useTopics] Creating fallback system topics because none were found in model');
            
            if (everyoneTopic) {
              systemTopics.push(everyoneTopic);
            } else {
              console.log('[useTopics] Creating fallback EveryoneTopic');
              systemTopics.push({ 
                id: 'EveryoneTopic', 
                name: 'Everyone',
                channel: 'EveryoneChannel' 
              });
            }
            
            if (glueTopic) {
              systemTopics.push(glueTopic);
            } else {
              console.log('[useTopics] Creating fallback GlueTopic');
              systemTopics.push({ 
                id: 'GlueTopic', 
                name: 'Glue',
                channel: 'GlueChannel' 
              });
            }
          }

          console.log('[useTopics] Found system topics:', systemTopics.length);
        } else {
          console.log('[useTopics] Skipping system topics as includeSystemTopics is false');
        }
        
        // Convert the dictionary of rooms into an array and sort by last message time
        // No need to redeclare topicItems, just reuse the existing array
        
        // Add normal topic rooms
        for (const room of Object.values(rooms)) {
          if (!room) continue;
          const id = room.id as string;
          const name = room.name as string;
          
          // Skip if no valid ID or name
          if (!id || !name) continue;
          
          // Get last message and participant count
          let lastMessage = '';
          let lastMessageTimestamp = 0;
          const participants: string[] = [];
          
          try {
            const channelId = (room.mainChannelId as string) || '';
            if (channelId) {
              const entries = await channelManager.getEntries(channelId, {
                limit: 1,
                reverse: true,
              });
              
              if (entries && entries.length > 0) {
                const entry = entries[0];
                if (entry && entry.data && entry.data.text) {
                  lastMessage = entry.data.text;
                  lastMessageTimestamp = entry.creationTime?.getTime() || Date.now();
                }
              }
              
              // Get participants
              const info = await channelManager.getChannelInfo(channelId);
              if (info && info.members) {
                for (const member of info.members) {
                  if (member) {
                    participants.push(member);
                  }
                }
              }
            }
          } catch (error) {
            console.error(`Error getting info for topic ${id}:`, error);
          }
          
          topicItems.push({
            id,
            name,
            lastMessage,
            lastMessageTimestamp,
            participants,
            participantCount: participants.length,
          });
        }
        
        // Add system topics from model (if they weren't already included)
        console.log('[useTopics] Adding system topics to the list, count:', topicItems.length);
        for (const systemTopic of systemTopics) {
          if (!systemTopic.id) {
            console.log('[useTopics] Skipping system topic without ID');
            continue;
          }
          
          console.log(`[useTopics] Processing system topic: ${systemTopic.id}`);
          
          // Skip if already included in room list
          if (topicItems.some(item => item.id === systemTopic.id)) {
            console.log(`[useTopics] System topic ${systemTopic.id} already in room list, skipping`);
            continue;
          }
          
          // Get channel ID for system topic
          let channelId = '';
          if (systemTopic.id === 'EveryoneTopic' && 'channel' in systemTopic) {
            channelId = systemTopic.channel;
          } else if (systemTopic.id === 'GlueTopic' && 'channel' in systemTopic) {
            channelId = systemTopic.channel;
          }
          
          console.log(`[useTopics] System topic ${systemTopic.id} channel:`, channelId);
          
          // Get participants for system topic
          const participants: string[] = [];
          if (channelId) {
            try {
              const info = await channelManager.getChannelInfo(channelId);
              if (info && info.members) {
                for (const member of info.members) {
                  if (member) {
                    participants.push(member);
                  }
                }
              }
              console.log(`[useTopics] System topic ${systemTopic.id} participants:`, participants.length);
            } catch (error) {
              console.error(`Error getting channel info for system topic ${systemTopic.id}:`, error);
            }
          }
          
          // Add system topic to the list
          console.log(`[useTopics] Adding system topic to topic list: ${systemTopic.id}`);
          topicItems.push({
            id: systemTopic.id,
            name: systemTopic.name || (systemTopic.id === 'EveryoneTopic' ? 'Everyone' : 'Glue'),
            lastMessage: '',
            lastMessageTimestamp: Date.now() + 10000, // Set to future time to ensure they appear at top
            participants,
            participantCount: participants.length || 1, // Default to 1 if no participants found
            isSystemTopic: true
          });
        }
        
        // Sort by timestamp (most recent first)
        topicItems.sort((a, b) => {
          if (!a.lastMessageTimestamp) return 1;
          if (!b.lastMessageTimestamp) return -1;
          return b.lastMessageTimestamp - a.lastMessageTimestamp;
        });
        
        console.log(`[useTopics] Final topics list: ${topicItems.length} topics`);
        console.log(`[useTopics] System topics in final list:`, topicItems.filter(t => t.isSystemTopic).map(t => t.id));
        
        setTopics(topicItems);
      } catch (error) {
        console.error('Error loading topics:', error);
          setTopics([]);
      }
    };
    
    loadTopics();
    
    // Set up listeners for topic changes
    let unsubscribeAdded = { remove: () => {} };
    let unsubscribeRemoved = { remove: () => {} };
    let unsubscribeUpdated = { remove: () => {} };
    
    try {
      // Only set up listeners if they exist
      if (topicModel.onTopicAdded && typeof topicModel.onTopicAdded.listen === 'function') {
        unsubscribeAdded = topicModel.onTopicAdded.listen((topicId: string) => {
          console.log(`[useTopics] Topic added event: ${topicId}`);
          loadTopics();
        });
      } else {
        console.warn('[useTopics] onTopicAdded event listener not available');
      }
      
      if (topicModel.onTopicRemoved && typeof topicModel.onTopicRemoved.listen === 'function') {
        unsubscribeRemoved = topicModel.onTopicRemoved.listen((topicId: string) => {
          console.log(`[useTopics] Topic removed event: ${topicId}`);
          loadTopics();
        });
      } else {
        console.warn('[useTopics] onTopicRemoved event listener not available');
      }
      
      if (channelManager.onUpdated && typeof channelManager.onUpdated.listen === 'function') {
        unsubscribeUpdated = channelManager.onUpdated.listen(() => {
          console.log(`[useTopics] Channel updated event`);
          loadTopics();
        });
      } else {
        console.warn('[useTopics] channelManager.onUpdated event listener not available');
      }
    } catch (error) {
      console.error('[useTopics] Error setting up event listeners:', error);
    }
    
    return () => {
      try {
        if (unsubscribeAdded && typeof unsubscribeAdded.remove === 'function') {
          unsubscribeAdded.remove();
        }
        if (unsubscribeRemoved && typeof unsubscribeRemoved.remove === 'function') {
          unsubscribeRemoved.remove();
        }
        if (unsubscribeUpdated && typeof unsubscribeUpdated.remove === 'function') {
          unsubscribeUpdated.remove();
        }
      } catch (error) {
        console.error('[useTopics] Error removing event listeners:', error);
      }
    };
  }, [topicModel, channelManager, isReady, model, includeSystemTopics]);
  
  return topics.slice(0, limit);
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
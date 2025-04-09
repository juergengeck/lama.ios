import type { TopicRoom } from '@src/types/models';

/**
 * Safely enter a topic room with proper error handling
 * This implementation avoids timeouts in favor of clear error messages and fail-fast approach
 * 
 * @param topicModel The topic model to use for entering the room
 * @param topicId The ID of the topic to enter
 * @returns The TopicRoom instance or null if entry failed
 */
export async function safeEnterTopicRoom(
  topicModel: any, // Using any for topicModel to avoid import issues
  topicId: string
): Promise<TopicRoom | null> {
  console.log(`[safeEnterTopicRoom] Starting to enter room for topic ID: ${topicId}`);
  
  if (!topicModel) {
    console.error(`[safeEnterTopicRoom] Topic model is not available`);
    return null;
  }
  
  if (!topicId) {
    console.error(`[safeEnterTopicRoom] Invalid topic ID: ${topicId}`);
    return null;
  }
  
  try {
    // Directly await the enterTopicRoom method - no timeout wrapper
    const room = await topicModel.enterTopicRoom(topicId);
    
    if (!room) {
      console.error(`[safeEnterTopicRoom] Failed to enter room - null result for topic ${topicId}`);
      return null;
    }
    
    console.log(`[safeEnterTopicRoom] Successfully entered room for topic: ${topicId}`);
    return room;
  } catch (error: unknown) {
    // Provide detailed error information
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error(`[safeEnterTopicRoom] Failed to enter topic room for ${topicId}: ${errorMessage}`);
    return null;
  }
} 
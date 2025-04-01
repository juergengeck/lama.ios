import type { TopicRoom } from '@src/types/models';

/**
 * Safely enter a topic room with timeout protection
 * @param topicModel The topic model to use for entering the room
 * @param topicId The ID of the topic to enter
 * @param timeoutMs Maximum time to wait for room entry in milliseconds
 * @returns The TopicRoom instance or null if entry failed
 */
export async function safeEnterTopicRoom(
  topicModel: any, // Using any for topicModel to avoid import issues
  topicId: string,
  timeoutMs: number = 10000
): Promise<TopicRoom | null> {
  console.log(`[safeEnterTopicRoom] Starting to enter room for topic ID: ${topicId}`);
  
  // Create a promise that will resolve with the topic room or reject after a timeout
  const roomPromise = new Promise<TopicRoom>((resolve, reject) => {
    // Set a timeout to reject the promise if it takes too long
    const timeoutId = setTimeout(() => {
      reject(new Error(`Timeout entering topic room for ${topicId} after ${timeoutMs}ms`));
    }, timeoutMs);
    
    // Try to enter the room
    topicModel.enterTopicRoom(topicId)
      .then((room: TopicRoom) => {
        clearTimeout(timeoutId);
        console.log(`[safeEnterTopicRoom] Successfully entered room for topic: ${topicId}`);
        resolve(room);
      })
      .catch((error: unknown) => {
        clearTimeout(timeoutId);
        console.error(`[safeEnterTopicRoom] Error entering room for topic ${topicId}:`, error);
        reject(error);
      });
  });
  
  try {
    return await roomPromise;
  } catch (error: unknown) {
    console.error(`[safeEnterTopicRoom] Failed to enter topic room for ${topicId}:`, error);
    return null;
  }
} 
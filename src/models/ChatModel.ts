/**
 * Enqueue a request for AI processing
 * @param topicId The topic to get AI response for
 * @param message The message content
 */
private async enqueueAIRequest(topicId: string, message: any): Promise<void> {
  // Check if AI processing is connected
  if (!this.aiRequestCallback) {
    console.warn(`[ChatModel] Cannot enqueue AI request - no AI callback registered`);
    return;
  }
  
  // Add to queue
  this.aiRequestQueue.push({ topicId, message });
  console.log(`[ChatModel] Enqueued AI request for topic ${topicId}, queue length: ${this.aiRequestQueue.length}`);
  
  // Process queue if not already processing
  if (!this.isProcessingAIQueue) {
    await this.processAIQueue();
  }
}

/**
 * Process the AI request queue
 */
private async processAIQueue(): Promise<void> {
  if (this.aiRequestQueue.length === 0) {
    console.log(`[ChatModel] No AI requests to process`);
    return;
  }
  
  if (this.isProcessingAIQueue) {
    console.log(`[ChatModel] Already processing AI queue, skipping duplicate processing`);
    return;
  }
  
  this.isProcessingAIQueue = true;
  console.log(`[ChatModel] Beginning to process AI request queue with ${this.aiRequestQueue.length} items`);
  
  try {
    while (this.aiRequestQueue.length > 0) {
      // Get but don't remove the item from the queue yet
      const { topicId, message } = this.aiRequestQueue[0];
      
      console.log(`[ChatModel] Processing AI request for topic ${topicId}: ${typeof message === 'string' ? JSON.stringify(message.substring(0, 20) + '...') : JSON.stringify(message).substring(0, 40) + '...'}`);
      
      try {
        // Call the AI callback
        await this.aiRequestCallback(topicId, message);
        console.log(`[ChatModel] Successfully processed AI request for topic ${topicId}`);
        
        // Remove the item from the queue
        this.aiRequestQueue.shift();
      } catch (error) {
        console.error(`[ChatModel] Error processing AI request:`, error);
        
        // Remove the item from the queue to prevent infinite failures
        this.aiRequestQueue.shift();
      }
    }
  } finally {
    this.isProcessingAIQueue = false;
    console.log(`[ChatModel] Finished processing AI request queue`);
  }
} 
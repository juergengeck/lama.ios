import { hasSystemCertificate, hasUserCertificate, MessageCertificateTypes, createUserMessageWithCertificate, hasAICertificate } from '../../utils/messageUtils';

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

/**
 * Check if a message is an AI message
 * @param message The message to check
 * @returns True if the message is from an AI
 */
private isAIMessage(message: ChatMessage): boolean {
  const senderId = message.sender;
  if (!senderId) return false;

  // Check for AI certificate in attachments
  if (message.attachments && hasAICertificate(message.attachments)) {
    return true;
  }

  // Fall back to checking if the sender is an AI contact
  if (this.appModel?.aiAssistantModel) {
    return this.appModel.aiAssistantModel.isAIContact(senderId);
  }

  return false;
}

/**
 * Check if a message is a system message
 * @param message The message to check
 * @returns True if the message is a system message
 */
public isSystemMessage(message: ChatMessage): boolean {
  // Check for direct isSystem property
  if (message.isSystem === true) {
    return true;
  }
  
  // Fallback to checking for system certificate
  return hasSystemCertificate(message.attachments);
}

/**
 * Process a message before adding it to the messages list
 * @param message The message to process
 * @returns The processed message
 */
private processMessage(message: ChatMessage): ProcessedMessage {
  const senderId = message.sender;
  const isUser = this.isUserMessage(message);
  const isAI = this.isAIMessage(message);
  const isSystem = this.isSystemMessage(message);
  const isDelivered = true; // For now, assume all messages are delivered
  
  // Get hash for the message (for identification)
  const hash = calculateHashOfObj(message);
  
  console.log(`[ChatModel] Processing message: hash=${hash.substring(0, 8)}, sender=${senderId ? senderId.substring(0, 8) : 'unknown'}, isUser=${isUser}, isAI=${isAI}, isSystem=${isSystem}`);
  
  return {
    messageRef: message,
    hash,
    isUser,
    isAI,
    isSystem,
    isDelivered
  };
} 
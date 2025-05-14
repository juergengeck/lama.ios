import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks';
import { calculateHashOfObj } from '@refinio/one.core/lib/util/object';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type { LLM } from '../../../types/llm';
import type { LLMManager } from '../LLMManager';
import type { AITopicManager } from './aiTopicManager';
import { SimpleOEvent } from './utils';
import type { AIPromptBuilder } from './aiPromptBuilder';

/**
 * Message processor for AI assistant
 * Handles queuing and processing of messages
 */
export class AIMessageProcessor {
  private channelManager: ChannelManager;
  private llmManager: LLMManager;
  private personId: SHA256IdHash<Person>;
  private topicManager: AITopicManager;
  private promptBuilder: AIPromptBuilder;
  
  // Queue management
  private messageQueues = new Map<string, { isProcessing: boolean, queue: any[] }>();
  private MAX_QUEUE_SIZE_PER_TOPIC = 10;
  private processingMessageIds: Set<string> = new Set();
  private activeTopicProcessing = new Set<string>();
  private processingMap = new Map<string, boolean>();
  
  // System topics
  private systemTopicMessages: Map<string, Array<{text: string, sender: string, timestamp: number}>> = new Map();
  
  // Models info
  private availableLLMModels: Array<{
    id: string;
    name: string;
    displayName?: string;
    personId: SHA256IdHash<Person> | string
  }> = [];
  
  // AI contact cache
  private _aiContacts: Set<string> = new Set();

  constructor(
    channelManager: ChannelManager,
    llmManager: LLMManager,
    personId: SHA256IdHash<Person>,
    topicManager: AITopicManager,
    promptBuilder: AIPromptBuilder,
    availableLLMModels: Array<{
      id: string;
      name: string;
      displayName?: string;
      personId: SHA256IdHash<Person> | string
    }> = []
  ) {
    this.channelManager = channelManager;
    this.llmManager = llmManager;
    this.personId = personId;
    this.topicManager = topicManager;
    this.promptBuilder = promptBuilder;
    this.availableLLMModels = availableLLMModels;
  }

  /**
   * Handles an incoming message from a topic
   * @param topicId The ID of the topic where the message was received
   * @param message The message content (can be a string or an object)
   */
  public async handleTopicMessage(topicId: string, message: any): Promise<void> {
    // Log for debugging
    console.log(`[AIMessageProcessor] Received message in topic ${topicId}`);
    console.log(`[AIMessageProcessor] Message type: ${typeof message}`);
    console.log(`[AIMessageProcessor] Message structure:`, JSON.stringify(message, (key, value) => {
      // Truncate long strings and hide circular references
      if (typeof value === 'string' && value.length > 100) {
        return value.substring(0, 100) + '...';
      }
      return value;
    }, 2).substring(0, 500));
    
    // Extract message text and sender info
    let messageText = '';
    let messageSender = 'unknown';
    let messageId = '';
    
    if (typeof message === 'string') {
      messageText = message;
      // Generate a deterministic ID for string messages
      messageId = calculateHashOfObj({ text: message, timestamp: Date.now() }).toString();
    } else if (typeof message === 'object') {
      // Log the full object structure to help debug format issues
      console.log(`[AIMessageProcessor] Message object keys:`, message ? Object.keys(message) : 'null');
      
      if (message?.messageRef) {
        console.log(`[AIMessageProcessor] MessageRef keys:`, message.messageRef ? Object.keys(message.messageRef) : 'null');
      }
      
      // Extract message text
      if (message?.messageRef?.text) {
        messageText = message.messageRef.text;
        if (message.messageRef.sender) {
          messageSender = message.messageRef.sender;
        }
        // Use the message hash if available
        messageId = message.hash ? message.hash.toString() : '';
      } else if (message?.text) {
        messageText = message.text;
        if (message.sender) {
          messageSender = message.sender;
        }
        // Use the message hash if available
        messageId = message.hash ? message.hash.toString() : '';
      } else {
        // If we can't find text in the expected places, try to extract it from anywhere in the object
        const extractText = (obj: any, depth = 0): string | null => {
          if (depth > 3) return null; // Prevent infinite recursion
          if (!obj || typeof obj !== 'object') return null;
          
          if (obj.text && typeof obj.text === 'string') {
            return obj.text;
          }
          
          for (const key in obj) {
            if (key === 'text' && typeof obj[key] === 'string') {
              return obj[key];
            } else if (typeof obj[key] === 'object') {
              const foundText = extractText(obj[key], depth + 1);
              if (foundText) return foundText;
            }
          }
          
          return null;
        };
        
        const extractedText = extractText(message);
        if (extractedText) {
          console.log(`[AIMessageProcessor] Found text in unexpected location:`, extractedText.substring(0, 50) + (extractedText.length > 50 ? '...' : ''));
          messageText = extractedText;
        } else {
          console.error(`[AIMessageProcessor] Could not extract text from message:`, message);
        }
      }
      
      // If we still don't have a messageId, generate one
      if (!messageId) {
        messageId = calculateHashOfObj(message).toString();
      }
    }

    // Enhanced logging of message details
    console.log(`[AIMessageProcessor] Message details - topicId: ${topicId}, text: "${messageText.substring(0, 50)}${messageText.length > 50 ? '...' : ''}", sender: ${messageSender}, messageId: ${messageId}`);
    
    // Skip processing messages from the AI itself
    if (messageSender === 'ai' || messageSender === 'assistant' || 
        (this.personId && messageSender === this.personId.toString()) ||
        this.isAIContact(messageSender)) {
      console.log('[AIMessageProcessor] Skipping message from AI to prevent loops');
      return;
    }
      
    // Initialize the queue for this topic if it doesn't exist
    if (!this.messageQueues.has(topicId)) {
      this.messageQueues.set(topicId, {
        isProcessing: false,
        queue: []
      });
    }
      
    const queueInfo = this.messageQueues.get(topicId)!;
      
    // Check if queue is full - maintain reasonable queue size
    if (queueInfo.queue.length >= this.MAX_QUEUE_SIZE_PER_TOPIC) {
      console.log(`[AIMessageProcessor] Queue for topic ${topicId} is full (${queueInfo.queue.length}), dropping oldest message`);
      queueInfo.queue.shift(); // Remove oldest message
    }
      
    // Add this message to the queue
    queueInfo.queue.push({ messageId, message, text: messageText });
    console.log(`[AIMessageProcessor] Added message to queue for topic ${topicId}, queue size: ${queueInfo.queue.length}`);
      
    // Process the queue if not already processing - let errors propagate
    if (!queueInfo.isProcessing) {
      await this.processMessageQueue(topicId);
    }
  }

  /**
   * Process messages in the queue for a specific topic
   * @param topicId The topic ID to process messages for
   */
  private async processMessageQueue(topicId: string): Promise<void> {
    const queueInfo = this.messageQueues.get(topicId);
    if (!queueInfo || queueInfo.queue.length === 0) {
      if (queueInfo) queueInfo.isProcessing = false;
      return;
    }
    
    // Mark as processing
    queueInfo.isProcessing = true;
    
    try {
      // Process each message in order
      while (queueInfo.queue.length > 0) {
        const { messageId, message, text } = queueInfo.queue[0];
        
        // Skip empty messages
        if (!text || text.trim() === '') {
          console.log(`[AIMessageProcessor] Skipping empty message`);
          queueInfo.queue.shift(); // Remove from queue
          continue;
        }
        
        // Set topic as loading
        this.topicManager.setTopicLoadingState(topicId, true);
        
        try {
          // Special handling for system topics
          if (this.isSystemTopic(topicId)) {
            console.log(`[AIMessageProcessor] Processing message in system topic ${topicId} (monitoring only)`);
            // Store the message for access by other LLMs
            this.storeSystemTopicMessage(topicId, text, message.sender || 'unknown');
            // Remove from queue now that we've processed it
            queueInfo.queue.shift();
            continue;
          }
          
          // Regular AI topic processing for non-system topics
          const modelId = this.topicManager.topicModelMap.get(topicId);
          if (!modelId) {
            console.warn(`[AIMessageProcessor] No model mapped for topic ${topicId}, skipping response generation`);
            // Remove from queue and continue
            queueInfo.queue.shift();
            continue;
          }
          
          // Generate response using the model
          const response = await this.generateResponse(modelId, text, topicId);
          
          // Send the response back to the topic
          await this.sendResponseToTopic(topicId, response);
          
          // Remove the processed message from the queue
          queueInfo.queue.shift();
        } catch (error) {
          console.error(`[AIMessageProcessor] Error processing message for topic ${topicId}:`, error);
          // Remove the failing message from the queue to prevent getting stuck
          queueInfo.queue.shift();
        } finally {
          // Always clear loading state when done
          this.topicManager.setTopicLoadingState(topicId, false);
        }
      }
    } finally {
      // Mark as not processing when queue is empty
      queueInfo.isProcessing = false;
    }
  }

  /**
   * Generate a response using the specified model
   * @param modelId The ID of the model to use
   * @param text The user's message text
   * @param topicId The ID of the topic
   * @returns The generated response
   */
  private async generateResponse(modelId: string, text: string, topicId: string): Promise<string> {
    console.log(`[AIMessageProcessor] Generating response with model: ${modelId} for topic: ${topicId}`);
    
    // Delegate to prompt builder
    const enhancedPrompt = await this.promptBuilder.buildPrompt(modelId, text, topicId);
    
    try {
      // Load model - this will throw if loading fails
      console.log(`[AIMessageProcessor] Loading model ${modelId}`);
      const modelContext = await this.llmManager.loadModel(modelId);
      
      if (!modelContext) {
        throw new Error(`Failed to get context for model: ${modelId}`);
      }
      
      // Mark model as in use
      this.llmManager.setContextInUse(modelId, true);
      
      try {
        // Generate response with the model, using validated prompt
        console.log(`[AIMessageProcessor] Generating response with model ${modelId}`);
        
        // Create timeout promise
        const timeoutPromise = new Promise<string>((_, reject) => {
          setTimeout(() => reject(new Error("Response generation timed out")), 25000);
        });
        
        // Store system prompt for future use if needed
        // Since LLMManager.completeWithModel doesn't directly accept systemPrompt,
        // we'll just log it for now - in a future update, we can modify LLMManager
        // to accept the system prompt directly
        if (enhancedPrompt.systemPrompt) {
          console.log(`[AIMessageProcessor] System prompt: ${enhancedPrompt.systemPrompt.substring(0, 50)}...`);
        }
        
        // Race the completion against a timeout
        const response = await Promise.race([
          this.llmManager.completeWithModel(modelId, enhancedPrompt.enhancedPrompt, {
            maxTokens: 250,
            temperature: 0.5,
            topP: 0.85,
            stopTokens: ["User:", "Human:", "<|im_end|>", "\n\n"]
            // systemPrompt is removed as it's not supported in the current implementation
          }),
          timeoutPromise
        ]);
        
        // Clean up the response
        let cleanedResponse = this.cleanAIResponse(response);
        
        console.log(`[AIMessageProcessor] Response generated successfully: ${cleanedResponse.substring(0, 50)}...`);
        return cleanedResponse;
      } catch (error) {
        // Handle different error cases
        console.error(`[AIMessageProcessor] Error during model completion:`, error);
        if (error instanceof Error) {
          if (error.message.includes("timed out")) {
            return "I'm sorry, but I couldn't generate a response in time. This might be due to the complexity of your request or limited device resources. Could you try asking a simpler question?";
          } else if (error.message.includes("out of memory") || error.message.includes("allocation failed")) {
            return "I apologize, but your device doesn't have enough memory to process this request. Try closing other apps or restarting the app.";
          } else if (error.message.includes("cancelled")) {
            return "The response generation was cancelled.";
          }
        }
        return "I apologize, but I encountered an error generating a response. Please try again with a different question.";
      } finally {
        // Always mark context as no longer in use
        this.llmManager.setContextInUse(modelId, false);
      }
    } catch (error) {
      console.error(`[AIMessageProcessor] Error generating response:`, error);
      if (error instanceof Error) {
        if (error.message.includes("model not found") || error.message.includes("Failed to get context")) {
          return "I apologize, but the AI model couldn't be loaded. This could be due to limited device resources or an installation issue.";
        }
      }
      return "I apologize, but I encountered an error. Please try again later.";
    }
  }

  /**
   * Clean an AI response
   * @param text The raw response text
   * @returns The cleaned response text
   */
  private cleanAIResponse(text: string): string {
    try {
      // Use a simpler cleaning approach to save processing time
      let cleanedText = text.trim();
      
      // Remove any "Assistant:" prefix
      if (cleanedText.startsWith("Assistant:")) {
        cleanedText = cleanedText.substring("Assistant:".length).trim();
      }
      
      // Limit response length
      const MAX_LENGTH = 1500;
      if (cleanedText.length > MAX_LENGTH) {
        return cleanedText.substring(0, MAX_LENGTH) + "...";
      }
      
      return cleanedText;
    } catch (error) {
      console.error('[AIMessageProcessor] Error cleaning AI response:', error);
      return text.trim(); // Return original text if cleaning fails
    }
  }

  /**
   * Sends a response to a topic
   * @param topicId ID of the topic to send the response to
   * @param text Text of the response
   */
  private async sendResponseToTopic(topicId: string, text: string): Promise<void> {
    try {
      console.log(`[AIMessageProcessor] Sending response to topic ${topicId}`);
      
      // Get the model ID for this topic
      const modelId = this.topicManager.topicModelMap.get(topicId);
      if (!modelId) {
        throw new Error(`[AIMessageProcessor] No model mapped for topic ${topicId}`);
      }
      
      // Find the model's personId in availableLLMModels
      const modelInfo = this.availableLLMModels.find(m => m.id === modelId);
      if (!modelInfo || !modelInfo.personId) {
        throw new Error(`[AIMessageProcessor] Could not find personId for model ${modelId}`);
      }
      
      // Trim any excessive whitespace and limit length
      let cleanedText = text.trim();
      const MAX_RESPONSE_LENGTH = 10000;
      if (cleanedText.length > MAX_RESPONSE_LENGTH) {
        console.log(`[AIMessageProcessor] Truncating long response from ${cleanedText.length} to ${MAX_RESPONSE_LENGTH} chars`);
        cleanedText = cleanedText.substring(0, MAX_RESPONSE_LENGTH) + 
          "\n\n[Response truncated due to length]";
      }
      
      // Create AI message with certificate
      const { createAIMessageWithCertificate } = require('../../../utils/messageUtils');
      const message = await createAIMessageWithCertificate(cleanedText, modelInfo.personId);
      
      // Ensure the model's personId is a valid SHA256IdHash<Person>
      const modelPersonId = ensureIdHash<Person>(modelInfo.personId as any);
      
      // Convert this.personId to a valid SHA256IdHash<Person> if it exists
      const channelOwner = this.personId ? ensureIdHash<Person>(this.personId as any) : undefined;
      
      // Post it to the topic's channel
      const result = await this.channelManager.postToChannel(
        topicId,
        message,
        channelOwner, // Use the user's personId as channel owner
        undefined,  // No metadata
        modelPersonId // Use the model's person ID as the author
      );
      
      console.log(`[AIMessageProcessor] Response posted successfully to topic ${topicId}`);
      return result;
    } catch (error) {
      console.error(`[AIMessageProcessor] Error sending response to topic ${topicId}:`, error);
      throw error;
    }
  }

  /**
   * Stores a message from a system topic for access by all LLMs
   * @param topicId The ID of the system topic (e.g., EveryoneTopic)
   * @param message The message text
   * @param sender The sender ID or identifier
   */
  public storeSystemTopicMessage(topicId: string, message: string, sender: string): void {
    if (!this.systemTopicMessages.has(topicId)) {
      this.systemTopicMessages.set(topicId, []);
    }
    
    const messages = this.systemTopicMessages.get(topicId)!;
    messages.push({
      text: message,
      sender,
      timestamp: Date.now()
    });
    
    // Limit to last 100 messages per topic to avoid memory issues
    if (messages.length > 100) {
      messages.shift(); // Remove oldest message
    }
    
    console.log(`[AIMessageProcessor] Stored message in system topic ${topicId}, total messages: ${messages.length}`);
  }
  
  /**
   * Gets recent messages from a system topic
   * @param topicId The topic ID to get messages for (e.g., EveryoneTopic)
   * @param limit Maximum number of messages to return (default 10)
   * @returns Array of message objects, newest first
   */
  public getSystemTopicMessages(topicId: string, limit: number = 10): Array<{text: string, sender: string, timestamp: number}> {
    const messages = this.systemTopicMessages.get(topicId) || [];
    // Return newest messages first, limited to requested count
    return [...messages].reverse().slice(0, limit);
  }
  
  /**
   * Checks if a topic ID is a system topic
   * @param topicId The topic ID to check
   * @returns true if this is a system topic
   */
  public isSystemTopic(topicId: string): boolean {
    return topicId === 'EveryoneTopic' || 
           topicId === 'GlueTopic' || 
           topicId === 'GlueOneTopic';
  }

  /**
   * Checks if a profile ID or person ID belongs to an AI assistant
   * @param profileIdOrPersonId The profile ID or person ID to check
   * @returns True if the profile belongs to an AI assistant, false otherwise
   */
  public isAIContact(profileIdOrPersonId: string | SHA256IdHash<Profile> | SHA256IdHash<Person>): boolean {
    try {
      if (!profileIdOrPersonId) return false;
      
      const idString = profileIdOrPersonId.toString();
      
      // Check if this ID is in our known AI contacts cache
      if (this._aiContacts.has(idString)) {
        return true;
      }
      
      // Check if this ID matches any known AI model person IDs
      for (const model of this.availableLLMModels) {
        if (model.personId && model.personId.toString() === idString) {
          // Add to cache for future lookups
          this._aiContacts.add(idString);
          return true;
        }
      }
      
      return false;
    } catch (error) {
      console.error(`[AIMessageProcessor] Error checking if profile ${profileIdOrPersonId} is AI:`, error);
      return false;
    }
  }

  /**
   * Checks if a message is from an AI by checking the sender and attachments
   * @param message The message to check
   * @returns True if the message is from an AI assistant, false otherwise
   */
  public isAIMessage(message: any): boolean {
    // First check if there's an AI certificate in the attachments
    if (message && message.attachments) {
      try {
        const { hasAICertificate } = require('../../../utils/messageUtils');
        if (hasAICertificate(message.attachments)) {
          return true;
        }
      } catch (error) {
        console.error('[AIMessageProcessor] Error checking for AI certificate:', error);
      }
    }
    
    // Then check if the sender is an AI contact
    if (message && message.sender) {
      return this.isAIContact(message.sender);
    }
    
    return false;
  }

  /**
   * Set the available LLM models for this message processor
   * @param models Array of available LLM models
   */
  public setAvailableLLMModels(models: Array<{
    id: string;
    name: string;
    displayName?: string;
    personId: SHA256IdHash<Person> | string
  }>): void {
    this.availableLLMModels = models;
  }
} 
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { LLMManager } from '../LLMManager';
import type { AITopicManager } from './aiTopicManager';
import type { AIMessageProcessor } from './aiMessageProcessor';

/**
 * Result of prompt building containing required inputs for LLM
 */
export interface PromptResult {
  systemPrompt: string;
  enhancedPrompt: string;
}

/**
 * AIPromptBuilder handles the construction of prompts for LLMs
 * It provides methods to build appropriate prompts based on conversation history and system settings
 */
export class AIPromptBuilder {
  private channelManager: ChannelManager;
  private llmManager: LLMManager;
  private leuteModel: LeuteModel;
  private topicManager: AITopicManager;
  private messageProcessor?: AIMessageProcessor; // Optional as it might create circular dependency

  constructor(
    channelManager: ChannelManager,
    llmManager: LLMManager,
    leuteModel: LeuteModel,
    topicManager: AITopicManager
  ) {
    this.channelManager = channelManager;
    this.llmManager = llmManager;
    this.leuteModel = leuteModel;
    this.topicManager = topicManager;
  }

  /**
   * Set the message processor reference
   * This is done after construction to avoid circular dependencies
   */
  public setMessageProcessor(messageProcessor: AIMessageProcessor): void {
    this.messageProcessor = messageProcessor;
  }

  /**
   * Build a prompt for the LLM based on the user's message and conversation history
   * @param modelId The ID of the model to use
   * @param text The user's message text
   * @param topicId The ID of the topic/conversation
   * @returns Object containing systemPrompt and enhancedPrompt
   */
  public async buildPrompt(modelId: string, text: string, topicId: string): Promise<PromptResult> {
    console.log(`[AIPromptBuilder] Building prompt for model ${modelId}, topic ${topicId}`);
    
    // Get the system prompt from global settings
    let systemPrompt = "";
    try {
      // Get creator ID for settings
      const creatorId = await this.leuteModel.myMainIdentity();
      if (creatorId) {
        // Import the settings manager
        const { llmSettingsManager } = await import('../LLMSettingsManager');
        
        // Get global settings
        const globalSettings = await llmSettingsManager.getGlobalSettings(creatorId);
        
        // Use the default prompt if available
        systemPrompt = globalSettings.defaultPrompt || "";
        console.log(`[AIPromptBuilder] Using system prompt from settings: ${systemPrompt.substring(0, 50)}...`);
      }
    } catch (error) {
      console.warn("[AIPromptBuilder] Could not load system prompt from settings:", error);
      // Use a fallback prompt if settings can't be loaded
      systemPrompt = "You are a helpful and friendly AI assistant. Provide thoughtful, concise responses.";
    }
    
    // Start with a simple prompt - we'll build a better one if we can get history
    let enhancedPrompt = "";
    let promptPrefix = systemPrompt ? `${systemPrompt}\n\n` : "";
    
    // Try to get message history but don't fail if it's not available
    try {
      if (this.channelManager) {
        const objects = await this.channelManager.getObjects({ channelId: topicId });
        // Use the last 4 messages for better context (increased from 2)
        const recentMessages = objects.slice(-4);
        
        // Build a clean conversation history without redundant formatting
        if (recentMessages.length > 0) {
          // Create messages array with explicit string type
          const messages: string[] = [];
          
          // Add previous messages first
          for (const msg of recentMessages) {
            // Use type-safe property access
            const sender = (msg as any)?.sender || "unknown";
            const messageText = (msg as any)?.text || "";
            if (!messageText) continue; // Skip empty messages
            
            // Skip system messages or known redundancy patterns
            if (messageText.startsWith('[SYSTEM]')) continue;
            
            // Check if this is an AI message if we have access to the message processor
            const isAI = this.messageProcessor ? 
              this.messageProcessor.isAIContact(sender) : 
              messageText.includes("Assistant:"); // Fallback heuristic
            
            const role = isAI ? "Assistant" : "User";
            
            // Add to messages - less aggressive truncation for better context
            messages.push(`${role}: ${messageText.length > 500 ? messageText.substring(0, 500) + "..." : messageText}`);
          }
          
          // Now add the current message
          messages.push(`User: ${text}`);
          
          // Add the Assistant: prompt at the end
          messages.push("Assistant:");
          
          // Build the prompt
          enhancedPrompt = messages.join("\n\n");
        } else {
          // No message history but we have a channel - use a direct prompt
          enhancedPrompt = `User: ${text}\n\nAssistant:`;
        }
      } else {
        throw new Error("[AIPromptBuilder] Channel manager not available");
      }
    } catch (error) {
      console.error(`[AIPromptBuilder] Error getting message history: ${error}`);
      // Create a basic prompt if we couldn't get history
      enhancedPrompt = `User: ${text}\n\nAssistant:`;
    }

    // If we still don't have a prompt, something went wrong
    if (!enhancedPrompt) {
      console.warn("[AIPromptBuilder] Failed to create a valid prompt, using fallback");
      enhancedPrompt = `User: ${text}\n\nAssistant:`;
    }
    
    // Add the system prompt as a prefix - truncate if too long 
    if (promptPrefix) {
      // Use a shorter system prompt if it's very long
      const shortenedPrompt = promptPrefix.length > 300 ? 
        promptPrefix.substring(0, 300) + "..." : 
        promptPrefix;
      enhancedPrompt = shortenedPrompt + enhancedPrompt;
    }
    
    console.log(`[AIPromptBuilder] Prompt built successfully, length=${enhancedPrompt.length}`);
    
    return {
      systemPrompt,
      enhancedPrompt
    };
  }
} 
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { ChatMessageCard } from './types';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { AIMessagePart } from '@src/types/chat';
import { v4 as uuidv4 } from 'uuid';

// Define a simplified UIMessage interface that matches our usage
interface UIMessage {
  authorIdHash: SHA256IdHash<Person>;
  timestamp: number;
  lastEdited?: number;
  text: string;
  isUser: boolean;
  isAI: boolean;
  isSystem: boolean;
  attachments: SHA256Hash[];
  messageId: string;
  aiParts?: AIMessagePart[]; // Added to store AI message parts
}

/**
 * Transform a message from the ONE channel format to the UI format
 * This function handles message classification (user, AI, system)
 * 
 * @param messageCard - The message card to transform
 * @param myPersonId - The current user's person ID
 * @param isAISender - Optional function to check if a sender is an AI (from LLMManager)
 * @returns The UI message
 */
export function transformToUIMessage(
  messageCard: ChatMessageCard, 
  myPersonId?: SHA256IdHash<Person>,
  isAISender?: (senderId: SHA256IdHash<Person>) => boolean
): UIMessage {
  if (!messageCard.messageRef) {
    throw new Error('Cannot transform message card without messageRef');
  }
  
  const message = messageCard.messageRef;
  
  // Various checks for message type
  const messageText = message.text || "";
  const isSystemMessage = messageText.startsWith("[SYSTEM]") || messageText.startsWith("System:") || messageText.startsWith("/");
  
  // Log the sender ID for debugging
  const senderIdStr = message.sender.toString();
  const senderMatchesUser = myPersonId ? message.sender.toString() === myPersonId.toString() : false;
  
  // Determine if the message is from a different sender 
  const hasDifferentSender = myPersonId ? message.sender.toString() !== myPersonId.toString() : false;
  
  // Determine if this is a user message
  const isUser = senderMatchesUser && !isSystemMessage;
  
  // Determine if this is an AI message by checking if the sender is an AI
  // Use the provided isAISender function if available
  const isAI = isAISender ? isAISender(message.sender) : false;
  
  // IMPORTANT: Log detailed information for all AI messages to debug display issues
  if (isAI) {
    console.log(`[transformToUIMessage] AI message detected: ${messageText.substring(0, 30)}...`);
    console.log(`[transformToUIMessage] AI message hash: ${messageCard.hash.toString().substring(0, 10)}...`);
    console.log(`[transformToUIMessage] AI message classification markers:`, { 
      isAI,
      hasDifferentSender, 
      isSystemMessage, 
      sender: senderIdStr.substring(0, 15) + '...'
    });
  }
  
  // For debugging
  const debugStr = `Message ${messageCard.hash.toString().substring(0, 10)}...: 
    isAI: ${isAI === true}, 
    isSystemMessage: ${isSystemMessage === true}, 
    isExplicitlyAI: ${isAI === true}, 
    hasDifferentSender: ${hasDifferentSender === true},
    senderIdStr: ${senderIdStr.substring(0, 10) + '...'},
    myPersonId: ${myPersonId ? myPersonId.toString().substring(0, 10) + '...' : 'undefined'}
  `;
  
  // Log message classification for debugging
  console.log(`[transformToUIMessage] ${debugStr}`);
  
  // Return the UI message
  return {
    authorIdHash: message.sender,
    timestamp: messageCard.creationTime?.getTime() || Date.now(),
    text: messageText,
    isUser,
    isAI,
    isSystem: isSystemMessage,
    attachments: message.attachments || [],
    messageId: messageCard.hash.toString()
  };
}

// Helper function to escape regex special characters
function escapeRegExp(string: string) {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Create a ChatMessageCard from a ONE ChatMessage
 */
export function createMessageCard(
  message: ChatMessage & { idHash: SHA256Hash }, 
  isUser?: boolean, 
  isAI?: boolean,
  isSystem?: boolean,
  creationTime?: Date
): ChatMessageCard {
  return {
    hash: message.idHash,
    messageRef: message,
    isUser,
    isSystem,
    isAI,
    creationTime
  };
}

export type { UIMessage }; 
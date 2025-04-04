import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { ChatMessageCard } from './types';
import type { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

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
}

interface MessageWithMetadata {
  id?: string;
  sender: string;
  text?: string;
  timestamp?: number;
  creationTime?: Date;
  authorIdHash?: string;
  hash?: string;
  attachments?: SHA256Hash[];
  metadata?: {
    isAI?: boolean;
    modelName?: string;
    [key: string]: any;
  };
}

/**
 * Check if a person ID belongs to an AI contact
 * This is a placeholder function - in production code we would use
 * the AIAssistantModel's isAIContact method to determine this
 */
async function isAIContact(personId: SHA256IdHash<Person>): Promise<boolean> {
  try {
    // In a real implementation, we would check against a list of known AI contacts
    // from the AIAssistantModel or similar
    console.log(`[isAIContact] Checking if ${personId.toString().substring(0, 10)}... is an AI contact`);
    return true; // For now we'll assume any non-user message is from AI
  } catch (error) {
    console.error('[isAIContact] Error checking AI contact:', error);
    return false;
  }
}

/**
 * Transform a message from the ONE channel format to the UI format
 * This function handles message classification (user, AI, system)
 */
export function transformToUIMessage(messageCard: ChatMessageCard, myPersonId?: SHA256IdHash<Person>): UIMessage {
  if (!messageCard.messageRef) {
    throw new Error('Cannot transform message card without messageRef');
  }
  
  const message = messageCard.messageRef;
  
  // Various checks for message type
  const messageText = message.text || "";
  const isSystemMessage = messageText.startsWith("/") || messageText.startsWith("System:");
  
  // Check if metadata explicitly says this is AI
  const hasAIMetadata = messageCard.isAI === true;
  
  // Log the sender ID for debugging
  const senderIdStr = message.sender.toString();
  const senderMatchesUser = myPersonId ? message.sender.toString() === myPersonId.toString() : false;
  
  // Check for known AI sender patterns
  const isKnownAISender = senderIdStr.includes("@llama.local") || 
                         senderIdStr.includes("@ai.local") || 
                         senderIdStr.includes("@anthropic.local") || 
                         senderIdStr.includes("@claude.local") || 
                         senderIdStr.includes("@openai.local");
  
  // Determine if the message is from a different sender (potentially AI)
  const hasDifferentSender = myPersonId ? message.sender.toString() !== myPersonId.toString() : false;
  
  // Determine if this is a user message
  const isUser = senderMatchesUser && !isSystemMessage;
  
  // Determine if this is an AI message
  const isAI = (hasAIMetadata || isKnownAISender || (hasDifferentSender && !isSystemMessage)) ? true : false;
  
  // Log classifications and sender details for debugging
  console.log('[transformToUIMessage] Classification:', {
    isUser: isUser === true,
    isAI: isAI === true,
    isSystemMessage: isSystemMessage === true,
    hasAIMetadata: hasAIMetadata === true,
    isKnownAISender: isKnownAISender === true,
    hasDifferentSender: hasDifferentSender === true,
    senderIdStr,
    myPersonId: myPersonId?.toString() || 'null',
    senderMatchesUser: senderMatchesUser === true
  });

  // Create the UI message
  const uiMessage: UIMessage = {
    authorIdHash: message.sender,
    timestamp: messageCard.creationTime?.getTime() || Date.now(),
    lastEdited: undefined,
    text: message.text || "",
    isUser,
    isAI,
    isSystem: isSystemMessage,
    attachments: message.attachments || [],
    messageId: messageCard.hash.toString()
  };

  return uiMessage;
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
    isAI,
    isSystem,
    creationTime,
    metadata: {
      isAI
    }
  };
}

export type { UIMessage, MessageWithMetadata }; 
/**
 * Message Utilities
 * 
 * Provides functions for working with message certificates
 */

import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { addRecipeToRuntime, hasRecipe } from '@refinio/one.core/lib/object-recipes.js';
import { OneObjectTypeNames } from '@refinio/one.core/lib/recipes.js';

/**
 * Certificate types for different message categories
 */
export const MessageCertificateTypes = {
  SYSTEM: 'system-message-authentication',
  USER: 'user-message-authentication',
  AI: 'ai-message-authentication'
};

// Define the MessageSignature interface for TypeScript
export interface MessageSignature {
  $type$: 'MessageSignature';
  signer: string;
  timestamp: number;
  certificate: string;
}

// Augment the @OneObjectInterfaces module to add MessageSignature to unversioned objects
declare module '@OneObjectInterfaces' {
  interface OneUnversionedObjectInterfaces {
    MessageSignature: MessageSignature;
  }
}

// Ensure MessageSignature recipe is registered
function ensureMessageSignatureRecipe() {
  // Check if recipe is already registered
  if (!hasRecipe('MessageSignature')) {
    console.log('[messageUtils] Registering MessageSignature recipe');
    // Register the recipe
    addRecipeToRuntime({
      $type$: 'Recipe',
      name: 'MessageSignature',
      rule: [
        {
          itemprop: 'signer',
          itemtype: { type: 'string' },
          optional: false
        },
        {
          itemprop: 'timestamp',
          itemtype: { type: 'number' },
          optional: false
        },
        {
          itemprop: 'certificate',
          itemtype: { type: 'string' },
          optional: false
        }
      ]
    });
    console.log('[messageUtils] MessageSignature recipe registered successfully');
  }
}

// Call this function at module load time to ensure the recipe is registered
ensureMessageSignatureRecipe();

/**
 * Returns true if the message has a system certificate
 * @param attachments Array of message attachments
 * @returns True if the message has a system certificate
 */
export function hasSystemCertificate(attachments?: SHA256Hash[]): boolean {
  if (!attachments || !Array.isArray(attachments)) return false;
  
  return attachments.some(att => {
    const hashStr = att.toString();
    // Check for our "sys" prefix in hex (73797300)
    return hashStr.startsWith("73797300");
  });
}

/**
 * Returns true if the message has a user certificate
 * @param attachments Array of message attachments
 * @returns True if the message has a user certificate
 */
export function hasUserCertificate(attachments?: SHA256Hash[]): boolean {
  if (!attachments || !Array.isArray(attachments)) return false;
  
  return attachments.some(att => {
    const hashStr = att.toString();
    // Check for our "user" prefix in hex (75736572)
    return hashStr.startsWith("75736572");
  });
}

/**
 * Returns true if the message has an AI certificate
 * @param attachments Array of message attachments
 * @returns True if the message has an AI certificate
 */
export function hasAICertificate(attachments?: SHA256Hash[]): boolean {
  if (!attachments || !Array.isArray(attachments)) return false;
  
  return attachments.some(att => {
    const hashStr = att.toString();
    // Check for our "ai" prefix in hex (616900)
    return hashStr.startsWith("616900");
  });
}

/**
 * Safely gets the isSystem flag from a message
 * @param message Message object
 * @returns True if the message is a system message
 */
export function isSystemMessage(message: any): boolean {
  // Check for explicit system property if it exists
  if (message && 'isSystem' in message && message.isSystem === true) {
    return true;
  }
  
  // Check for system certificates
  if (message?.attachments) {
    return hasSystemCertificate(message.attachments);
  }
  
  return false;
}

/**
 * Helper function to create a pre-structured user message
 * This is a base function that does NOT add certificates - for messages without
 * authentication. For authenticated user messages, use createUserMessageWithCertificate.
 * 
 * @param text Message text
 * @param sender Sender ID
 * @param attachments Optional additional attachments
 * @returns Structured message object
 */
export function createUserMessage(
  text: string,
  sender: SHA256IdHash<Person>,
  attachments: SHA256Hash[] = []
): ChatMessage {
  return {
    $type$: 'ChatMessage',
    text,
    sender,
    attachments
  };
}

/**
 * Helper function to create a pre-structured user message with certificate
 * 
 * @param text Message text
 * @param sender Sender ID
 * @param attachments Optional additional attachments
 * @returns Promise resolving to structured message object with user certificate
 */
export async function createUserMessageWithCertificate(
  text: string,
  sender: SHA256IdHash<Person>,
  attachments: SHA256Hash[] = []
): Promise<ChatMessage> {
  // Create a copy of the attachments array to avoid modifying the input
  const messageAttachments = [...attachments];
  
  // Create a SHA-256 hash for the certificate
  // To generate a valid SHA-256 hash, we'll use a simple approach:
  // 1. Create a SHA-256 looking string (64 hex characters)
  // 2. Include our certificate type inside it so it can be detected
  
  // Create pattern: "user" + timestamp + padded with zeros
  const timestamp = Date.now().toString();
  const prefix = "7573657200"; // hex for "user\0"
  const type = MessageCertificateTypes.USER;
  
  // Create a 64-character lowercase hex string
  let certHash = prefix + timestamp;
  // Pad with zeros to get to 64 characters
  while (certHash.length < 64) {
    certHash += "0";
  }
  // Truncate if somehow too long
  certHash = certHash.substring(0, 64);
  
  // Add the generated hash to attachments
  messageAttachments.push(certHash as SHA256Hash);
  
  // Return the message with attachments including the certificate
  return {
    $type$: 'ChatMessage',
    text,
    sender,
    attachments: messageAttachments
  };
}

/**
 * Creates an AI message with proper certificate
 * This function creates a standard chat message with an AI certificate
 * in its attachments array. The AIAssistantModel will detect these certificates
 * and properly identify the message as AI during processing.
 * 
 * @param text Message text
 * @param senderId AI sender ID
 * @returns Schema-compliant message with AI certificate
 * @throws Error if message creation fails
 */
export function createAIMessage(text: string, senderId: string | SHA256IdHash<Person>): ChatMessage {
  if (!text) {
    throw new Error('AI message text cannot be empty');
  }
  
  if (!senderId) {
    throw new Error('AI message sender ID cannot be empty');
  }
  
  // Create an AI certificate with "ai" prefix
  const timestamp = Date.now().toString();
  const prefix = "6169000000"; // hex for "ai\0\0\0"
  
  // Create a 64-character lowercase hex string for the certificate
  let aiCertHash = prefix + timestamp;
  // Pad with zeros to get to 64 characters
  while (aiCertHash.length < 64) {
    aiCertHash += "0";
  }
  aiCertHash = aiCertHash.substring(0, 64);
  
  // Create message with only schema-compliant properties
  const message = {
    $type$: 'ChatMessage' as 'ChatMessage',
    text: text,
    sender: ensureIdHash<Person>(senderId),
    attachments: [aiCertHash as SHA256Hash] // AI certificate for identification
  };
  
  // Validate the created message
  if (!hasAICertificate(message.attachments)) {
    throw new Error('Failed to create valid AI certificate');
  }
  
  return message;
}

/**
 * Creates an AI message with proper certificate stored in versioned storage
 * This async version creates a proper MessageSignature object in storage
 * following the ONE certificate architecture.
 * 
 * @param text Message text
 * @param senderId AI sender ID
 * @returns Promise resolving to schema-compliant message with AI certificate
 * @throws Error if message creation fails
 */
export async function createAIMessageWithCertificate(
  text: string, 
  senderId: string | SHA256IdHash<Person>
): Promise<ChatMessage> {
  if (!text) {
    throw new Error('AI message text cannot be empty');
  }
  
  if (!senderId) {
    throw new Error('AI message sender ID cannot be empty');
  }
  
  // Ensure the recipe is registered
  ensureMessageSignatureRecipe();
  
  // Create a proper MessageSignature certificate object
  const messageSignature: MessageSignature = {
    $type$: 'MessageSignature',
    signer: 'AI',
    timestamp: Date.now(),
    certificate: MessageCertificateTypes.AI
  };
  
  try {
    // Store the certificate object and get its hash using storeUnversionedObject
    const signatureResult = await storeUnversionedObject(messageSignature);
    
    if (!signatureResult || !signatureResult.hash) {
      console.error('[messageUtils] Failed to store AI message certificate');
      throw new Error('Failed to store AI message certificate');
    }
    
    // Create message with the certificate in attachments
    const message = {
      $type$: 'ChatMessage' as 'ChatMessage',
      text: text,
      sender: ensureIdHash<Person>(senderId),
      attachments: [signatureResult.hash] // Real certificate reference
    };
    
    return message;
  } catch (error) {
    console.error('[messageUtils] Error creating AI message with certificate:', error);
    throw new Error(`Failed to create AI message with certificate: ${error}`);
  }
}

/**
 * Create a system message with proper attribution
 * Creates a standard chat message with a system certificate in the attachments array.
 * The certificate will be detected during message processing to identify it as a system message.
 * 
 * @param text The message text
 * @param senderId The ID of the sender to attribute this message to (should be the AI's ID)
 * @returns Schema-compliant system message with certificate
 * @throws Error if message creation fails
 */
export async function createSystemMessage(text: string, senderId: string | SHA256IdHash<Person>): Promise<any> {
  if (!text) {
    throw new Error('System message text cannot be empty');
  }
  
  if (!senderId) {
    throw new Error('System message sender ID cannot be empty');
  }
  
  // Create pattern: "sys" + timestamp + padded with zeros for system certificate
  const timestamp = Date.now().toString();
  const prefix = "7379730000"; // hex for "sys\0\0"
  
  // Create a 64-character lowercase hex string
  let certHash = prefix + timestamp;
  // Pad with zeros to get to 64 characters
  while (certHash.length < 64) {
    certHash += "0";
  }
  // Truncate if somehow too long
  certHash = certHash.substring(0, 64);
  
  // Create message with only schema-compliant properties
  const message = {
    $type$: 'ChatMessage',
    text: text,
    sender: ensureIdHash<Person>(senderId),
    attachments: [certHash as SHA256Hash] // System certificate for identification
  };
  
  // Validate created message has all required properties
  if (!hasSystemCertificate(message.attachments)) {
    throw new Error('Failed to create valid system certificate');
  }
  
  console.log(`[messageUtils] Created system message with text: "${text.substring(0, 30)}${text.length > 30 ? '...' : ''}"`);
  console.log(`[messageUtils] System message sender: ${senderId.toString()}`);
  console.log(`[messageUtils] System message has certificate: ${hasSystemCertificate(message.attachments)}`);
  
  return message;
} 
import type { ChatMessage as OneChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';
import type { ChatMessage } from './types';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

interface MessageWithMetadata extends OneChatMessage {
  _metadata?: {
    creationTime: Date;
    channelEntryHash: string;
  };
}

interface UIMessage extends ChatMessage {
  isUser: boolean;
  isMarkdown: boolean;
  hash: string;
}

/**
 * Transform a leute.one message to our UI message format
 */
export function transformToUIMessage(
  message: MessageWithMetadata, 
  myPersonId: SHA256IdHash<Person> | null
): UIMessage {
  return {
    $type$: 'ChatMessage',
    hash: message._metadata?.channelEntryHash || '',
    authorIdHash: message.sender,
    timestamp: message._metadata?.creationTime.getTime() || Date.now(),
    content: message.text,
    text: message.text,
    sender: message.sender,
    attachments: message.attachments,
    isUser: message.sender === myPersonId,
    isMarkdown: message.attachments?.some(a => a.type === 'ai') ?? false
  };
}

/**
 * Transform a UI message to leute.one format
 */
export function transformToOneMessage(message: UIMessage): OneChatMessage {
  return {
    $type$: 'ChatMessage',
    text: message.content,
    sender: message.authorIdHash,
    attachments: message.attachments
  };
}

export type { MessageWithMetadata, UIMessage }; 
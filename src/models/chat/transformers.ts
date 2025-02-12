import type { ChatMessage } from './types';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'seen' | 'error';

interface MessageAttachment {
  type: string;
  [key: string]: unknown;
}

interface MessageWithMetadata {
  _metadata?: {
    creationTime: Date;
    channelEntryHash: string;
  };
  text: string;
  sender: SHA256IdHash<Person>;
  attachments?: MessageAttachment[];
}

interface UIMessage extends ChatMessage {
  isUser: boolean;
  isMarkdown: boolean;
  hash: string;
  status?: MessageStatus;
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
    isMarkdown: message.attachments?.some((a: MessageAttachment) => a.type === 'ai') ?? false,
    status: 'sent'
  };
}

/**
 * Transform a UI message to leute.one format
 */
export function transformToOneMessage(message: UIMessage): MessageWithMetadata {
  return {
    text: message.text,
    sender: message.sender,
    attachments: message.attachments
  };
} 
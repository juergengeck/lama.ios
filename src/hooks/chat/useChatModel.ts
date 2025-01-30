import { useCallback, useEffect, useState } from 'react';
import { useModel } from '@src/hooks/model';
import type { UIMessage } from '@src/models/chat/transformers';
import type { ChatModel } from '@src/models/chat/ChatModel';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';

export interface ChatState {
  messages: UIMessage[];
  isGenerating: boolean;
  connectionStatus: 'connected' | 'connecting' | 'disconnected';
}

export interface ChatActions {
  sendMessage: (content: string) => Promise<void>;
  sendMessageWithAttachments: (content: string, attachmentHashes: SHA256Hash[]) => Promise<void>;
  enterTopicRoom: (topicId: string) => Promise<void>;
}

/**
 * Hook to manage chat state using ChatModel
 */
export function useChatModel(chatModel: ChatModel): [ChatState, ChatActions] {
  const [state, setState] = useState<ChatState>({
    messages: [],
    isGenerating: false,
    connectionStatus: 'disconnected',
  });

  // Subscribe to message updates
  useEffect(() => {
    const unsubscribe = chatModel.onMessagesUpdate.onListen(() => {
      setState(prev => ({
        ...prev,
        messages: chatModel.getMessages(),
        connectionStatus: 'connected'
      }));
    });

    return () => {
      unsubscribe();
    };
  }, [chatModel]);

  const sendMessage = useCallback(async (content: string) => {
    setState(prev => ({ ...prev, isGenerating: true }));
    try {
      await chatModel.sendMessage(content);
    } finally {
      setState(prev => ({ ...prev, isGenerating: false }));
    }
  }, [chatModel]);

  const sendMessageWithAttachments = useCallback(async (content: string, attachmentHashes: SHA256Hash[]) => {
    setState(prev => ({ ...prev, isGenerating: true }));
    try {
      await chatModel.sendMessageWithAttachments(content, attachmentHashes);
    } finally {
      setState(prev => ({ ...prev, isGenerating: false }));
    }
  }, [chatModel]);

  const enterTopicRoom = useCallback(async (topicId: string) => {
    setState(prev => ({ ...prev, connectionStatus: 'connecting' }));
    try {
      await chatModel.enterTopicRoom(topicId);
    } catch (error) {
      setState(prev => ({ ...prev, connectionStatus: 'disconnected' }));
      throw error;
    }
  }, [chatModel]);

  return [
    state,
    {
      sendMessage,
      sendMessageWithAttachments,
      enterTopicRoom
    }
  ];
} 
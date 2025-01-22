import { useCallback, useEffect, useRef, useState } from 'react';
import { useInstance } from '@src/providers/app/useInstance';
import type { Message } from '@src/components/chat/MessageList';
import type { MessageStatus } from '@src/components/chat/MessageBubble';
import type { Model } from '@src/models/chat/types';
import { DEFAULT_MODELS } from '@src/models/chat/types';
import { ChatModel } from '@src/models/chat/ChatModel';

export interface ChatState {
  messages: Message[];
  isGenerating: boolean;
  selectedModel: Model;
  availableModels: Model[];
  connectionStatus: 'connected' | 'connecting' | 'disconnected';
}

export interface ChatActions {
  sendMessage: (content: string) => Promise<void>;
  selectModel: (model: Model) => Promise<void>;
  loadMoreHistory: () => Promise<void>;
}

/**
 * Hook to manage chat state using ONE's data models
 */
export function useChatModel(): [ChatState, ChatActions] {
  const { instance } = useInstance();
  const chatModelRef = useRef<ChatModel>();
  const [state, setState] = useState<ChatState>({
    messages: [],
    isGenerating: false,
    selectedModel: DEFAULT_MODELS[0],
    availableModels: DEFAULT_MODELS,
    connectionStatus: 'connected',
  });

  // Initialize chat model
  useEffect(() => {
    async function initChat() {
      if (!instance) return;
      
      try {
        setState(prev => ({
          ...prev,
          connectionStatus: 'connecting',
        }));
        
        const chatModel = new ChatModel(instance);
        await chatModel.initialize();
        chatModelRef.current = chatModel;
        
        const session = chatModel.getCurrentSession();
        if (session) {
          setState(prev => ({
            ...prev,
            messages: session.messages,
            selectedModel: session.model,
            connectionStatus: 'connected',
          }));
        }
      } catch (error) {
        console.error('Failed to initialize chat:', error);
        setState(prev => ({
          ...prev,
          connectionStatus: 'disconnected',
        }));
      }
    }
    
    initChat();
  }, [instance]);

  const sendMessage = useCallback(async (content: string) => {
    if (!chatModelRef.current) return;
    
    // Add user message
    const userMessage: Message = {
      id: Date.now().toString(),
      content,
      isUser: true,
      timestamp: new Date(),
      status: 'sending' as MessageStatus,
    };
    
    setState(prev => ({
      ...prev,
      messages: [...prev.messages, userMessage],
      isGenerating: true,
    }));
    
    try {
      await chatModelRef.current.addMessage(userMessage);
      
      // TODO: Send to LLM through ONE
      // For now, simulate a response
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      const llmMessage: Message = {
        id: (Date.now() + 1).toString(),
        content: 'I am a placeholder response. The real LLM integration is coming soon!',
        isUser: false,
        timestamp: new Date(),
      };
      
      await chatModelRef.current.addMessage(llmMessage);
      await chatModelRef.current.updateMessage(userMessage.id, { status: 'seen' as MessageStatus });
      
      setState(prev => ({
        ...prev,
        messages: [
          ...prev.messages.map(m => 
            m.id === userMessage.id ? { ...m, status: 'seen' as MessageStatus } : m
          ),
          llmMessage,
        ],
        isGenerating: false,
      }));
    } catch (error) {
      console.error('Failed to send message:', error);
      
      if (chatModelRef.current) {
        await chatModelRef.current.updateMessage(userMessage.id, { status: 'error' as MessageStatus });
      }
      
      setState(prev => ({
        ...prev,
        messages: prev.messages.map(m =>
          m.id === userMessage.id ? { ...m, status: 'error' as MessageStatus } : m
        ),
        isGenerating: false,
        connectionStatus: 'disconnected',
      }));
    }
  }, []);

  const selectModel = useCallback(async (model: Model) => {
    if (!chatModelRef.current) return;
    
    setState(prev => ({
      ...prev,
      selectedModel: model,
      connectionStatus: 'connecting',
    }));
    
    try {
      await chatModelRef.current.setModel(model);
      
      setState(prev => ({
        ...prev,
        connectionStatus: 'connected',
      }));
    } catch (error) {
      console.error('Failed to select model:', error);
      setState(prev => ({
        ...prev,
        connectionStatus: 'disconnected',
      }));
    }
  }, []);

  const loadMoreHistory = useCallback(async () => {
    if (!chatModelRef.current) return;
    
    try {
      const moreMessages = await chatModelRef.current.loadMoreMessages();
      if (moreMessages.length > 0) {
        setState(prev => ({
          ...prev,
          messages: [...moreMessages, ...prev.messages],
        }));
      }
    } catch (error) {
      console.error('Failed to load more history:', error);
    }
  }, []);

  return [
    state,
    {
      sendMessage,
      selectModel,
      loadMoreHistory,
    },
  ];
} 
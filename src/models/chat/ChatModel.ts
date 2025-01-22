import type { Recipe } from '@refinio/one.core/lib/recipes';
import type { ChatMessage, ChatSession, Model } from './types';
import { DEFAULT_MODELS } from './types';

/**
 * Chat model for managing chat sessions and messages using ONE's Recipe system
 */
export class ChatModel {
  private instance: Recipe;
  private sessions: Map<string, ChatSession>;
  private currentSessionId?: string;

  constructor(instance: Recipe) {
    this.instance = instance;
    this.sessions = new Map();
  }

  /**
   * Initialize the chat model and load sessions from ONE storage
   */
  async initialize(): Promise<void> {
    // TODO: Load sessions from ONE storage
    const defaultSession: ChatSession = {
      id: 'default',
      model: DEFAULT_MODELS[0],
      messages: [
        {
          id: '1',
          content: 'Hello! I am your AI assistant. How can I help you today?',
          isUser: false,
          timestamp: new Date(),
          status: 'seen',
        },
      ],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.sessions.set(defaultSession.id, defaultSession);
    this.currentSessionId = defaultSession.id;
  }

  /**
   * Get the current chat session
   */
  getCurrentSession(): ChatSession | undefined {
    return this.currentSessionId ? this.sessions.get(this.currentSessionId) : undefined;
  }

  /**
   * Add a message to the current session
   */
  async addMessage(message: Omit<ChatMessage, 'id' | 'timestamp'>): Promise<ChatMessage> {
    const session = this.getCurrentSession();
    if (!session) {
      throw new Error('No active chat session');
    }

    const newMessage: ChatMessage = {
      ...message,
      id: Date.now().toString(),
      timestamp: new Date(),
    };

    session.messages.push(newMessage);
    session.updatedAt = new Date();

    // TODO: Save to ONE storage
    this.sessions.set(session.id, session);

    return newMessage;
  }

  /**
   * Update a message in the current session
   */
  async updateMessage(messageId: string, updates: Partial<ChatMessage>): Promise<ChatMessage> {
    const session = this.getCurrentSession();
    if (!session) {
      throw new Error('No active chat session');
    }

    const messageIndex = session.messages.findIndex(m => m.id === messageId);
    if (messageIndex === -1) {
      throw new Error('Message not found');
    }

    const updatedMessage = {
      ...session.messages[messageIndex],
      ...updates,
    };

    session.messages[messageIndex] = updatedMessage;
    session.updatedAt = new Date();

    // TODO: Save to ONE storage
    this.sessions.set(session.id, session);

    return updatedMessage;
  }

  /**
   * Change the model for the current session
   */
  async setModel(model: Model): Promise<void> {
    const session = this.getCurrentSession();
    if (!session) {
      throw new Error('No active chat session');
    }

    session.model = model;
    session.updatedAt = new Date();

    // TODO: Save to ONE storage
    this.sessions.set(session.id, session);
  }

  /**
   * Load more messages from history
   */
  async loadMoreMessages(): Promise<ChatMessage[]> {
    const session = this.getCurrentSession();
    if (!session) {
      throw new Error('No active chat session');
    }

    // TODO: Load from ONE storage
    return [];
  }
} 
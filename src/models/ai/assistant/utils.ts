import type { Profile } from '@refinio/one.models/lib/recipes/Leute/Profile.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

/**
 * Shared utilities for AI Assistant components
 */

/**
 * A simple event implementation for component communication
 * This is a local implementation to avoid import issues with OEvent
 */
export class SimpleOEvent<T> {
  private listeners: T[] = [];

  public listen(callback: T): { remove: () => void } {
    this.listeners.push(callback);
    return {
      remove: () => {
        const index = this.listeners.indexOf(callback);
        if (index >= 0) {
          this.listeners.splice(index, 1);
        }
      }
    };
  }

  public emit(...args: any[]): void {
    for (const listener of this.listeners) {
      try {
        (listener as any)(...args);
      } catch (error) {
        console.error('Error in event listener:', error);
      }
    }
  }
}

/**
 * Interface for the TopicModel with required methods
 */
export interface TopicModelWithCreateGroupTopic {
  createGroupTopic(topicName: string, topicId?: string, channelOwner?: string): Promise<any>;
  topics: {
    queryById: (id: string) => Promise<any>;
  };
  enterTopicRoom(topicId: string): Promise<any>;
  openTopicRoom?(topicId: string): Promise<any>;
  findTopicById?(id: string): Promise<any>;
} 
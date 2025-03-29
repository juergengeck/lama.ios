/**
 * Type declarations for missing modules
 */

// Declare module for @refinio/one.models/lib/models/App.js
declare module '@refinio/one.models/lib/models/App.js' {
  import { LLMManager } from '../../../models/ai/LLMManager';
  import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
  
  export interface AppModel {
    llmManager: LLMManager;
    getModelManager: () => LLMManager;
    aiAssistantModel: any;
    getAIAssistantModel: () => any;
    aiModel?: {
      getAvailableModels?: () => Promise<Array<any>>;
    };
    onModelManagerReady?: { 
      listen: (callback: () => void) => () => void 
    };
  }
}

// Import the canonical LLM type
import type { LLM } from './llm';

// Declare module for @refinio/one.models/lib/models/LLM.js
declare module '@refinio/one.models/lib/models/LLM.js' {
  // Extend the canonical LLM interface with additional properties
  // for compatibility with the library
  interface LLM {
    // Extended properties
    contactId?: string;
    hasContact?: boolean;
  }
}

// Declare for BaseModel
declare interface BaseModel {
  llmManager: any;
  getModelManager: () => any;
  aiAssistantModel: any;
  getAIAssistantModel: () => any;
}

// React-icons declaration
declare module 'react-icons/md' {
  export const MdAdd: React.ComponentType<any>;
  export const MdDelete: React.ComponentType<any>;
  export const MdError: React.ComponentType<any>;
}

// Card component declaration
declare module '../Card' {
  import React from 'react';
  const Card: React.FC<any>;
  export default Card;
}

// AddModelModal component declaration
declare module './AddModelModal' {
  import React from 'react';
  const AddModelModal: React.FC<any>;
  export default AddModelModal;
}

// AppContext module declaration
declare module '../../contexts/AppContext' {
  import React from 'react';
  export const useAppContext: () => any;
} 
import { Model } from '@refinio/one.models/lib/models/Model.js';
import { AIAssistantModel } from '../models/AIAssistantModel';

declare module '@refinio/one.models/lib/models/Model.js' {
  interface Model {
    aiModel?: AIAssistantModel;
  }
}

// Extend LLM type to include contact-related properties
declare module '@refinio/one.models/lib/models/LLM.js' {
  interface LLM {
    contactId?: string;
    hasContact?: boolean;
  }
} 
import { storeVersionedObject, getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { LLM } from '../../@OneObjectInterfaces';
import { LLMManager } from './LLMManager';

/**
 * Default settings for LLMs
 */
export const DEFAULT_LLM_SETTINGS = {
  temperature: 0.7,
  maxTokens: 2048,
  threads: 4,
  batchSize: 512,
  contextSize: 2048,
  enableAutoSummary: false,
  enableAutoResponse: false,
  defaultPrompt: "You are a helpful and friendly AI assistant. You provide thoughtful, concise, and accurate responses. You acknowledge when you don't know something instead of making up information. You're conversational but focused on being genuinely helpful."
};

/**
 * Global settings type
 */
export interface GlobalLLMSettings {
  $type$: 'GlobalLLMSettings';
  creator: string;
  created: number;
  modified: number;
  defaultModelId?: string;
  temperature: number;
  maxTokens: number;
  enableAutoSummary: boolean;
  enableAutoResponse: boolean;
  defaultPrompt: string; // Default system prompt to use for conversations
}

/**
 * LLMSettingsManager
 * 
 * A simplified approach to managing LLM settings:
 * 1. Model-specific settings are stored directly in the LLM objects
 * 2. Global defaults are stored in a simple GlobalLLMSettings object
 * 
 * This avoids the complexity of the previous AIModelSettings approach.
 */
export class LLMSettingsManager {
  private static instance: LLMSettingsManager;
  private globalSettingsIdHash: string | null = null;
  
  /**
   * Get the singleton instance of LLMSettingsManager
   */
  public static getInstance(): LLMSettingsManager {
    if (!LLMSettingsManager.instance) {
      LLMSettingsManager.instance = new LLMSettingsManager();
    }
    return LLMSettingsManager.instance;
  }
  
  /**
   * Create default global settings
   */
  private createDefaultGlobalSettings(creatorId: string): GlobalLLMSettings {
    const now = Date.now();
    
    return {
      $type$: 'GlobalLLMSettings',
      creator: creatorId,
      created: now,
      modified: now,
      temperature: DEFAULT_LLM_SETTINGS.temperature,
      maxTokens: DEFAULT_LLM_SETTINGS.maxTokens,
      enableAutoSummary: DEFAULT_LLM_SETTINGS.enableAutoSummary,
      enableAutoResponse: DEFAULT_LLM_SETTINGS.enableAutoResponse,
      defaultPrompt: DEFAULT_LLM_SETTINGS.defaultPrompt
    };
  }
  
  /**
   * Get global settings
   */
  public async getGlobalSettings(creatorId: string): Promise<GlobalLLMSettings> {
    try {
      // If we have a cached idHash, use it to retrieve the settings
      if (this.globalSettingsIdHash) {
        try {
          const result = await getObjectByIdHash(this.globalSettingsIdHash as SHA256IdHash<GlobalLLMSettings>);
          return result.obj as GlobalLLMSettings;
        } catch (error) {
          console.warn('[LLMSettingsManager] Failed to get global settings with cached idHash, creating new settings');
        }
      }
      
      // Create default settings
      const defaultSettings = this.createDefaultGlobalSettings(creatorId);
      
      // Store the settings
      const result = await storeVersionedObject(defaultSettings);
      
      // Cache the idHash
      this.globalSettingsIdHash = result.idHash as string;
      
      return result.obj as GlobalLLMSettings;
    } catch (error) {
      console.error('[LLMSettingsManager] Error getting global settings:', error);
      
      // Return default settings without storing them
      return this.createDefaultGlobalSettings(creatorId);
    }
  }
  
  /**
   * Update global settings
   */
  public async updateGlobalSettings(
    creatorId: string,
    updates: Partial<Omit<GlobalLLMSettings, '$type$' | 'creator' | 'created' | 'modified'>>
  ): Promise<GlobalLLMSettings> {
    try {
      // Get current settings
      const currentSettings = await this.getGlobalSettings(creatorId);
      
      // Create updated settings
      const updatedSettings: GlobalLLMSettings = {
        ...currentSettings,
        ...updates,
        modified: Date.now()
      };
      
      // Store the updated settings
      const result = await storeVersionedObject(updatedSettings);
      
      // Cache the idHash
      this.globalSettingsIdHash = result.idHash as string;
      
      return result.obj as GlobalLLMSettings;
    } catch (error) {
      console.error('[LLMSettingsManager] Error updating global settings:', error);
      throw error;
    }
  }
  
  /**
   * Update model-specific settings
   * This directly updates the LLM object with the new settings
   */
  public async updateModelSettings(
    llmManager: LLMManager,
    modelId: string,
    settings: Partial<LLM['parameters']>
  ): Promise<LLM> {
    try {
      // Get all models
      const models = await llmManager.listModels();
      
      // Find the model to update
      const model = models.find(m => m.name === modelId);
      if (!model) {
        throw new Error(`Model not found: ${modelId}`);
      }
      
      // Update the model's parameters
      const updatedModel: LLM = {
        ...model,
        parameters: {
          ...model.parameters,
          ...settings
        },
        modified: Date.now()
      };
      
      // Store the updated model
      const result = await storeVersionedObject(updatedModel);
      
      return result.obj as LLM;
    } catch (error) {
      console.error(`[LLMSettingsManager] Error updating model settings for ${modelId}:`, error);
      throw error;
    }
  }
  
  /**
   * Apply global settings to a model
   * This is useful when creating a new model or when global settings change
   */
  public async applyGlobalSettingsToModel(
    llmManager: LLMManager,
    modelId: string,
    creatorId: string
  ): Promise<LLM> {
    try {
      // Get global settings
      const globalSettings = await this.getGlobalSettings(creatorId);
      
      // Get all models
      const models = await llmManager.listModels();
      
      // Find the model to update
      const model = models.find(m => m.name === modelId);
      if (!model) {
        throw new Error(`Model not found: ${modelId}`);
      }
      
      // Apply global settings to the model
      const updatedModel: LLM = {
        ...model,
        parameters: {
          ...model.parameters,
          temperature: globalSettings.temperature,
          maxTokens: globalSettings.maxTokens
        },
        modified: Date.now()
      };
      
      // Store the updated model
      const result = await storeVersionedObject(updatedModel);
      
      return result.obj as LLM;
    } catch (error) {
      console.error(`[LLMSettingsManager] Error applying global settings to model ${modelId}:`, error);
      throw error;
    }
  }
}

// Export a singleton instance
export const llmSettingsManager = LLMSettingsManager.getInstance(); 
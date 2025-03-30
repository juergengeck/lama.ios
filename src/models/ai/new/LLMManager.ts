import { LLM } from '../../../@OneObjectInterfaces';

/**
 * Manager for LLM models and interactions
 */
export class LLMManager {
  private static instance: LLMManager;
  
  /**
   * Get the singleton instance of LLMManager
   */
  public static getInstance(): LLMManager {
    if (!LLMManager.instance) {
      console.log("Creating new LLMManager instance");
      LLMManager.instance = new LLMManager();
    }
    return LLMManager.instance;
  }
  
  /**
   * Private constructor to enforce singleton pattern
   */
  private constructor() {
    console.log("LLMManager initialized");
  }
  
  /**
   * Validate an LLM object for proper format
   */
  public validateLLMObject(model: LLM): { isValid: boolean, issues: string[] } {
    const issues: string[] = [];
    
    // Check required fields
    if (!model.$type$ || model.$type$ !== 'LLM') {
      issues.push(`Missing or incorrect $type$ field (expected: LLM, got: ${model.$type$ || 'undefined'})`);
    }
    
    // Check field types
    if (model.active !== undefined && typeof model.active !== 'boolean') {
      issues.push(`'active' field must be a boolean if present`);
    }
    
    if (model.deleted !== undefined && typeof model.deleted !== 'boolean') {
      issues.push(`'deleted' field must be a boolean if present`);
    }
    
    // Log the validation results
    if (issues.length > 0) {
      console.warn(`[LLMManager] LLM object validation issues found for ${model.name || 'unknown model'}:`, issues);
      return { isValid: false, issues };
    } else {
      console.log(`[LLMManager] LLM object validation passed for ${model.name}`);
      return { isValid: true, issues: [] };
    }
  }
}

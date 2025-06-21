/**
 * Contact Creation Utilities for Models
 * 
 * This file provides centralized utilities for creating and managing contacts
 * for LLM models, ensuring consistent contact creation across all components.
 */

import { getOrCreateSomeoneForLLM, createContact, getOrCreateTopicForLLM } from '../utils/contactUtils';
import type { LLM } from '../types/llm';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

// Using a more generic type for Someone since the actual structure varies at runtime
type SomeoneType = {
  idHash: string;
  [key: string]: any;
};

/**
 * Ensures contacts exist for a list of LLM models
 * This is the primary function for batch-ensuring contacts for multiple models
 * 
 * @param models Array of LLM models to create contacts for
 * @param leuteModel The LeuteModel instance to use for contact operations
 * @returns Number of contacts created or verified
 */
export async function ensureContactsForModels(
  models: LLM[],
  leuteModel: LeuteModel
): Promise<number> {
  console.log(`[ensureContactsForModels] Creating/verifying contacts for ${models.length} models`);
  
  // Check for missing dependencies (warning-worthy)
  if (!leuteModel) {
    console.warn(`[ensureContactsForModels] Missing leuteModel, aborting`);
    return 0;
  }
  
  // Check if models array is undefined/null (warning-worthy)
  if (!models) {
    console.warn(`[ensureContactsForModels] Missing models array, aborting`);
    return 0;
  }
  
  // Having 0 models is normal for fresh instances - no warning needed
  if (models.length === 0) {
    console.log(`[ensureContactsForModels] No models to process - this is normal for fresh instances`);
    return 0;
  }
  
  let contactCount = 0;
  
  // Process each model
  for (const model of models) {
    try {
      if (!model?.name) {
        console.warn(`[ensureContactsForModels] Skipping model with no name`);
        continue;
      }
      
      // Get or create contact
      const someone = await createContactForModel(model, leuteModel);
      
      if (someone?.idHash) {
        contactCount++;
        console.log(`[ensureContactsForModels] Successfully processed contact for model ${model.name}: ${someone.idHash}`);
      }
    } catch (error) {
      console.error(`[ensureContactsForModels] Error processing contact for model ${model?.name}:`, error);
      // Continue with next model rather than failing entire batch
    }
  }
  
  console.log(`[ensureContactsForModels] Successfully processed ${contactCount} of ${models.length} models`);
  return contactCount;
}

/**
 * Creates or retrieves a contact for a specific LLM model
 * This is the singular function that should be used by all components
 * 
 * @param model The LLM model to create a contact for
 * @param leuteModel The LeuteModel instance
 * @returns The Someone object for the contact
 */
export async function createContactForModel(
  model: LLM,
  leuteModel: LeuteModel
): Promise<SomeoneType> {
  console.log(`[createContactForModel] Processing model ${model.name}`);
  
  if (!model?.name || !leuteModel) {
    throw new Error(`[createContactForModel] Missing model name or leuteModel`);
  }
  
  // Create minimal app model for contact creation
  const minimalAppModel = { leuteModel };
  
  // Use the standardized utility from contactUtils
  const someone = await getOrCreateSomeoneForLLM(model, minimalAppModel);
  
  if (!someone) {
    throw new Error(`[createContactForModel] Failed to get or create Someone for model ${model.name}`);
  }
  
  return someone;
}

/**
 * Creates a new contact directly for an AI model name
 * This method should be used when you only have the model name, not the LLM object
 * 
 * @param modelName The name of the model to create a contact for
 * @param leuteModel The LeuteModel instance
 * @returns The Someone object for the contact
 */
export async function createContactForModelName(
  modelName: string,
  leuteModel: LeuteModel
): Promise<SomeoneType> {
  console.log(`[createContactForModelName] Creating contact for model ${modelName}`);
  
  if (!modelName || !leuteModel) {
    throw new Error(`[createContactForModelName] Missing model name or leuteModel`);
  }
  
  // Use createContact which handles normalization internally
  const result = await createContact(modelName, leuteModel, {
    displayName: `${modelName} (AI)`,
    isAI: true,
    llmData: { 
      name: modelName,
      type: 'llm'
    }
  });
  
  // Get the Someone object using the personId from the result
  const someone = await leuteModel.getSomeone(result.personId);
  
  if (!someone) {
    throw new Error(`[createContactForModelName] Failed to get Someone for model ${modelName}`);
  }
  
  return someone;
}

/**
 * Ensures topics exist for a list of LLM models
 * This creates chat topics for each model so users can chat with them
 * 
 * @param models Array of LLM models to create topics for
 * @param modelContainer Object containing required models (leuteModel, topicModel, channelManager)
 * @param llmManager The LLMManager instance
 * @returns Number of topics created or verified
 */
export async function ensureTopicsForModels(
  models: LLM[],
  modelContainer: { leuteModel: LeuteModel, topicModel: any, channelManager: any },
  llmManager: any
): Promise<number> {
  console.log(`[ensureTopicsForModels] Creating/verifying topics for ${models.length} models`);
  
  // Check for missing dependencies
  if (!modelContainer.leuteModel || !modelContainer.topicModel || !modelContainer.channelManager || !llmManager) {
    console.warn(`[ensureTopicsForModels] Missing required dependencies, aborting`);
    return 0;
  }
  
  // Having 0 models is normal for fresh instances - no warning needed
  if (models.length === 0) {
    console.log(`[ensureTopicsForModels] No models to process - this is normal for fresh instances`);
    return 0;
  }
  
  let topicCount = 0;
  
  // Process each model
  for (const model of models) {
    try {
      if (!model?.name) {
        console.warn(`[ensureTopicsForModels] Skipping model with no name`);
        continue;
      }
      
      console.log(`[ensureTopicsForModels] Creating topic for model ${model.name}`);
      
      // Create or get the topic for this model
      const topic = await getOrCreateTopicForLLM(model, modelContainer, llmManager);
      
      if (topic) {
        topicCount++;
        console.log(`[ensureTopicsForModels] Successfully processed topic for model ${model.name}`);
      } else {
        console.warn(`[ensureTopicsForModels] Failed to create topic for model ${model.name}`);
      }
    } catch (error) {
      console.error(`[ensureTopicsForModels] Error processing topic for model ${model?.name}:`, error);
      // Continue with next model rather than failing entire batch
    }
  }
  
  console.log(`[ensureTopicsForModels] Successfully processed ${topicCount} of ${models.length} model topics`);
  return topicCount;
} 
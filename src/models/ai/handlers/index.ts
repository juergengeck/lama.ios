/**
 * lama.core Handlers Integration
 *
 * Provides transport-agnostic business logic via lama.core handlers:
 * - AIHandler: Chat, model management, API keys
 * - TopicAnalysisHandler: Keywords, subjects, summaries
 *
 * These handlers work with any LLMBackend implementation.
 */

import { AIHandler } from '@lama/core/handlers/AIHandler';
import { TopicAnalysisHandler } from '@lama/core/handlers/TopicAnalysisHandler';
import type { LLMBackend } from '../LLMBackend';
import type { AppModel } from '../../AppModel';

/**
 * Wrapper for lama.core handlers
 *
 * Manages the lifecycle and backend switching for handlers
 */
export class LamaCoreHandlers {
  public aiHandler: AIHandler;
  public topicAnalysisHandler: TopicAnalysisHandler;

  private currentBackend: LLMBackend;
  private appModel: AppModel;

  constructor(backend: LLMBackend, appModel: AppModel) {
    console.log('[LamaCoreHandlers] Initializing with backend:', backend.constructor.name);

    this.currentBackend = backend;
    this.appModel = appModel;

    // Initialize AIHandler
    this.aiHandler = new AIHandler(
      backend as any, // Cast to expected type (LLMManager-like)
      appModel.aiAssistantModel,
      appModel.topicModel,
      appModel, // nodeOneCore
      null      // stateManager (optional)
    );

    // Initialize TopicAnalysisHandler
    // Note: topicAnalysisModel needs to be created if it doesn't exist
    this.topicAnalysisHandler = new TopicAnalysisHandler(
      (appModel as any).topicAnalysisModel, // TODO: Create if not exists
      appModel.topicModel,
      backend as any,
      appModel
    );

    console.log('[LamaCoreHandlers] Handlers initialized');
  }

  /**
   * Update handlers when backend changes
   *
   * Called by LLMBackendRegistry when switching backends
   */
  updateBackend(newBackend: LLMBackend): void {
    console.log('[LamaCoreHandlers] Updating backend:', newBackend.constructor.name);

    this.currentBackend = newBackend;

    // Update AIHandler
    this.aiHandler.setModels(
      newBackend as any,
      this.appModel.aiAssistantModel,
      this.appModel.topicModel,
      this.appModel,
      null
    );

    // Update TopicAnalysisHandler
    this.topicAnalysisHandler.setModels(
      (this.appModel as any).topicAnalysisModel,
      this.appModel.topicModel,
      newBackend as any,
      this.appModel
    );

    console.log('[LamaCoreHandlers] Backend updated');
  }

  /**
   * Get current backend
   */
  getCurrentBackend(): LLMBackend {
    return this.currentBackend;
  }
}

/**
 * Export individual handlers for direct import
 */
export { AIHandler, TopicAnalysisHandler };

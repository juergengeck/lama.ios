/**
 * LLMErrorRecovery
 *
 * Error recovery UI component for LLM connection failures.
 * Displays error context and provides user-controlled recovery options:
 * - Retry with same model (if error is retryable)
 * - Switch to alternative model
 *
 * Follows "fail fast" principle - no automatic retries, user makes all decisions.
 */

import { useState } from 'react';
import './LLMErrorRecovery.css';

export interface LLMErrorContext {
  modelId: string;
  error: Error;
  healthStatus: 'unknown' | 'healthy' | 'unhealthy' | 'failed';
  isRetryable: boolean;
  alternativeModels: string[];
  topicId?: string;
}

export interface LLMErrorRecoveryProps {
  errorContext: LLMErrorContext;
  modelName?: string; // Display name of the model
  onRetry: () => void;
  onSwitchModel: (newModelId: string) => void;
  onDismiss: () => void;
  availableModels?: Array<{ id: string; name: string }>; // Full model list with names
}

export function LLMErrorRecovery({
  errorContext,
  modelName,
  onRetry,
  onSwitchModel,
  onDismiss,
  availableModels = []
}: LLMErrorRecoveryProps) {
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>('');

  const { modelId, error, healthStatus, isRetryable, alternativeModels } = errorContext;


  // Filter alternative models to those that are actually available
  const availableAlternatives = alternativeModels
    .map(id => availableModels.find(m => m.id === id))
    .filter(m => m !== undefined) as Array<{ id: string; name: string }>;

  const handleSwitchClick = () => {
    if (availableAlternatives.length === 1) {
      // Only one alternative, switch directly
      onSwitchModel(availableAlternatives[0].id);
    } else {
      // Multiple alternatives, show picker
      setShowModelPicker(true);
    }
  };

  const handleModelSelect = () => {
    if (selectedModel) {
      onSwitchModel(selectedModel);
      setShowModelPicker(false);
    }
  };

  const getHealthStatusMessage = () => {
    switch (healthStatus) {
      case 'failed':
        return 'Configuration error - requires attention';
      case 'unhealthy':
        return 'Connection issue - may be temporary';
      case 'healthy':
        return 'Previously working - unexpected error';
      default:
        return 'Status unknown';
    }
  };

  return (
    <div className="llm-error-recovery">
      <div className="error-header">
        <span className="error-icon">⚠️</span>
        <h3>Failed to connect to {modelName || modelId}</h3>
      </div>

      <div className="error-details">
        <p className="error-message"><strong>Error:</strong> {error.message}</p>
        <p className="health-status">
          <strong>Status:</strong> {getHealthStatusMessage()}
        </p>
      </div>

      {!showModelPicker ? (
        <div className="error-actions">
          {isRetryable && (
            <button
              className="btn btn-retry"
              onClick={onRetry}
            >
              🔄 Retry Connection
            </button>
          )}

          {availableAlternatives.length > 0 && (
            <button
              className="btn btn-switch"
              onClick={handleSwitchClick}
            >
              🔀 Switch to Alternative Model
            </button>
          )}

          <button
            className="btn btn-dismiss"
            onClick={onDismiss}
          >
            Dismiss
          </button>
        </div>
      ) : (
        <div className="model-picker">
          <h4>Choose an alternative model:</h4>
          <div className="model-list">
            {availableAlternatives.map(model => (
              <label key={model.id} className="model-option">
                <input
                  type="radio"
                  name="alternative-model"
                  value={model.id}
                  checked={selectedModel === model.id}
                  onChange={(e) => setSelectedModel(e.target.value)}
                />
                <span className="model-name">{model.name}</span>
                <span className="model-id">{model.id}</span>
              </label>
            ))}
          </div>
          <div className="picker-actions">
            <button
              className="btn btn-confirm"
              onClick={handleModelSelect}
              disabled={!selectedModel}
            >
              Switch Model
            </button>
            <button
              className="btn btn-cancel"
              onClick={() => setShowModelPicker(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

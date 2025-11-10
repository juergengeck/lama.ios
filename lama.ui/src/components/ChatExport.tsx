/**
 * ChatExport - UI component for exporting chat history
 *
 * Demonstrates the Unified Plan System in action:
 * - Uses useLamaClient() hook for type-safe operations
 * - Works identically across all transports (IPC, HTTP, WebWorker, etc.)
 * - No platform-specific code - just React
 */

import React, { useState } from 'react';
import { useLamaClient } from '../hooks/useLamaClient.js';

/**
 * Chat export component props
 */
export interface ChatExportProps {
  /**
   * Topic ID to export
   */
  topicId: string;

  /**
   * Optional callback when export succeeds
   */
  onExportSuccess?: (filename: string) => void;

  /**
   * Optional callback when export fails
   */
  onExportError?: (error: Error) => void;
}

/**
 * ChatExport component
 *
 * Provides buttons to export chat history in different formats.
 */
export function ChatExport({
  topicId,
  onExportSuccess,
  onExportError
}: ChatExportProps) {
  const client = useLamaClient();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Handle export in specified format
   */
  const handleExport = async (format: 'json' | 'markdown' | 'html') => {
    setLoading(true);
    setError(null);

    try {
      // Invoke export operation through plan system
      const result = await client.chat.exportHistory({ topicId, format });

      // Create blob and download
      const blob = new Blob([result.data], {
        type: format === 'json' ? 'application/json' :
              format === 'html' ? 'text/html' :
              'text/markdown'
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = result.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      if (onExportSuccess) {
        onExportSuccess(result.filename);
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Export failed';
      setError(errorMessage);

      if (onExportError) {
        onExportError(err as Error);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="chat-export">
      <div className="export-buttons">
        <button
          onClick={() => handleExport('json')}
          disabled={loading}
          className="export-button"
        >
          {loading ? 'Exporting...' : 'Export JSON'}
        </button>

        <button
          onClick={() => handleExport('markdown')}
          disabled={loading}
          className="export-button"
        >
          {loading ? 'Exporting...' : 'Export Markdown'}
        </button>

        <button
          onClick={() => handleExport('html')}
          disabled={loading}
          className="export-button"
        >
          {loading ? 'Exporting...' : 'Export HTML'}
        </button>
      </div>

      {error && (
        <div className="export-error">
          Error: {error}
        </div>
      )}

      <style>{`
        .chat-export {
          padding: 16px;
        }

        .export-buttons {
          display: flex;
          gap: 8px;
        }

        .export-button {
          padding: 8px 16px;
          border: 1px solid #ccc;
          border-radius: 4px;
          background: white;
          cursor: pointer;
          font-size: 14px;
        }

        .export-button:hover:not(:disabled) {
          background: #f5f5f5;
        }

        .export-button:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .export-error {
          margin-top: 12px;
          padding: 8px 12px;
          background: #fee;
          border: 1px solid #fcc;
          border-radius: 4px;
          color: #c00;
          font-size: 14px;
        }
      `}</style>
    </div>
  );
}

/**
 * Example usage:
 *
 * ```typescript
 * import { ChatExport } from './components/ChatExport';
 *
 * function MyApp() {
 *   return (
 *     <ChatExport
 *       topicId="topic-123"
 *       onExportSuccess={(filename) => console.log('Exported:', filename)}
 *       onExportError={(error) => console.error('Export failed:', error)}
 *     />
 *   );
 * }
 * ```
 */

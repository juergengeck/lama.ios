/**
 * EnhancedMessageInput
 * 
 * Web-compatible enhanced message input component for LAMA desktop.
 * Converts React Native EnhancedInputToolbar to standard React for Electron.
 * 
 * Features:
 * - Subject hashtag suggestions and detection
 * - Media upload with drag & drop support
 * - Trust-aware attachment handling
 * - HTML5 File API integration
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import './EnhancedMessageInput.css';
import { LLMErrorRecovery, type LLMErrorContext } from './LLMErrorRecovery';

// Web-compatible interfaces
export interface EnhancedAttachment {
  id: string;
  file: File;
  type: 'image' | 'video' | 'audio' | 'document';
  thumbnail?: string;
  subjects: string[];           // Subject hashtags
  trustLevel: number;           // Trust level (1-5)
  processing: boolean;
}

export interface HashtagSuggestion {
  hashtag: string;
  confidence: number;
  source: 'chat-context' | 'content-analysis' | 'user-history' | 'trending';
  description?: string;
}

export interface EnhancedMessageInputProps {
  onSendMessage: (text: string, attachments?: EnhancedAttachment[]) => Promise<void>;
  onStopStreaming?: () => void;
  onHashtagClick?: (hashtag: string) => void;
  onTextChange?: (text: string) => void; // NEW: Callback for real-time input tracking
  onRetryMessage?: () => void; // Retry last failed message
  onSwitchModel?: (newModelId: string) => void; // Switch to different LLM model
  placeholder?: string;
  disabled?: boolean;
  theme?: 'light' | 'dark';
  conversationId?: string; // Used to detect conversation changes for auto-focus
  isStreaming?: boolean; // Show stop button when streaming
  initialText?: string; // Pre-fill input with text
  availableModels?: Array<{ id: string; name: string }>; // For model switching
}

// Subject hashtag extractor (simplified web version)
class WebSubjectExtractor {
  extractHashtagsFromText(text: string): string[] {
    const hashtagRegex = /#[\w-]+/g;
    const matches = text.match(hashtagRegex) || [];
    return matches.map(tag => tag.toLowerCase());
  }
  
  extractSubjectsFromFile(file: File): string[] {
    const subjects: string[] = [];
    const filename = file.name.toLowerCase();
    
    // File type subjects
    if (file.type.startsWith('image/')) subjects.push('photo', 'image');
    if (file.type.startsWith('video/')) subjects.push('video', 'media');
    if (file.type.startsWith('audio/')) subjects.push('audio', 'sound');
    if (file.type.includes('pdf')) subjects.push('document', 'pdf');
    
    // Filename subjects
    if (filename.includes('screenshot')) subjects.push('screenshot', 'work');
    if (filename.includes('photo')) subjects.push('photography');
    if (filename.includes('video')) subjects.push('recording');
    if (filename.includes('work') || filename.includes('meeting')) subjects.push('work', 'business');
    if (filename.includes('personal') || filename.includes('family')) subjects.push('personal');
    
    return [...new Set(subjects)];
  }
}

// Contextual hashtag suggester (simplified web version)
class WebHashtagSuggester {
  async suggestHashtags(
    currentText: string,
    context: { chatId?: string; fileType?: string }
  ): Promise<HashtagSuggestion[]> {
    const suggestions: HashtagSuggestion[] = [];
    const lowerText = currentText.toLowerCase();
    
    // Content-based suggestions
    const contentPatterns = [
      { words: ['photo', 'picture', 'image'], hashtags: ['#photo', '#photography', '#pic'] },
      { words: ['video', 'recording'], hashtags: ['#video', '#recording', '#media'] },
      { words: ['work', 'project', 'meeting'], hashtags: ['#work', '#project', '#business'] },
      { words: ['food', 'cooking', 'recipe'], hashtags: ['#food', '#cooking', '#recipe'] },
      { words: ['travel', 'trip', 'vacation'], hashtags: ['#travel', '#trip', '#adventure'] },
      { words: ['music', 'song'], hashtags: ['#music', '#song', '#audio'] },
      { words: ['game', 'gaming', 'fun'], hashtags: ['#gaming', '#fun', '#entertainment'] },
      { words: ['nature', 'outdoor'], hashtags: ['#nature', '#outdoor', '#landscape'] },
      { words: ['tech', 'coding', 'software'], hashtags: ['#tech', '#coding', '#programming'] }
    ];
    
    for (const pattern of contentPatterns) {
      const matchingWords = pattern.words.filter(word => lowerText.includes(word));
      if (matchingWords.length > 0) {
        for (const hashtag of pattern.hashtags) {
          suggestions.push({
            hashtag,
            confidence: Math.min(0.8, matchingWords.length * 0.3),
            source: 'content-analysis',
            description: `Detected from: "${matchingWords.join(', ')}"`
          });
        }
      }
    }
    
    // Time-based suggestions
    const now = new Date();
    const hour = now.getHours();
    if (hour >= 6 && hour <= 10) {
      suggestions.push({
        hashtag: '#morning',
        confidence: 0.6,
        source: 'trending',
        description: 'Current time of day'
      });
    } else if (hour >= 17 && hour <= 20) {
      suggestions.push({
        hashtag: '#evening',
        confidence: 0.6,
        source: 'trending',
        description: 'Current time of day'
      });
    }
    
    // File type suggestions
    if (context.fileType) {
      if (context.fileType.startsWith('image/')) {
        suggestions.push({
          hashtag: '#photo',
          confidence: 0.8,
          source: 'content-analysis',
          description: 'Image file detected'
        });
      }
    }
    
    return suggestions.slice(0, 6); // Top 6 suggestions
  }
}


// Main enhanced message input component
export const EnhancedMessageInput: React.FC<EnhancedMessageInputProps> = ({
  onSendMessage,
  onStopStreaming,
  onTextChange,
  onRetryMessage,
  onSwitchModel,
  placeholder = "Type a message...",
  disabled = false,
  theme = 'light',
  conversationId,
  isStreaming = false,
  initialText = '',
  availableModels = []
}) => {
  const [messageText, setMessageText] = useState(initialText);
  const [attachments, setAttachments] = useState<EnhancedAttachment[]>([]);

  // Log attachments whenever they change
  useEffect(() => {
    // Attachments state updated
  }, [attachments]);
  const [isUploading, setIsUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [llmError, setLlmError] = useState<LLMErrorContext | null>(null);
  const [lastFailedMessage, setLastFailedMessage] = useState<{ text: string; attachments: EnhancedAttachment[] } | null>(null);
  const [_hashtagSuggestions, setHashtagSuggestions] = useState<HashtagSuggestion[]>([]);
  const [_showSuggestions, setShowSuggestions] = useState(false);
  
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const subjectExtractor = new WebSubjectExtractor();
  const hashtagSuggester = new WebHashtagSuggester();

  // Auto-focus input when conversation changes
  useEffect(() => {
    if (textareaRef.current && !disabled) {
      textareaRef.current.focus();
    }
  }, [conversationId, disabled]);

  // Update message text when initialText changes
  useEffect(() => {
    if (initialText) {
      setMessageText(initialText);
      // Auto-resize textarea to fit content
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          const textarea = textareaRef.current;
          const currentHeight = textarea.offsetHeight;
          textarea.style.height = 'auto';
          const newHeight = textarea.scrollHeight;
          textarea.style.height = `${currentHeight}px`;
          requestAnimationFrame(() => {
            if (textareaRef.current) {
              textareaRef.current.style.height = `${newHeight}px`;
            }
          });
        }
      });
    }
  }, [initialText]);

  // Handle text input changes and hashtag detection
  const handleTextChange = useCallback(async (text: string) => {
    setMessageText(text);

    // Notify parent component of text change (for real-time proposals)
    if (onTextChange) {
      onTextChange(text);
    }

    // Auto-resize textarea without causing scroll jumps
    if (textareaRef.current) {
      const textarea = textareaRef.current;
      const currentHeight = textarea.offsetHeight;

      // Temporarily set height to auto to measure content
      const savedScrollTop = textarea.scrollTop;
      textarea.style.height = 'auto';
      const newHeight = textarea.scrollHeight;

      // Restore height immediately to prevent visual jump
      textarea.style.height = `${currentHeight}px`;

      // Then animate to new height
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.style.height = `${newHeight}px`;
          textareaRef.current.scrollTop = savedScrollTop;
        }
      });
    }
    
    // Check if user is typing a hashtag
    const hashtagMatch = text.match(/#[\w-]*$/);
    if (hashtagMatch) {
      const partialHashtag = hashtagMatch[0];
      
      if (partialHashtag.length > 1) {
        const suggestions = await hashtagSuggester.suggestHashtags(text, {});
        
        // Filter suggestions based on partial input
        const filteredSuggestions = suggestions.filter(s =>
          s.hashtag.toLowerCase().includes(partialHashtag.slice(1).toLowerCase())
        );
        
        setHashtagSuggestions(filteredSuggestions);
        setShowSuggestions(filteredSuggestions.length > 0);
      } else {
        setShowSuggestions(false);
      }
    } else {
      setShowSuggestions(false);
    }
  }, [hashtagSuggester, onTextChange]);
  
  
  // Handle file selection
  const handleFileSelection = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    
    setIsUploading(true);
    
    try {
      const newAttachments: EnhancedAttachment[] = [];
      
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        
        // Determine attachment type
        const attachmentType = file.type.startsWith('image/') ? 'image' :
                              file.type.startsWith('video/') ? 'video' :
                              file.type.startsWith('audio/') ? 'audio' : 'document';
        
        // Extract subjects from filename and type
        const extractedSubjects = subjectExtractor.extractSubjectsFromFile(file);
        
        // Generate thumbnail for images
        let thumbnail: string | undefined;
        if (attachmentType === 'image') {
          try {
            thumbnail = await generateImageThumbnail(file);
          } catch (err) {
            // Continue without thumbnail
          }
        }
        
        const attachment: EnhancedAttachment = {
          id: `${Date.now()}_${i}`,
          file,
          type: attachmentType,
          thumbnail,
          subjects: extractedSubjects,
          trustLevel: 3, // Default colleague level
          processing: false
        };
        
        newAttachments.push(attachment);
      }
      
      setAttachments(prev => [...prev, ...newAttachments]);
    } catch (error) {
      console.error('File processing failed:', error);
      alert('Failed to process selected files');
    } finally {
      setIsUploading(false);
    }
  }, [subjectExtractor]);
  
  // Generate image thumbnail
  const generateImageThumbnail = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const img = new Image();
      
      img.onload = () => {
        // Use larger size for better quality preview
        const maxWidth = 800;
        const maxHeight = 600;
        let { width, height } = img;
        
        // Calculate new dimensions maintaining aspect ratio
        const scale = Math.min(maxWidth / width, maxHeight / height, 1); // Don't upscale
        const newWidth = Math.floor(width * scale);
        const newHeight = Math.floor(height * scale);
        
        canvas.width = newWidth;
        canvas.height = newHeight;
        
        ctx?.drawImage(img, 0, 0, newWidth, newHeight);
        resolve(canvas.toDataURL('image/jpeg', 0.9)); // Higher quality
      };
      
      img.onerror = reject;
      img.src = URL.createObjectURL(file);
    });
  };
  
  // Handle drag and drop
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);
  
  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  }, []);
  
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    handleFileSelection(e.dataTransfer.files);
  }, [handleFileSelection]);
  
  // Remove attachment
  const removeAttachment = useCallback((attachmentId: string) => {
    setAttachments(prev => prev.filter(a => a.id !== attachmentId));
  }, []);
  
  
  // Send message
  const handleSend = useCallback(async () => {
    // Capture current state without clearing yet
    const textToSend = messageText;
    const attachmentsToSend = attachments;

    console.log('[EnhancedMessageInput] handleSend called, messageText:', textToSend, 'attachments:', attachmentsToSend.length);

    if (!textToSend.trim() && attachmentsToSend.length === 0) {
      console.log('[EnhancedMessageInput] Empty message, not sending');
      return;
    }

    try {
      console.log('[EnhancedMessageInput] Setting upload state and calling onSendMessage');
      setIsUploading(true);

      await onSendMessage(textToSend, attachmentsToSend);
      console.log('[EnhancedMessageInput] onSendMessage completed successfully');

      // Only clear after successful send
      setMessageText('');
      setAttachments([]);
      setShowSuggestions(false);

      // Reset textarea height smoothly and restore focus
      if (textareaRef.current) {
        const currentHeight = textareaRef.current.offsetHeight;
        textareaRef.current.style.height = `${currentHeight}px`;
        requestAnimationFrame(() => {
          if (textareaRef.current) {
            textareaRef.current.style.height = 'auto';
            textareaRef.current.focus();
          }
        });
      }
    } catch (error) {
      console.error('[EnhancedMessageInput] Send failed:', error);

      // Check if error has LLM error context
      if ((error as any).llmErrorContext) {
        const errorContext = (error as any).llmErrorContext as LLMErrorContext;
        setLlmError(errorContext);
        setLastFailedMessage({ text: textToSend, attachments: attachmentsToSend });
        console.log('[EnhancedMessageInput] LLM error detected:', errorContext.healthStatus, errorContext.isRetryable);
      } else {
        // Fallback for non-LLM errors
        alert('Failed to send message: ' + (error instanceof Error ? error.message : 'Unknown error'));
      }
    } finally {
      setIsUploading(false);
    }
  }, [messageText, attachments, onSendMessage])
  
  // Handle key down (onKeyPress is deprecated)
  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    // console.log('[EnhancedMessageInput] Key pressed:', e.key, 'shift:', e.shiftKey);
    if (e.key === 'Enter' && !e.shiftKey) {
      // console.log('[EnhancedMessageInput] Enter pressed without shift, calling handleSend');
      e.preventDefault();
      handleSend();
    }
  }, [handleSend]);
  
  const canSend = (messageText.trim().length > 0 || attachments.length > 0) && !isUploading;

  return (
    <div className={`enhanced-message-input ${theme} ${isDragOver ? 'drag-over' : ''}`}>
      {/* Error recovery UI */}
      {llmError && lastFailedMessage && (
        <LLMErrorRecovery
          errorContext={llmError}
          onRetry={() => {
            console.log('[EnhancedMessageInput] Retry requested');
            setLlmError(null);
            if (onRetryMessage) {
              onRetryMessage();
            } else {
              // Retry sending the same message
              onSendMessage(lastFailedMessage.text, lastFailedMessage.attachments)
                .then(() => {
                  setLastFailedMessage(null);
                  console.log('[EnhancedMessageInput] Retry succeeded');
                })
                .catch(err => {
                  console.error('[EnhancedMessageInput] Retry failed:', err);
                  // Error will be caught by handleSend's error handler
                });
            }
          }}
          onSwitchModel={(newModelId) => {
            console.log('[EnhancedMessageInput] Switch model requested:', newModelId);
            setLlmError(null);
            if (onSwitchModel) {
              onSwitchModel(newModelId);
            }
            // Optionally retry message with new model after a brief delay
            if (lastFailedMessage) {
              setTimeout(() => {
                onSendMessage(lastFailedMessage.text, lastFailedMessage.attachments)
                  .then(() => {
                    setLastFailedMessage(null);
                    console.log('[EnhancedMessageInput] Message sent with new model');
                  })
                  .catch(err => {
                    console.error('[EnhancedMessageInput] Send with new model failed:', err);
                  });
              }, 500);
            }
          }}
          onDismiss={() => {
            console.log('[EnhancedMessageInput] Error dismissed');
            setLlmError(null);
            setLastFailedMessage(null);
          }}
          availableModels={availableModels}
        />
      )}
      {/* Hashtag suggestions - DISABLED (unused feature, regression)
      <HashtagSuggestionsPanel
        suggestions={hashtagSuggestions}
        onSelectHashtag={selectHashtag}
        visible={showSuggestions}
      />
      */}

      {/* Attachment previews */}
      {attachments.length > 0 && (
        <div style={{
          padding: '20px',
          background: '#1a1a1a',
          borderBottom: '1px solid #333'
        }}>
          {attachments.map((attachment) => (
            <div key={attachment.id} style={{
              maxWidth: '600px',
              margin: '0 auto',
              textAlign: 'center'
            }}>
              {attachment.thumbnail && (
                <img 
                  src={attachment.thumbnail} 
                  alt={attachment.file.name}
                  style={{
                    maxWidth: '100%',
                    maxHeight: '400px',
                    borderRadius: '8px',
                    display: 'block',
                    margin: '0 auto 15px'
                  }}
                />
              )}
              <div style={{ 
                display: 'flex', 
                alignItems: 'center', 
                justifyContent: 'center',
                gap: '15px'
              }}>
                <div style={{ color: '#fff', fontSize: '16px' }}>
                  {attachment.file.name}
                </div>
                <button
                  onClick={() => removeAttachment(attachment.id)}
                  style={{
                    background: '#ff4444',
                    color: 'white',
                    border: 'none',
                    padding: '6px 12px',
                    borderRadius: '6px',
                    cursor: 'pointer',
                    fontSize: '14px'
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      
      {/* Input row */}
      <div 
        className="input-row"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* File upload button */}
        <button
          className="attach-button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || isUploading}
          title="Attach file"
        >
          📎
        </button>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleFileSelection(e.target.files);
            }
          }}
          accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt"
        />

        {/* Text input container with clear button */}
        <div className="relative flex-1">
          <textarea
            ref={textareaRef}
            className="message-textarea"
            value={messageText}
            onChange={(e) => handleTextChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            disabled={disabled || isUploading}
            rows={1}
          />
          {/* Clear button - integrated into the textarea */}
          {messageText && !disabled && !isUploading && (
            <button
              onClick={() => {
                setMessageText('');
                if (textareaRef.current) {
                  // Reset height smoothly without causing scroll jump
                  const currentHeight = textareaRef.current.offsetHeight;
                  textareaRef.current.style.height = `${currentHeight}px`;
                  requestAnimationFrame(() => {
                    if (textareaRef.current) {
                      textareaRef.current.style.height = 'auto';
                      textareaRef.current.focus();
                    }
                  });
                }
              }}
              className="clear-text-button"
              title="Clear text"
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round"/>
              </svg>
            </button>
          )}
        </div>

        {/* Send or Stop button */}
        {isStreaming ? (
          <button
            className="send-button stop-button"
            onClick={onStopStreaming}
            title="Stop streaming"
          >
            <svg className="radar-icon" width="16" height="16" viewBox="0 0 16 16" fill="none">
              {/* Outer circle */}
              <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.5" opacity="0.3"/>

              {/* Radar sweep shadow - fading trail */}
              <g className="radar-shadow">
                <path
                  d="M 8 8 L 8 2 A 6 6 0 0 1 14 8 Z"
                  fill="currentColor"
                  opacity="0.15"
                />
              </g>

              {/* Hour hand - rotating */}
              <g className="radar-hand">
                <line
                  x1="8"
                  y1="8"
                  x2="8"
                  y2="3"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <circle cx="8" cy="8" r="1.5" fill="currentColor"/>
              </g>
            </svg>
          </button>
        ) : (
          <button
            className={`send-button ${canSend ? 'active' : ''}`}
            onClick={handleSend}
            disabled={!canSend}
            title="Send message"
          >
            ➤
          </button>
        )}
      </div>
      
      {isDragOver && (
        <div className="drag-overlay">
          <div className="drag-message">Drop files here to attach</div>
        </div>
      )}
    </div>
  );
};
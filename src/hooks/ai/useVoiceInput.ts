import { useState, useCallback } from 'react';
import { useAudioRecorder, RecordingOptions } from 'expo-audio';
import * as FileSystem from 'expo-file-system';

interface UseVoiceInputOptions {
  onTranscriptionStart?: () => void;
  onTranscriptionComplete?: () => void;
  onError?: (error: Error) => void;
}

interface VoiceInputState {
  isRecording: boolean;
  isTranscribing: boolean;
  error: Error | null;
}

/**
 * Hook for voice input functionality.
 * Uses expo-audio (replacement for deprecated expo-av).
 * Currently only handles recording - transcription is temporarily disabled.
 */
export function useVoiceInput({
  onTranscriptionStart,
  onTranscriptionComplete,
  onError
}: UseVoiceInputOptions) {
  const [state, setState] = useState<VoiceInputState>({
    isRecording: false,
    isTranscribing: false,
    error: null
  });

  const audioRecorder = useAudioRecorder({
    android: {
      extension: '.m4a',
      outputFormat: 'mpeg4',
      audioEncoder: 'aac',
      sampleRate: 44100,
      numberOfChannels: 2,
      bitRate: 128000,
    },
    ios: {
      extension: '.m4a',
      outputFormat: 'mpeg4AAC',
      audioQuality: 'high',
      sampleRate: 44100,
      numberOfChannels: 2,
      bitRate: 128000,
      linearPCMBitDepth: 16,
      linearPCMIsBigEndian: false,
      linearPCMIsFloat: false,
    },
    web: {
      mimeType: 'audio/webm',
      bitsPerSecond: 128000,
    },
  } as RecordingOptions);

  // Placeholder for future transcription model initialization
  const initializeModel = useCallback(async () => {
    // No-op until new transcription solution is implemented
  }, []);

  // Start recording
  const startRecording = useCallback(async () => {
    try {
      await audioRecorder.record();
      setState(prev => ({ ...prev, isRecording: true, error: null }));
    } catch (error) {
      setState(prev => ({ ...prev, error: error as Error }));
      onError?.(error as Error);
    }
  }, [audioRecorder, onError]);

  // Stop recording
  const stopRecording = useCallback(async (): Promise<string> => {
    if (!audioRecorder.isRecording) return '';

    try {
      const uri = await audioRecorder.stop();
      setState(prev => ({ ...prev, isRecording: false }));

      if (!uri) throw new Error('No recording URI available');

      // Clean up the audio file
      await FileSystem.deleteAsync(uri);

      // Return placeholder message since transcription is disabled
      onTranscriptionComplete?.();
      return '[Voice transcription temporarily unavailable]';
    } catch (error) {
      setState(prev => ({
        ...prev,
        isRecording: false,
        isTranscribing: false,
        error: error as Error
      }));
      onError?.(error as Error);
      return '';
    }
  }, [audioRecorder, onTranscriptionComplete, onError]);

  // Cleanup
  const cleanup = useCallback(async () => {
    if (audioRecorder.isRecording) {
      await audioRecorder.stop();
    }
    setState({
      isRecording: false,
      isTranscribing: false,
      error: null
    });
  }, [audioRecorder]);

  return {
    state,
    startRecording,
    stopRecording,
    initializeModel,
    cleanup
  };
} 
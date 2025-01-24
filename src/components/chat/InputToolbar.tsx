import React, { useState, useRef, useCallback } from 'react';
import { View, TextInput, StyleSheet, Keyboard, Platform } from 'react-native';
import { IconButton, Surface, useTheme } from 'react-native-paper';
import * as Haptics from 'expo-haptics';

export interface InputToolbarProps {
  /**
   * Callback when a message is sent
   */
  onSend: (message: string) => void;
  
  /**
   * Whether the LLM is currently processing
   */
  isProcessing?: boolean;
  
  /**
   * Placeholder text for the input
   */
  placeholder?: string;
}

export function InputToolbar({ 
  onSend, 
  isProcessing = false,
  placeholder = 'Type a message...'
}: InputToolbarProps) {
  const theme = useTheme();
  const [message, setMessage] = useState('');
  const inputRef = useRef<TextInput>(null);
  
  const handleSend = useCallback(() => {
    if (message.trim() && !isProcessing) {
      Haptics.selectionAsync(); // Light haptic feedback
      onSend(message.trim());
      setMessage('');
      Keyboard.dismiss();
    }
  }, [message, isProcessing, onSend]);

  return (
    <Surface
      style={[
        styles.container,
        { backgroundColor: theme.colors.surface }
      ]}
      elevation={1}
    >
      <View style={[
        styles.inputContainer,
        { backgroundColor: theme.colors.surfaceVariant }
      ]}>
        <TextInput
          ref={inputRef}
          style={[
            styles.input,
            { color: theme.colors.onSurface }
          ]}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.onSurfaceVariant}
          value={message}
          onChangeText={setMessage}
          multiline
          maxLength={2000}
          autoCorrect={true}
          autoCapitalize="sentences"
          editable={!isProcessing}
          returnKeyType="send"
          onSubmitEditing={handleSend}
          blurOnSubmit={false}
        />
      </View>
      <IconButton
        icon={isProcessing ? 'dots-horizontal' : 'send'}
        mode="contained"
        size={24}
        onPress={handleSend}
        disabled={!message.trim() || isProcessing}
        style={styles.sendButton}
      />
    </Surface>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0,0,0,0.1)',
    ...Platform.select({
      ios: {
        paddingBottom: 24, // Account for iOS home indicator
      },
    }),
  },
  inputContainer: {
    flex: 1,
    marginRight: 8,
    borderRadius: 20,
    paddingHorizontal: 4,
  },
  input: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxHeight: 100,
    fontSize: 16,
  },
  sendButton: {
    margin: 0,
    marginBottom: 4,
  },
}); 
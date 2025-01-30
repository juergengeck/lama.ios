import React, { useState, useRef, useCallback } from 'react';
import { View, TextInput, StyleSheet, Keyboard, Platform } from 'react-native';
import { IconButton, useTheme } from 'react-native-paper';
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
      Haptics.selectionAsync();
      onSend(message.trim());
      setMessage('');
      Keyboard.dismiss();
    }
  }, [message, isProcessing, onSend]);

  const styles = StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 8,
      paddingTop: 8,
      paddingBottom: Platform.OS === 'ios' ? 28 : 8,
      backgroundColor: theme.colors.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.outline,
    },
    inputContainer: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.surface,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.outline,
      borderRadius: 12,
      paddingHorizontal: 12,
      minHeight: 40,
      maxHeight: 120,
    },
    input: {
      flex: 1,
      fontSize: 16,
      lineHeight: 20,
      paddingVertical: 8,
      color: theme.colors.onSurface,
    },
    sendButton: {
      margin: 0,
      marginLeft: 4,
      backgroundColor: theme.colors.primary,
      width: 32,
      height: 32,
      borderRadius: 16,
    }
  });

  return (
    <View style={styles.container}>
      <View style={styles.inputContainer}>
        <TextInput
          ref={inputRef}
          style={styles.input}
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
        <IconButton
          icon={isProcessing ? 'dots-horizontal' : 'send'}
          mode="contained"
          size={18}
          onPress={handleSend}
          disabled={!message.trim() || isProcessing}
          style={styles.sendButton}
        />
      </View>
    </View>
  );
} 
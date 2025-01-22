/**
 * Default attachment view renderers
 */

import React from 'react';
import { Image, StyleSheet } from 'react-native';
import { Button, Text } from 'react-native-paper';
import type { AttachmentViewFactoryEntry } from '../types/chat';

/**
 * Default attachment view factories
 */
export const defaultAttachmentViewFactoryEntries: AttachmentViewFactoryEntry[] = [
  // Image attachments
  {
    type: 'image',
    createView: (attachment) => {
      if (!attachment.url) return null;
      
      return (
        <Image
          key={attachment.hash}
          source={{ uri: attachment.url }}
          style={styles.image}
          resizeMode="contain"
        />
      );
    }
  },
  
  // File attachments
  {
    type: 'file',
    createView: (attachment) => {
      if (!attachment.url || !attachment.name) return null;
      
      return (
        <Button
          key={attachment.hash}
          mode="outlined"
          icon="file"
          onPress={() => {
            // Handle file download
          }}
          style={styles.file}
        >
          {attachment.name}
        </Button>
      );
    }
  },
  
  // Text attachments
  {
    type: 'text',
    createView: (attachment) => {
      if (!attachment.content) return null;
      
      return (
        <Text
          key={attachment.hash}
          style={styles.text}
        >
          {attachment.content}
        </Text>
      );
    }
  }
];

const styles = StyleSheet.create({
  image: {
    width: '100%',
    height: 200,
    borderRadius: 8,
  },
  file: {
    marginVertical: 4,
  },
  text: {
    marginVertical: 4,
  },
}); 
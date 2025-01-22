/**
 * Default attachment view renderers
 */

import React from 'react';
import { Image, StyleSheet, Linking } from 'react-native';
import { Button, Text } from 'react-native-paper';
import type { AttachmentViewFactoryEntry } from '../types/chat';

/**
 * Default attachment view factories
 */
export const defaultAttachmentViewFactoryEntries: AttachmentViewFactoryEntry[] = [
  // Image attachments
  {
    type: 'image',
    createView: (attachment: { url: string; hash: string }) => {
      if (!attachment.url) return null;
      
      return React.createElement(Image, {
        key: attachment.hash,
        source: { uri: attachment.url },
        style: styles.image,
        resizeMode: "contain"
      });
    }
  },
  
  // File attachments
  {
    type: 'file',
    createView: (attachment: { url: string; name: string; hash: string }) => {
      if (!attachment.url || !attachment.name) return null;
      
      return React.createElement(Button, {
        key: attachment.hash,
        mode: "outlined",
        icon: "file",
        onPress: () => Linking.openURL(attachment.url),
        style: styles.file,
        children: attachment.name
      });
    }
  },
  
  // Text attachments
  {
    type: 'text',
    createView: (attachment: { content: string; hash: string }) => {
      if (!attachment.content) return null;
      
      return React.createElement(Text, {
        key: attachment.hash,
        style: styles.text,
        children: attachment.content
      });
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
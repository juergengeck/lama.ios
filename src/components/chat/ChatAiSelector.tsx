/**
 * ChatAiSelector Component
 * 
 * Mobile version of one.leute's ChatAiSelector component.
 * Uses react-native-paper components and expo's image picker.
 */

import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { IconButton, Menu } from 'react-native-paper';
import * as ImagePicker from 'expo-image-picker';
import type { AiResult } from '@src/types/ai';

export interface Props {
  /**
   * Whether the component is in a loading state
   */
  loading: boolean;
  
  /**
   * Callback when image selection is complete
   */
  onImageSelected: (files: { uri: string, type: string, name: string }[]) => Promise<void>;

  /**
   * Callback when AI generates a result
   */
  onAiResult: (result: AiResult) => Promise<void>;
}

export default function ChatAiSelector({ loading, onImageSelected, onAiResult }: Props) {
  const [menuVisible, setMenuVisible] = useState(false);
  const [permission, requestPermission] = ImagePicker.useCameraPermissions();

  const openMenu = () => setMenuVisible(true);
  const closeMenu = () => setMenuVisible(false);

  const handleImagePick = async () => {
    closeMenu();
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
    });

    if (!result.canceled && result.assets) {
      const files = result.assets.map(asset => ({
        uri: asset.uri,
        type: 'image/jpeg',
        name: asset.fileName || 'image.jpg'
      }));
      onImageSelected(files);
    }
  };

  const handleCameraCapture = async () => {
    closeMenu();
    if (!permission?.granted) {
      const status = await requestPermission();
      if (!status.granted) return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
    });

    if (!result.canceled && result.assets) {
      const files = result.assets.map(asset => ({
        uri: asset.uri,
        type: 'image/jpeg',
        name: asset.fileName || 'camera.jpg'
      }));
      onImageSelected(files);
    }
  };

  return (
    <View style={styles.container}>
      <Menu
        visible={menuVisible}
        onDismiss={closeMenu}
        anchor={
          <IconButton
            icon="robot"
            size={24}
            onPress={openMenu}
            disabled={loading}
          />
        }
      >
        <Menu.Item
          leadingIcon="image"
          onPress={handleImagePick}
          title="Analyze Image"
        />
        <Menu.Item
          leadingIcon="camera"
          onPress={handleCameraCapture}
          title="Take & Analyze Photo"
        />
      </Menu>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 4,
  },
}); 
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

export interface AiResult {
  files: string[];
  text?: string;
}

interface Props {
  /**
   * Whether the component is in a loading state
   */
  loading: boolean;
  
  /**
   * Callback when image selection is complete
   */
  onImageSelected: (result: AiResult) => void;
}

export default function ChatAiSelector({ loading, onImageSelected }: Props) {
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
      onImageSelected({
        files: [result.assets[0].uri]
      });
    }
  };

  const handleCameraPress = async () => {
    closeMenu();
    if (!permission?.granted) {
      const { granted } = await requestPermission();
      if (!granted) {
        return;
      }
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
    });

    if (!result.canceled && result.assets) {
      onImageSelected({
        files: [result.assets[0].uri]
      });
    }
  };

  return (
    <View style={styles.container}>
      <Menu
        visible={menuVisible}
        onDismiss={closeMenu}
        anchor={
          <IconButton
            icon="image-plus"
            onPress={openMenu}
          />
        }
      >
        <Menu.Item
          onPress={handleImagePick}
          title="Choose Image"
          leadingIcon="image"
        />
        <Menu.Item
          onPress={handleCameraPress}
          title="Take Photo"
          leadingIcon="camera"
        />
      </Menu>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  camera: {
    width: '100%',
    aspectRatio: 4/3,
  },
}); 
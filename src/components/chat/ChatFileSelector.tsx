/**
 * ChatFileSelector Component
 * 
 * Mobile version of one.leute's ChatFileSelector component.
 * Uses react-native-paper components and expo's document/image pickers.
 */

import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { IconButton, Menu } from 'react-native-paper';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';

interface Props {
  onFilesSelected: (files: File[]) => void;
}

export default function ChatFileSelector({ onFilesSelected }: Props) {
  const [menuVisible, setMenuVisible] = useState(false);
  const [permission, requestPermission] = ImagePicker.useCameraPermissions();

  const openMenu = () => setMenuVisible(true);
  const closeMenu = () => setMenuVisible(false);

  const handleImagePick = async () => {
    closeMenu();
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
    });

    if (!result.canceled && result.assets) {
      const files = await Promise.all(
        result.assets.map(async (asset) => {
          const response = await fetch(asset.uri);
          const blob = await response.blob();
          return new File([blob], asset.fileName || 'image.jpg', {
            type: 'image/jpeg',
          });
        })
      );
      onFilesSelected(files);
    }
  };

  const handleDocumentPick = async () => {
    closeMenu();
    const result = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      multiple: true,
    });

    if (!result.canceled && result.assets) {
      const files = await Promise.all(
        result.assets.map(async (asset) => {
          const response = await fetch(asset.uri);
          const blob = await response.blob();
          return new File([blob], asset.name, {
            type: asset.mimeType || 'application/octet-stream',
          });
        })
      );
      onFilesSelected(files);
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
      const files = await Promise.all(
        result.assets.map(async (asset) => {
          const response = await fetch(asset.uri);
          const blob = await response.blob();
          return new File([blob], 'photo.jpg', {
            type: 'image/jpeg',
          });
        })
      );
      onFilesSelected(files);
    }
  };

  return (
    <View>
      <Menu
        visible={menuVisible}
        onDismiss={closeMenu}
        anchor={
          <IconButton
            icon="paperclip"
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
          onPress={handleDocumentPick}
          title="Choose File"
          leadingIcon="file"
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
  modalContainer: {
    flex: 1,
    margin: 0,
  },
  camera: {
    flex: 1,
  },
  buttonContainer: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-end',
    marginBottom: 20,
  },
}); 
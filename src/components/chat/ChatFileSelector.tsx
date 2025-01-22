/**
 * ChatFileSelector Component
 * 
 * Mobile version of one.leute's ChatFileSelector component.
 * Uses react-native-paper components and expo's document/image pickers.
 */

import React, { useState, useRef } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { IconButton, Menu, Portal, Dialog, Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Camera, CameraType } from 'expo-camera';

interface CallbackFunction {
  (files: Array<File>, image?: boolean): void | Promise<void>;
}

interface ChatFileSelectorProps {
  /**
   * Whether the component is in a loading state
   */
  loading: boolean;
  
  /**
   * Callback when files are selected
   */
  onFileChange: CallbackFunction;
}

export function ChatFileSelector({ loading, onFileChange }: ChatFileSelectorProps) {
  const { t } = useTranslation();
  const [menuVisible, setMenuVisible] = useState(false);
  const [cameraVisible, setCameraVisible] = useState(false);
  const [permission, requestPermission] = Camera.useCameraPermissions();
  const cameraRef = useRef<Camera>(null);

  const openMenu = () => setMenuVisible(true);
  const closeMenu = () => setMenuVisible(false);

  const handleImagePicker = async () => {
    closeMenu();
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsMultipleSelection: true,
        quality: 1,
      });

      if (!result.canceled && result.assets.length > 0) {
        // Convert ImagePicker assets to File objects
        const files = await Promise.all(result.assets.map(async (asset) => {
          const response = await fetch(asset.uri);
          const blob = await response.blob();
          return new File([blob], asset.fileName || 'image.jpg', {
            type: asset.mimeType || 'image/jpeg',
          });
        }));
        
        await onFileChange(files, true);
      }
    } catch (error) {
      console.error('Error picking images:', error);
    }
  };

  const handleDocumentPicker = async () => {
    closeMenu();
    try {
      const result = await DocumentPicker.getDocumentAsync({
        multiple: true,
      });

      if (!result.canceled && result.assets.length > 0) {
        // Convert DocumentPicker assets to File objects
        const files = await Promise.all(result.assets.map(async (asset) => {
          const response = await fetch(asset.uri);
          const blob = await response.blob();
          return new File([blob], asset.name, {
            type: asset.mimeType,
          });
        }));
        
        await onFileChange(files, false);
      }
    } catch (error) {
      console.error('Error picking documents:', error);
    }
  };

  const handleCamera = async () => {
    closeMenu();
    
    if (!permission?.granted) {
      const newPermission = await requestPermission();
      if (!newPermission.granted) return;
    }
    
    setCameraVisible(true);
  };

  const handleCameraCapture = async () => {
    if (!cameraRef.current) return;
    
    try {
      const photo = await cameraRef.current.takePictureAsync();
      setCameraVisible(false);
      
      const response = await fetch(photo.uri);
      const blob = await response.blob();
      const file = new File([blob], 'photo.jpg', {
        type: 'image/jpeg',
      });
      
      await onFileChange([file], true);
    } catch (error) {
      console.error('Error taking photo:', error);
      setCameraVisible(false);
    }
  };

  return (
    <View style={styles.container}>
      <Menu
        visible={menuVisible}
        onDismiss={closeMenu}
        anchor={
          <IconButton
            icon="paperclip"
            size={24}
            disabled={loading}
            onPress={Platform.OS === 'ios' ? handleImagePicker : openMenu}
          />
        }
      >
        <Menu.Item
          leadingIcon="image"
          onPress={handleImagePicker}
          title={t('chat.selectImages')}
        />
        <Menu.Item
          leadingIcon="file"
          onPress={handleDocumentPicker}
          title={t('chat.selectFiles')}
        />
        <Menu.Item
          leadingIcon="camera"
          onPress={handleCamera}
          title={t('chat.takePhoto')}
        />
      </Menu>

      <Portal>
        <Dialog 
          visible={cameraVisible} 
          onDismiss={() => setCameraVisible(false)}
          style={styles.cameraDialog}
        >
          <Dialog.Content>
            <Camera
              ref={cameraRef}
              style={styles.camera}
              type={CameraType.back}
            />
            <View style={styles.cameraControls}>
              <Button onPress={handleCameraCapture}>
                {t('chat.takePhoto')}
              </Button>
            </View>
          </Dialog.Content>
        </Dialog>
      </Portal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cameraDialog: {
    maxWidth: '100%',
    width: '100%',
    margin: 0,
  },
  camera: {
    width: '100%',
    aspectRatio: 4/3,
  },
  cameraControls: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 16,
  },
}); 
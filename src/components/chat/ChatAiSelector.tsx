/**
 * ChatAiSelector Component
 * 
 * Mobile version of one.leute's ChatAiSelector component.
 * Uses react-native-paper components and expo's image picker.
 */

import React, { useState } from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { IconButton, Menu, Portal, Dialog, Button } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import { Camera } from 'expo-camera';
import { detectFaces } from '@src/utils/ai';
import { drawBoundingBoxes } from '@src/utils/image';

export enum AiAlgorithm {
  FACE_DETECTOR = 'FACE_DETECTOR',
}

export interface AiResult {
  algorithm: AiAlgorithm;
  files: File[];
  text: string;
}

interface ChatAiSelectorProps {
  /**
   * Whether the component is in a loading state
   */
  loading: boolean;
  
  /**
   * Callback when AI processing is complete
   */
  onAiResult: (result: AiResult) => void;
}

export function ChatAiSelector({ loading, onAiResult }: ChatAiSelectorProps) {
  const { t } = useTranslation();
  const [menuVisible, setMenuVisible] = useState(false);
  const [cameraVisible, setCameraVisible] = useState(false);
  const [cameraPermission, requestCameraPermission] = Camera.useCameraPermissions();

  const openMenu = () => setMenuVisible(true);
  const closeMenu = () => setMenuVisible(false);

  const handleImage = async (uri: string) => {
    try {
      // Load image and detect faces
      const response = await fetch(uri);
      const blob = await response.blob();
      const originalFile = new File([blob], 'image.jpg', { type: 'image/jpeg' });
      
      const image = await createImageBitmap(blob);
      const facePredictions = await detectFaces(image);
      
      let text: string;
      let files: File[];
      
      if (facePredictions.length > 0) {
        text = `${facePredictions.length} faces detected`;
        
        // Create canvas and draw bounding boxes
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(image, 0, 0);
          drawBoundingBoxes(canvas, facePredictions);
          
          // Convert canvas to file
          const markedBlob = await new Promise<Blob>((resolve) => {
            canvas.toBlob((blob) => resolve(blob!), 'image/jpeg');
          });
          
          const markedFile = new File([markedBlob], 'with_faces.jpg', { type: 'image/jpeg' });
          files = [originalFile, markedFile];
        } else {
          text = 'Error processing image';
          files = [originalFile];
        }
      } else {
        text = 'No faces detected';
        files = [originalFile];
      }
      
      onAiResult({
        algorithm: AiAlgorithm.FACE_DETECTOR,
        files,
        text,
      });
    } catch (error) {
      console.error('Error processing image:', error);
    }
  };

  const handleImagePicker = async () => {
    closeMenu();
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 1,
      });

      if (!result.canceled && result.assets[0]) {
        await handleImage(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Error picking image:', error);
    }
  };

  const handleCamera = async () => {
    closeMenu();
    
    if (!cameraPermission?.granted) {
      const permission = await requestCameraPermission();
      if (!permission.granted) return;
    }
    
    setCameraVisible(true);
  };

  const handleCameraCapture = async (photo: { uri: string }) => {
    setCameraVisible(false);
    await handleImage(photo.uri);
  };

  return (
    <View style={styles.container}>
      <Menu
        visible={menuVisible}
        onDismiss={closeMenu}
        anchor={
          <IconButton
            icon="account-tree"
            size={24}
            disabled={loading}
            onPress={Platform.OS === 'ios' ? handleImagePicker : openMenu}
          />
        }
      >
        <Menu.Item
          leadingIcon="image"
          onPress={handleImagePicker}
          title={t('chat.selectImageForFaces')}
        />
        <Menu.Item
          leadingIcon="camera"
          onPress={handleCamera}
          title={t('chat.takePhotoForFaces')}
        />
      </Menu>

      <Portal>
        <Dialog visible={cameraVisible} onDismiss={() => setCameraVisible(false)}>
          <Dialog.Content>
            <Camera
              style={styles.camera}
              type={Camera.Constants.Type.back}
              onPictureTaken={handleCameraCapture}
            />
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setCameraVisible(false)}>
              {t('common.cancel')}
            </Button>
          </Dialog.Actions>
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
  camera: {
    width: '100%',
    aspectRatio: 4/3,
  },
}); 
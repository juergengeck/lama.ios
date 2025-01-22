import React from 'react';
import { View, StyleSheet, Image, TouchableOpacity } from 'react-native';
import { Text, TextInput, Button, RadioButton } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { Instance } from '@refinio/one.core/lib/recipes';

export default function EditProfileScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const { instance } = useInstance();
  const [name, setName] = React.useState<string>('');
  const [avatar, setAvatar] = React.useState<string | null>(null);
  const [selectedRole, setSelectedRole] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);

  React.useEffect(() => {
    loadAvailableRoles();
  }, []);

  const loadAvailableRoles = async () => {
    if (!instance) return;
    
    try {
      // TODO: Load role certificates from instance
      // This will be implemented once we have access to the correct API
    } catch (error) {
      console.error('Failed to load roles:', error);
    }
  };

  const handlePickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });

    if (!result.canceled) {
      setAvatar(result.assets[0].uri);
    }
  };

  const handleSave = async () => {
    if (!instance) return;
    
    setIsLoading(true);
    try {
      // TODO: Implement save functionality using instance
      // This should update the user's name and selected role
      
      router.back();
    } catch (error) {
      console.error('Failed to save profile:', error);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Avatar Section */}
      <View style={styles.avatarSection}>
        <TouchableOpacity onPress={handlePickImage} style={styles.avatarContainer}>
          {avatar ? (
            <Image source={{ uri: avatar }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <MaterialCommunityIcons name="account" size={40} color="#666" />
            </View>
          )}
          <View style={styles.editIconContainer}>
            <MaterialCommunityIcons name="pencil" size={16} color="#fff" />
          </View>
        </TouchableOpacity>
      </View>

      {/* Name Input */}
      <View style={styles.section}>
        <Text variant="titleMedium" style={styles.sectionTitle}>
          {t('profile.name')}
        </Text>
        <TextInput
          mode="outlined"
          value={name}
          onChangeText={setName}
          placeholder={t('profile.enterName')}
        />
      </View>

      {/* Role Selection */}
      <View style={styles.section}>
        <Text variant="titleMedium" style={styles.sectionTitle}>
          {t('profile.role')}
        </Text>
        <Text style={styles.roleLabel}>
          {t('profile.rolesComingSoon')}
        </Text>
      </View>

      {/* Save Button */}
      <Button
        mode="contained"
        onPress={handleSave}
        loading={isLoading}
        disabled={isLoading || !name}
        style={styles.saveButton}
      >
        {t('common.save')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 16,
  },
  avatarSection: {
    alignItems: 'center',
    marginVertical: 24,
  },
  avatarContainer: {
    position: 'relative',
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  avatarPlaceholder: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  editIconContainer: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    backgroundColor: '#666',
    borderRadius: 12,
    padding: 4,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    marginBottom: 8,
    color: '#333',
  },
  roleLabel: {
    fontSize: 16,
    color: '#666',
    fontStyle: 'italic',
  },
  saveButton: {
    marginTop: 16,
  },
}); 
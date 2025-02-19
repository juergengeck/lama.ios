import React, { useState, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { TextInput, Button, Text, useTheme } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app/useInstance';
import { Namespaces } from '@src/i18n/namespaces';

export default function EditProfileScreen() {
  const router = useRouter();
  const { t } = useTranslation(Namespaces.PROFILE);
  const theme = useTheme();
  const { instance } = useInstance();
  const [name, setName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load current profile data
  useEffect(() => {
    const loadProfile = async () => {
      if (!instance?.leuteModel) return;
      
      try {
        const me = await instance.leuteModel.me();
        const profile = await me.mainProfile();
        const status = await profile.getStatus();
        
        setName(status?.value || '');
      } catch (err) {
        console.error('[EditProfile] Failed to load profile:', err);
        setError(t('errors.loadFailed'));
      }
    };

    loadProfile();
  }, [instance, t]);

  const handleSave = async () => {
    if (!instance?.leuteModel) return;
    
    setIsLoading(true);
    setError(null);
    
    try {
        const me = await instance.leuteModel.me();
        const profile = await me.mainProfile();
        
        // Update profile status with new name
        await profile.setStatus(name, 'app');
        await profile.saveAndLoad();

        router.back();
    } catch (err) {
        setError(err instanceof Error ? err.message : t('errors.saveFailed'));
        console.error('[EditProfile] Failed to save profile:', err);
    } finally {
        setIsLoading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {error && (
        <Text style={[styles.error, { color: theme.colors.error }]}>
          {error}
        </Text>
      )}

      <TextInput
        label={t('edit.name.label')}
        placeholder={t('edit.name.placeholder')}
        value={name}
        onChangeText={setName}
        mode="outlined"
        style={styles.input}
      />

      <View style={styles.buttonContainer}>
        <Button
          mode="contained"
          onPress={handleSave}
          loading={isLoading}
          disabled={isLoading}
          style={styles.button}
        >
          {t('actions.save')}
        </Button>
        
        <Button
          mode="outlined"
          onPress={() => router.back()}
          disabled={isLoading}
          style={styles.button}
        >
          {t('actions.cancel')}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  input: {
    marginBottom: 16,
  },
  buttonContainer: {
    gap: 8,
  },
  button: {
    marginBottom: 8,
  },
  error: {
    marginBottom: 16,
    textAlign: 'center',
  },
}); 
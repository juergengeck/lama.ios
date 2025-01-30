import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { TextInput, Button, useTheme } from 'react-native-paper';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app';
import { Namespaces } from '@src/i18n/namespaces';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';

export default function NewContactScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation(Namespaces.CONTACTS);
  const { instance } = useInstance();
  const [identifier, setIdentifier] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleAddContact = async () => {
    if (!identifier.trim() || !instance?.leuteModel) return;

    setIsLoading(true);
    try {
      const someoneId = identifier.trim() as SHA256IdHash<Someone>;
      await instance.leuteModel.addSomeoneElse(someoneId);
      router.back();
    } catch (error) {
      console.error('Failed to add contact:', error);
      // TODO: Show error notification
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Stack.Screen
        options={{
          title: t('new.title'),
          headerBackTitle: t('common:actions.back'),
        }}
      />

      <View style={styles.content}>
        <TextInput
          mode="outlined"
          label={t('new.identifier')}
          value={identifier}
          onChangeText={setIdentifier}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect={false}
          disabled={isLoading}
        />

        <Button
          mode="contained"
          onPress={handleAddContact}
          loading={isLoading}
          disabled={!identifier.trim() || isLoading}
          style={styles.button}
        >
          {t('new.add')}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  button: {
    marginTop: 8,
  },
}); 
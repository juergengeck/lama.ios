import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme, Text, TextInput, Button, IconButton } from 'react-native-paper';
import { useRouter, Stack } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';

export default function NewTopicScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { instance } = useInstance();
  const { t } = useTranslation(Namespaces.MESSAGES);
  const [name, setName] = React.useState('');
  const [isCreating, setIsCreating] = React.useState(false);

  const handleCreate = async () => {
    if (!name.trim() || !instance?.topicModel) return;

    setIsCreating(true);
    try {
      const topic = await instance.topicModel.createGroupTopic(name.trim());
      router.push(`/(screens)/topics/${topic.id}`);
    } catch (error) {
      console.error('Failed to create topic:', error);
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Stack.Screen
        options={{
          title: t('topics.new'),
          headerLeft: () => (
            <IconButton
              icon="arrow-left"
              onPress={() => router.back()}
            />
          ),
        }}
      />

      <View style={styles.content}>
        <Text variant="titleMedium" style={styles.label}>
          {t('topics.name')}
        </Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={t('topics.namePlaceholder')}
          style={styles.input}
        />
        <Button
          mode="contained"
          onPress={handleCreate}
          loading={isCreating}
          disabled={!name.trim() || isCreating}
          style={styles.button}
        >
          {t('topics.create')}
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
  },
  label: {
    marginBottom: 8,
  },
  input: {
    marginBottom: 16,
  },
  button: {
    marginTop: 8,
  },
}); 
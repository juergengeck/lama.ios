import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme, Text, List, FAB } from 'react-native-paper';
import { useRouter, Stack } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';

export default function MessagesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { instance } = useInstance();
  const { t } = useTranslation(Namespaces.MESSAGES);

  const handleAddTopic = () => {
    router.push('/(screens)/topics/new');
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Stack.Screen 
        options={{
          title: t('title'),
          headerShadowVisible: false,
        }}
      />
      
      <View style={styles.content}>
        <List.Section>
          <List.Subheader>{t('topics.title')}</List.Subheader>
          <View style={styles.emptyContainer}>
            <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
              {t('topics.empty')}
            </Text>
          </View>
        </List.Section>
      </View>

      <FAB
        icon="plus"
        label={t('topics.add')}
        onPress={handleAddTopic}
        style={[styles.fab, { backgroundColor: theme.colors.primary }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  emptyContainer: {
    padding: 16,
    alignItems: 'center',
  },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
  },
}); 
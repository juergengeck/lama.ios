import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme, Text, List, FAB, ActivityIndicator, TouchableRipple } from 'react-native-paper';
import { useRouter, Stack } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import { useTopics } from '@src/hooks/chat/topicHooks';

export default function MessagesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { instance, isAuthenticated } = useInstance();
  const { t } = useTranslation(Namespaces.MESSAGES);
  const [isLoading, setIsLoading] = React.useState(true);

  // Get topics with last messages and participant counts
  const topics = useTopics(instance?.topicModel, instance?.channelManager);

  React.useEffect(() => {
    if (isAuthenticated && instance?.topicModel) {
      setIsLoading(false);
    }
  }, [instance?.topicModel, isAuthenticated]);

  const handleAddTopic = () => {
    router.push('/(screens)/topics/new');
  };

  const handleTopicPress = (topicId: string) => {
    router.push(`/(screens)/topics/${topicId}`);
  };

  if (!isAuthenticated) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Text>{t('error.unauthorized')}</Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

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
          {topics.length > 0 ? (
            topics.map(topic => (
              <TouchableRipple
                key={topic.id}
                onPress={() => handleTopicPress(topic.id)}
              >
                <List.Item
                  title={topic.name}
                  description={topic.lastMessage}
                  right={() => (
                    <Text style={{ color: theme.colors.onSurfaceVariant }}>
                      {t('topics.participantCount', { count: topic.participantCount })}
                    </Text>
                  )}
                />
              </TouchableRipple>
            ))
          ) : (
            <View style={styles.emptyContainer}>
              <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                {t('topics.empty')}
              </Text>
            </View>
          )}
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
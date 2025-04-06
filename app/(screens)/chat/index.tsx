import React from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { Text, FAB, useTheme, TouchableRipple, Button } from 'react-native-paper';
import { useRouter, Stack } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTopics } from '@src/hooks/chat/topicHooks';
import { LoadingSpinner } from '@src/components/LoadingSpinner';

export default function ChatList() {
  const { instance, isAuthenticated } = useInstance();
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const router = useRouter();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const theme = useTheme();

  // Use the useTopics hook to get topics with last messages and participant counts
  const topics = useTopics(instance?.topicModel, instance?.channelManager);

  React.useEffect(() => {
    if (isAuthenticated && instance?.topicModel) {
      setIsLoading(false);
    }
  }, [instance?.topicModel, isAuthenticated]);

  if (!isAuthenticated) {
    return (
      <View style={styles.container}>
        <Text>{t('common.errors.unauthorized')}</Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={styles.container}>
        <Stack.Screen 
          options={{
            title: t('chat.title', { defaultValue: 'Chat' }),
            headerLeft: () => (
              <Button 
                icon="arrow-left" 
                onPress={() => router.push('/(tabs)')} 
                mode="text" 
                compact
              >
                Back
              </Button>
            ),
          }}
        />
        <LoadingSpinner
          message={t('chat.loading.title', { defaultValue: 'Loading Chat' })}
          subtitle={t('chat.loading.topics', { defaultValue: 'Getting your conversations...' })}
          size="large"
        />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>{error}</Text>
      </View>
    );
  }

  const renderItem = ({ item }: { item: any }) => (
    <TouchableRipple
      onPress={() => router.push(`/chat/${item.id}`)}
      style={styles.topicItem}
    >
      <View>
        <Text style={styles.topicName}>{item.name}</Text>
        {item.lastMessage && (
          <Text style={styles.lastMessage} numberOfLines={1}>
            {item.lastMessage}
          </Text>
        )}
        <Text style={styles.participantCount}>
          {t('chat.participantCount', { count: item.participantCount })}
        </Text>
      </View>
    </TouchableRipple>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <FlatList
        data={topics}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={() => (
          <View style={styles.emptyContainer}>
            <Text>{t('chat.noTopics')}</Text>
          </View>
        )}
      />
      <FAB
        icon="plus"
        onPress={() => router.push('/chat/new')}
        style={[styles.fab, { bottom: bottom + 16 }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContent: {
    flexGrow: 1,
    padding: 16,
  },
  topicItem: {
    padding: 16,
    borderRadius: 8,
    marginBottom: 8,
    backgroundColor: '#fff',
  },
  topicName: {
    fontSize: 16,
    fontWeight: '600',
    marginBottom: 4,
  },
  lastMessage: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  participantCount: {
    fontSize: 12,
    color: '#666',
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  errorText: {
    color: '#d32f2f',
    textAlign: 'center',
  },
  fab: {
    position: 'absolute',
    right: 16,
    backgroundColor: '#2196F3',
  },
}); 
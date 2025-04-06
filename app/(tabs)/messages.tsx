import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useTheme, Text, List, FAB, TouchableRipple, Menu, Button } from 'react-native-paper';
import { useRouter, Stack } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import { useTopics } from '@src/hooks/chat/topicHooks';
import QRCode from 'react-native-qrcode-svg';
import { LoadingSpinner } from '@src/components/LoadingSpinner';

export default function MessagesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { instance, isAuthenticated } = useInstance();
  const { t } = useTranslation(Namespaces.MESSAGES);
  const [isLoading, setIsLoading] = React.useState(true);
  const [menuVisible, setMenuVisible] = React.useState<string | null>(null);
  const [menuPosition, setMenuPosition] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Get topics with last messages and participant counts
  const topics = useTopics(
    instance?.topicModel, 
    instance?.channelManager, 
    10, // Limit to 10 topics
    true // Include system topics
  );

  // Add debugging for topics
  React.useEffect(() => {
    console.log('[MessagesScreen] Topics updated:', {
      count: topics.length,
      topicIds: topics.map(t => t.id),
      hasInstance: !!instance,
      hasTopicModel: !!instance?.topicModel,
      hasChannelManager: !!instance?.channelManager,
      isAuthenticated
    });
  }, [topics, instance, isAuthenticated]);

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

  const handleShowSignatures = (messageHash: string) => {
    setMenuVisible(null);
    router.push(`/(screens)/messages/signatures/${messageHash}`);
  };

  const handleLongPress = (topicId: string, event: any) => {
    const { pageX, pageY } = event.nativeEvent;
    setMenuPosition({ x: pageX, y: pageY });
    setMenuVisible(topicId);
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
        <Stack.Screen 
          options={{
            title: t('title'),
            headerShadowVisible: false,
            headerLeft: () => (
              <Button 
                icon="arrow-left" 
                onPress={() => router.back()} 
                mode="text" 
                compact
              >
                Back
              </Button>
            ),
          }}
        />
        <LoadingSpinner
          message={t('loading.title')}
          subtitle={t('loading.topics')}
          size="large"
        />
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
        <View style={styles.qrContainer}>
          <QRCode
            value="/(tabs)/messages"
            size={150}
            color={theme.colors.onBackground}
            backgroundColor={theme.colors.background}
          />
          <Text style={[styles.routeText, { color: theme.colors.onBackground }]}>
            /(tabs)/messages
          </Text>
        </View>

        <List.Section>
          <List.Subheader>{t('topics.title')}</List.Subheader>
          {topics.length > 0 ? (
            <>
              {topics.map((topic) => (
                <React.Fragment key={topic.id}>
                  <TouchableRipple
                    onPress={() => handleTopicPress(topic.id)}
                    onLongPress={(e) => handleLongPress(topic.id, e)}
                    style={styles.topicItem}
                  >
                    <View style={styles.topicContent}>
                      <View style={styles.topicMainContent}>
                        <Text style={styles.topicTitle} numberOfLines={1} ellipsizeMode="tail">
                          {topic.name}
                        </Text>
                        {topic.lastMessage && (
                          <Text style={styles.topicDescription} numberOfLines={2} ellipsizeMode="tail">
                            {topic.lastMessage}
                          </Text>
                        )}
                      </View>
                      <View style={styles.rightContent}>
                        <Text style={styles.participantCount}>
                          {topic.participantCount === 1 ? t('topics.participantCount_one', { count: 1 }) : t('topics.participantCount_other', { count: topic.participantCount })}
                        </Text>
                      </View>
                    </View>
                  </TouchableRipple>
                  <Menu
                    visible={menuVisible === topic.id}
                    onDismiss={() => setMenuVisible(null)}
                    anchor={menuPosition}
                  >
                    <Menu.Item
                      onPress={() => handleShowSignatures(topic.id)}
                      title={t('topics.menu.signatures')}
                      leadingIcon="certificate"
                    />
                  </Menu>
                </React.Fragment>
              ))}
            </>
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
  topicItem: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  topicContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topicMainContent: {
    flex: 1,
    marginRight: 16,
  },
  topicTitle: {
    fontSize: 16,
    marginBottom: 4,
  },
  topicDescription: {
    fontSize: 14,
    opacity: 0.6,
  },
  rightContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  participantCount: {
    fontSize: 12,
    opacity: 0.6,
  },
  qrContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    marginBottom: 16,
  },
  routeText: {
    marginTop: 8,
    fontSize: 12,
  },
}); 
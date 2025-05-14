import React from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { useTheme, Text, List, FAB, TouchableRipple, Menu, Button, Divider, Card, IconButton } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import { useTopics } from '@src/hooks/chat/topicHooks';
import QRCode from 'react-native-qrcode-svg';
import { LoadingSpinner } from '@src/components/LoadingSpinner';

export default function MessagesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { instance, isAuthenticated, authState, models } = useInstance();
  const { t: tMessages } = useTranslation(Namespaces.MESSAGES);
  const { t: tNav } = useTranslation(Namespaces.NAVIGATION);
  const [isLoading, setIsLoading] = React.useState(true);
  const [menuVisible, setMenuVisible] = React.useState<string | null>(null);
  const [menuPosition, setMenuPosition] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [showDebug, setShowDebug] = React.useState(false);

  // Get topics with last messages and participant counts using properly typed models
  const topics = useTopics(
    models?.topicModel, 
    models?.channelManager, 
    10, // Limit to 10 topics
    true // Include system topics
  );

  // Add debugging for topics
  React.useEffect(() => {
    console.log('[MessagesScreen] Topics updated:', {
      count: topics.length,
      topicIds: topics.map(t => t.id),
      hasInstance: !!instance,
      hasModels: !!models,
      hasTopicModel: !!models?.topicModel,
      hasChannelManager: !!models?.channelManager,
      isAuthenticated,
      authState
    });
  }, [topics, instance, models, isAuthenticated, authState]);

  React.useEffect(() => {
    if (isAuthenticated && models?.topicModel) {
      setIsLoading(false);
    }
  }, [models?.topicModel, isAuthenticated]);

  const handleAddTopic = () => {
    router.push('/(screens)/chat/new');
  };

  const handleTopicPress = (topicId: string) => {
    router.push(`/(screens)/chat/${topicId}`);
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

  const handleSettingsPress = () => {
    router.push('/(screens)/settings');
  };

  // Debug section helpers
  const toggleDebug = () => {
    setShowDebug(!showDebug);
  };

  // Render the model status debug info
  const renderModelDebugStatus = () => {
    if (!instance) return null;
    
    const modelNames = [
      'leuteModel', 
      'topicModel', 
      'channelManager', 
      'llmManager',
      'aiAssistantModel',
      'journalModel'
    ];
    
    return (
      <Card style={styles.debugCard}>
        <Card.Title title="Model Status" subtitle={`App State: ${instance.state?.currentState || 'Unknown'}`} />
        <Card.Content>
          <List.Section>
            {models ? (
              <>
                <List.Item
                  title="topicModel"
                  description={models.topicModel ? 'Available' : 'Missing'}
                  left={(props) => (
                    <List.Icon
                      {...props}
                      icon={models.topicModel ? 'check-circle' : 'alert-circle'}
                      color={models.topicModel ? theme.colors.primary : theme.colors.error}
                    />
                  )}
                />
                <List.Item
                  title="channelManager"
                  description={models.channelManager ? 'Available' : 'Missing'}
                  left={(props) => (
                    <List.Icon
                      {...props}
                      icon={models.channelManager ? 'check-circle' : 'alert-circle'}
                      color={models.channelManager ? theme.colors.primary : theme.colors.error}
                    />
                  )}
                />
                <List.Item
                  title="leuteModel"
                  description={models.leuteModel ? 'Available' : 'Missing'}
                  left={(props) => (
                    <List.Icon
                      {...props}
                      icon={models.leuteModel ? 'check-circle' : 'alert-circle'}
                      color={models.leuteModel ? theme.colors.primary : theme.colors.error}
                    />
                  )}
                />
                <List.Item
                  title="llmManager"
                  description={models.llmManager ? 'Available' : 'Missing'}
                  left={(props) => (
                    <List.Icon
                      {...props}
                      icon={models.llmManager ? 'check-circle' : 'alert-circle'}
                      color={models.llmManager ? theme.colors.primary : theme.colors.error}
                    />
                  )}
                />
                <List.Item
                  title="aiAssistantModel"
                  description={models.aiAssistantModel ? 'Available' : 'Optional'}
                  left={(props) => (
                    <List.Icon
                      {...props}
                      icon={models.aiAssistantModel ? 'check-circle' : 'information'}
                      color={models.aiAssistantModel ? theme.colors.primary : theme.colors.secondary}
                    />
                  )}
                />
              </>
            ) : (
              modelNames.map((name) => (
                <List.Item
                  key={name}
                  title={name}
                  description="Unknown"
                  left={(props) => (
                    <List.Icon
                      {...props}
                      icon="help-circle"
                      color={theme.colors.secondary}
                    />
                  )}
                />
              ))
            )}
          </List.Section>
          <Divider style={{ marginVertical: 8 }} />
          <Text variant="bodySmall">Auth State: {authState}</Text>
          <Text variant="bodySmall">Models from hook: {models ? 'Available' : 'Not Available'}</Text>
        </Card.Content>
        <Card.Actions>
          <Button onPress={() => router.push('/(screens)/chat/new')}>New Topic</Button>
          <Button onPress={() => router.push('/')}>Home</Button>
        </Card.Actions>
      </Card>
    );
  };

  if (!isAuthenticated) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Text>{tMessages('error.unauthorized')}</Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <LoadingSpinner
          message={tMessages('loading.title')}
          subtitle={tMessages('loading.topics')}
          size="large"
        />
      </View>
    );
  }

  return (
    <ScrollView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <View style={styles.content}>
        {/* Debug button */}
        <TouchableRipple onPress={toggleDebug} style={styles.debugButton}>
          <Text variant="labelSmall" style={{ color: theme.colors.primary }}>
            {showDebug ? 'Hide Debug Info' : 'Show Debug Info'}
          </Text>
        </TouchableRipple>
        
        {/* Debug section */}
        {showDebug && renderModelDebugStatus()}
        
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
          <List.Subheader>{tMessages('topics.title', { defaultValue: 'Topics' })}</List.Subheader>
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
                          {topic.participantCount === 1 
                            ? tMessages('topics.participantCount_one', { count: 1, defaultValue: '1 participant' }) 
                            : tMessages('topics.participantCount_other', { count: topic.participantCount, defaultValue: `${topic.participantCount} participants` })}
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
                      title={tMessages('topics.menu.signatures')}
                      leadingIcon="certificate"
                    />
                  </Menu>
                </React.Fragment>
              ))}
            </>
          ) : (
            <View style={styles.emptyContainer}>
              <Text variant="bodyMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                {tMessages('topics.empty')}
              </Text>
            </View>
          )}
        </List.Section>
      </View>
    </ScrollView>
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
    elevation: 4,
  },
  topicItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  topicContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  topicMainContent: {
    flex: 1,
  },
  topicTitle: {
    fontSize: 16,
    fontWeight: '500',
  },
  topicDescription: {
    fontSize: 14,
    opacity: 0.7,
    marginTop: 4,
  },
  rightContent: {
    marginLeft: 8,
  },
  participantCount: {
    fontSize: 12,
    opacity: 0.6,
  },
  qrContainer: {
    alignItems: 'center',
    marginVertical: 20,
  },
  routeText: {
    marginTop: 8,
    opacity: 0.7,
    fontSize: 12,
  },
  debugButton: {
    alignSelf: 'center',
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  debugCard: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
}); 
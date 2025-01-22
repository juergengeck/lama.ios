/**
 * StartChat Component
 * 
 * Mobile version of one.leute's StartChat component.
 * Uses react-native-paper components instead of MUI.
 */

import React from 'react';
import { TouchableOpacity, View, StyleSheet } from 'react-native';
import { Badge, IconButton, useTheme } from 'react-native-paper';
import { useRouter } from 'expo-router';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type Notifications from '@refinio/one.models/lib/models/Notifications.js';
import { usePersonId } from '../../../hooks/contact/commonHooks';
import { useTopicId } from '../../../hooks/chat/topicHooks';

interface StartChatProps {
  /**
   * LeuteModel instance for user management
   */
  leuteModel: LeuteModel;
  
  /**
   * TopicModel instance for chat management
   */
  topicModel: TopicModel;
  
  /**
   * Profile of the chat recipient
   */
  receiverProfile: ProfileModel;
  
  /**
   * Optional notifications instance for unread message count
   */
  notifications?: Notifications;
}

export function StartChat({ 
  leuteModel, 
  topicModel, 
  receiverProfile, 
  notifications 
}: StartChatProps) {
  const router = useRouter();
  const theme = useTheme();
  const [unreadMessages, setUnreadMessages] = React.useState(0);
  const myPersonId = usePersonId(leuteModel);
  const topicId = useTopicId(topicModel, myPersonId, receiverProfile.personId);

  React.useEffect(() => {
    if (!notifications || !myPersonId || !topicId) return;

    function updateUnreadMessages() {
      if (!notifications || !topicId) return;
      setUnreadMessages(notifications.getNotificationCountForTopic(topicId));
    }

    updateUnreadMessages();
    return topicModel.onUpdated.listen(updateUnreadMessages);
  }, [notifications, myPersonId, topicId, topicModel.onUpdated]);

  const startChat = React.useCallback(() => {
    if (!myPersonId || !topicId) return;
    router.push(`/chat/${topicId}`);
  }, [myPersonId, topicId, router]);

  return (
    <View style={styles.container}>
      <TouchableOpacity onPress={startChat}>
        {unreadMessages > 0 ? (
          <Badge 
            visible={true}
            size={20}
            style={[
              styles.badge,
              { backgroundColor: theme.colors.error }
            ]}
          >
            {unreadMessages}
          </Badge>
        ) : null}
        <IconButton
          icon="chat"
          size={24}
          iconColor={theme.colors.primary}
        />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    zIndex: 1,
  },
}); 
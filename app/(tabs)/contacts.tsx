import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Searchbar, useTheme } from 'react-native-paper';
import { router } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { SomeoneContactList } from '../../src/components/SomeoneContactList';
import { ActionButton } from '@src/components/common/ActionButton';

export default function ContactsScreen() {
  const { instance } = useInstance();
  const theme = useTheme();
  const [searchQuery, setSearchQuery] = useState('');

  // Handle contact selection by navigating directly to chat
  const handleContactSelected = async (someone: any) => {
    try {
      console.log('[ContactsScreen] Contact selected:', someone.displayName);
      
      // Get app model to access TopicModel and LeuteModel
      if (!instance?.topicModel || !instance?.leuteModel) {
        console.error('[ContactsScreen] Missing required models for topic creation');
        return;
      }
      
      const topicModel = instance.topicModel;
      const leuteModel = instance.leuteModel;
      
      // Get my Person ID
      const myPersonId = await leuteModel.myMainIdentity();
      if (!myPersonId) {
        console.error('[ContactsScreen] Cannot get my Person ID');
        return;
      }
      
      // Create/get topic ID automatically (idempotent operation)
      console.log('[ContactsScreen] Creating topic for Person ID:', someone.personId);
      const topic = await topicModel.createOneToOneTopic(myPersonId, someone.personId);
      
      console.log('[ContactsScreen] Topic created/found:', topic.id);
      
      // Navigate directly to chat with the topic
      router.push(`/(screens)/chat/${topic.id}`);
      
    } catch (error) {
      console.error('[ContactsScreen] Error creating topic for contact:', error);
      // Could show an error message to user here
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <Searchbar
          placeholder="Search contacts..."
          onChangeText={setSearchQuery}
          value={searchQuery}
          style={[styles.searchBar, { backgroundColor: theme.colors.surface }]}
        />
      </View>

      {/* Add Contact Button */}
      <ActionButton
        title="Add Contact"
        onPress={() => router.push('/(screens)/contact/add')}
        style={styles.actionButton}
      />

      {/* Contacts List */}
      <View style={styles.contentContainer}>
      <SomeoneContactList 
        filter="people_and_self"
        searchQuery={searchQuery}
        onSomeoneSelected={handleContactSelected}
      />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchContainer: {
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  searchBar: {
    // Remove flex: 1 since we're no longer in a row layout
  },
  contentContainer: {
    flex: 1,
  },
  actionButton: {
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 16,
  },
}); 
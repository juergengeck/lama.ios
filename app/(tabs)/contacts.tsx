import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { IconButton, Searchbar } from 'react-native-paper';
import { router } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { SomeoneContactList } from '../../src/components/SomeoneContactList';

export default function ContactsScreen() {
  const { instance } = useInstance();
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <View style={styles.container}>
      {/* Search Bar with Add Button */}
      <View style={styles.searchContainer}>
        <Searchbar
          placeholder="Search contacts..."
          onChangeText={setSearchQuery}
          value={searchQuery}
          style={styles.searchBar}
        />
        <IconButton
          icon="plus"
          size={24}
          onPress={() => router.push('/(screens)/contact/add')}
          style={styles.addButton}
        />
      </View>

      {/* Contacts List */}
      <SomeoneContactList 
        filter="people_and_self"
        searchQuery={searchQuery}
        onSomeoneSelected={(someone) => {
          router.push(`/(screens)/contact/${someone.personId}`);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
  },
  searchBar: {
    flex: 1,
  },
  addButton: {
    margin: 0,
  },
}); 
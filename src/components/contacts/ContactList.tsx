/**
 * ContactList Component
 * 
 * Mobile version of one.leute's LeuteView component.
 * Uses react-native-paper components instead of MUI.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { Searchbar, useTheme, Text, Divider, List, IconButton } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

interface ContactListProps {
  /**
   * LeuteModel instance for accessing contacts
   */
  leuteModel: LeuteModel;
}

interface SomeonePreview {
  name: string;
  mainProfile: ProfileModel;
  model: SomeoneModel;
  avatar?: string;
}

export function ContactList({ leuteModel }: ContactListProps) {
  const [me, setMe] = useState<SomeonePreview>();
  const [others, setOthers] = useState<SomeonePreview[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation();

  // Load contacts
  useEffect(() => {
    const loadContacts = async () => {
      setIsLoading(true);
      try {
        // Get me
        const meModel = await leuteModel.me();
        const meMainProfile = await meModel.mainProfile();
        const meName = await meModel.getMainProfileDisplayName();
        
        setMe({
          name: meName || t('contacts.unnamed'),
          mainProfile: meMainProfile,
          model: meModel,
          avatar: undefined // TODO: Implement avatar support
        });

        // Get others
        const othersModels = await leuteModel.others();
        const othersList = await Promise.all(
          othersModels.map(async (someone) => {
            const mainProfile = await someone.mainProfile();
            const name = await someone.getMainProfileDisplayName();
            
            return {
              name: name || t('contacts.unnamed'),
              mainProfile,
              model: someone,
              avatar: undefined // TODO: Implement avatar support
            };
          })
        );
        
        // Sort by name
        setOthers(othersList.sort((a, b) => a.name.localeCompare(b.name)));
      } catch (error) {
        console.error('Error loading contacts:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadContacts();

    // Subscribe to contact updates
    const unsubscribe = leuteModel.onUpdated(() => {
      loadContacts();
    });

    return () => {
      unsubscribe();
    };
  }, [leuteModel, t]);

  // Filter contacts based on search query
  const filteredOthers = others.filter(contact => 
    contact.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleContactPress = useCallback((someone: SomeonePreview) => {
    router.push(`/(screens)/contacts/${someone.mainProfile.personId}`);
  }, [router]);

  const handleAddContact = useCallback(() => {
    router.push('/(screens)/contacts/new');
  }, [router]);

  return (
    <View style={styles.container}>
      <Searchbar
        placeholder={t('contacts.search')}
        onChangeText={setSearchQuery}
        value={searchQuery}
        style={styles.searchBar}
      />
      
      {isLoading ? (
        <View style={styles.centerContainer}>
          <Text>{t('common.loading')}</Text>
        </View>
      ) : (
        <FlatList
          data={filteredOthers}
          keyExtractor={item => item.mainProfile.personId.toString()}
          ListHeaderComponent={
            me && (
              <>
                <List.Subheader>{t('contacts.me')}</List.Subheader>
                <List.Item
                  title={me.name}
                  left={props => <List.Icon {...props} icon="account" />}
                  onPress={() => handleContactPress(me)}
                />
                <Divider />
                <List.Subheader>{t('contacts.others')}</List.Subheader>
              </>
            )
          }
          renderItem={({ item }) => (
            <List.Item
              title={item.name}
              left={props => <List.Icon {...props} icon="account" />}
              onPress={() => handleContactPress(item)}
            />
          )}
          ItemSeparatorComponent={() => <Divider />}
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Text>{searchQuery ? t('contacts.noResults') : t('contacts.noContacts')}</Text>
            </View>
          }
          contentContainerStyle={styles.list}
        />
      )}

      <IconButton
        icon="plus"
        mode="contained"
        size={24}
        onPress={handleAddContact}
        style={styles.fab}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  searchBar: {
    margin: 16,
  },
  list: {
    flexGrow: 1,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
  },
}); 
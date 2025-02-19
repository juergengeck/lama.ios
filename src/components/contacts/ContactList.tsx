/**
 * ContactList Component
 * 
 * Mobile version of one.leute's LeuteView component.
 * Uses react-native-paper components instead of MUI.
 */

import React, { useCallback } from 'react';
import { View, StyleSheet, FlatList } from 'react-native';
import { Searchbar, useTheme, Text, Divider, List, IconButton } from 'react-native-paper';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Namespaces } from '@src/i18n/namespaces';
import { useProfiles } from '@src/hooks/useProfiles';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';

interface ContactListProps {
  /**
   * LeuteModel instance for accessing contacts
   */
  leuteModel: LeuteModel;
}

export function ContactList({ leuteModel }: ContactListProps) {
  const [searchQuery, setSearchQuery] = React.useState('');
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation(Namespaces.CONTACTS);
  const insets = useSafeAreaInsets();
  const { profiles, isLoading, error } = useProfiles();

  // Split profiles into me and others
  const me = profiles.find(p => p.isOnline); // Current user is always online
  const others = profiles.filter(p => !p.isOnline);

  // Filter contacts based on search query
  const filteredOthers = others.filter(contact => 
    contact.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleContactPress = useCallback((personId: string) => {
    router.push(`/(screens)/contacts/${personId}`);
  }, [router]);

  const handleAddContact = useCallback(() => {
    router.push('/(screens)/contacts/new');
  }, [router]);

  const handleEditProfile = useCallback(() => {
    router.push('/(screens)/edit-profile');
  }, [router]);

  const renderLastSeen = (lastSeen?: Date) => {
    if (!lastSeen) return null;
    return (
      <Text style={styles.lastSeen}>
        {t('profile.status.lastSeen', { time: formatDistanceToNow(lastSeen, { addSuffix: true }) })}
      </Text>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Searchbar
        placeholder={t('search')}
        onChangeText={setSearchQuery}
        value={searchQuery}
        style={styles.searchBar}
      />
      
      {isLoading ? (
        <View style={styles.centerContainer}>
          <Text>{t('common.loading')}</Text>
        </View>
      ) : error ? (
        <View style={styles.centerContainer}>
          <Text style={{ color: theme.colors.error }}>{error.message}</Text>
        </View>
      ) : (
        <FlatList
          data={filteredOthers}
          keyExtractor={item => item.personId.toString()}
          ListHeaderComponent={
            me && (
              <>
                <List.Subheader style={{ color: theme.colors.primary }}>{t('me')}</List.Subheader>
                <List.Item
                  title={me.name}
                  description={me.email}
                  left={props => (
                    <View style={styles.avatarContainer}>
                      {me.avatar ? (
                        <List.Image {...props} source={{ uri: me.avatar }} />
                      ) : (
                        <MaterialCommunityIcons
                          name="account-circle"
                          size={40}
                          color={theme.colors.primary}
                        />
                      )}
                      <View style={[styles.onlineBadge, { backgroundColor: theme.colors.primary }]} />
                    </View>
                  )}
                  right={props => (
                    <IconButton
                      {...props}
                      icon="pencil"
                      onPress={handleEditProfile}
                      mode="contained"
                      size={20}
                    />
                  )}
                  onPress={() => handleContactPress(me.personId)}
                  style={styles.listItem}
                />
                <Divider />
                <List.Subheader style={{ color: theme.colors.primary }}>{t('others')}</List.Subheader>
              </>
            )
          }
          renderItem={({ item }) => (
            <List.Item
              title={item.name}
              description={
                <>
                  {item.email}
                  {item.isOnline ? (
                    <Text style={[styles.status, { color: theme.colors.primary }]}>
                      {t('profile.status.online')}
                    </Text>
                  ) : (
                    renderLastSeen(item.lastSeen)
                  )}
                </>
              }
              left={props => (
                <View style={styles.avatarContainer}>
                  {item.avatar ? (
                    <List.Image {...props} source={{ uri: item.avatar }} />
                  ) : (
                    <MaterialCommunityIcons
                      name="account-circle"
                      size={40}
                      color={theme.colors.primary}
                    />
                  )}
                  {item.isOnline && (
                    <View style={[styles.onlineBadge, { backgroundColor: theme.colors.primary }]} />
                  )}
                </View>
              )}
              onPress={() => handleContactPress(item.personId)}
              style={styles.listItem}
            />
          )}
          ItemSeparatorComponent={() => <Divider />}
          ListEmptyComponent={
            <View style={styles.centerContainer}>
              <Text variant="bodyLarge" style={{ color: theme.colors.onSurfaceVariant }}>
                {searchQuery ? t('noResults') : t('noContacts')}
              </Text>
            </View>
          }
          contentContainerStyle={[
            styles.list,
            filteredOthers.length === 0 && styles.emptyList
          ]}
        />
      )}

      <IconButton
        icon="plus"
        mode="contained"
        size={24}
        onPress={handleAddContact}
        style={[styles.fab, { marginBottom: insets.bottom }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  searchBar: {
    margin: 16,
    elevation: 0,
  },
  list: {
    flexGrow: 1,
  },
  emptyList: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  listItem: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 16,
  },
  avatarContainer: {
    position: 'relative',
    width: 40,
    height: 40,
    marginRight: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  onlineBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: 'white',
  },
  status: {
    fontSize: 12,
    marginTop: 4,
  },
  lastSeen: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
}); 
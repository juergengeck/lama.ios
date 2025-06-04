/**
 * Someone Contact List Component
 * 
 * Displays contacts as Someone objects instead of raw Person IDs,
 * following content-addressed database principles where identical 
 * content (same Person ID) appears exactly once per Someone.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { View, FlatList, StyleSheet, Alert, TouchableOpacity } from 'react-native';
import { Text, Card, useTheme, ActivityIndicator, Button, IconButton, Searchbar } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '../i18n/namespaces';
import { SomeoneManagementService } from '../services/SomeoneManagementService';
import { SomeoneDisplayInfo, SomeoneEditingCapabilities } from '../types/someone';
import { useAppModel } from '../hooks/useAppModel';

export interface SomeoneContactListProps {
  /** Optional filter to show only specific types of contacts */
  filter?: 'all' | 'connected' | 'ai' | 'people' | 'people_and_self';
  
  /** Optional callback when a Someone is selected */
  onSomeoneSelected?: (someone: SomeoneDisplayInfo) => void;
  
  /** Whether to show editing capabilities */
  showEditControls?: boolean;
  
  /** Whether to show search functionality */
  showSearch?: boolean;
  
  /** Search query for filtering */
  searchQuery?: string;
}

export const SomeoneContactList: React.FC<SomeoneContactListProps> = ({
  filter = 'all',
  onSomeoneSelected,
  showEditControls = false,
  showSearch = false,
  searchQuery = ''
}) => {
  const { t } = useTranslation(Namespaces.CONTACTS);
  const theme = useTheme();
  const appModel = useAppModel();
  const [someoneList, setSomeoneList] = useState<SomeoneDisplayInfo[]>([]);
  const [filteredList, setFilteredList] = useState<SomeoneDisplayInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [someoneService, setSomeoneService] = useState<SomeoneManagementService | null>(null);
  const [expandedCards, setExpandedCards] = useState<Set<string>>(new Set());

  // Initialize Someone service
  useEffect(() => {
    if (appModel?.appModel?.leuteModel) {
      const service = new SomeoneManagementService(appModel.appModel.leuteModel);
      setSomeoneService(service);
      console.log('[SomeoneContactList] Someone service initialized');
    }
  }, [appModel?.appModel?.leuteModel]);

  // Load Someone list
  const loadSomeoneList = useCallback(async () => {
    if (!someoneService) {
      console.log('[SomeoneContactList] Someone service not available yet');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      
      console.log('[SomeoneContactList] Loading Someone list with filter:', filter);
      
      // Determine if we need to include the current user based on filter
      const includeCurrentUser = filter === 'people_and_self';
      console.log('[SomeoneContactList] Including current user:', includeCurrentUser);
      
      const allSomeone = await someoneService.getAllSomeoneDisplayInfo(includeCurrentUser);
      
      // Apply filter
      let filteredSomeone = allSomeone;
      switch (filter) {
        case 'connected':
          filteredSomeone = allSomeone.filter(s => s.connections && s.connections.active > 0);
          break;
        case 'ai':
          filteredSomeone = allSomeone.filter(s => s.isAI);
          break;
        case 'people':
          filteredSomeone = allSomeone.filter(s => !s.isAI && !s.isCurrentUser);
          break;
        case 'people_and_self':
          filteredSomeone = allSomeone.filter(s => !s.isAI);
          break;
        default:
          // 'all' - no filtering
          break;
      }
      
      console.log(`[SomeoneContactList] Loaded ${filteredSomeone.length} Someone objects (filtered from ${allSomeone.length})`);
      setSomeoneList(filteredSomeone);
      setFilteredList(filteredSomeone);
      
    } catch (err) {
      console.error('[SomeoneContactList] Failed to load Someone list:', err);
      setError(err instanceof Error ? err.message : 'Failed to load contacts');
    } finally {
      setLoading(false);
    }
  }, [someoneService, filter]);

  // Initial load of contacts when service becomes available
  useEffect(() => {
    if (someoneService) {
      console.log('[SomeoneContactList] Someone service available, loading initial contacts');
      loadSomeoneList();
    }
  }, [someoneService, loadSomeoneList]);

  // Set up listener for SomeoneService data changes instead of direct LeuteModel.onUpdated
  useEffect(() => {
    console.log('[SomeoneContactList] Setting up centralized SomeoneService listener');
    
    if (!someoneService?.onSomeoneDataChanged) {
      console.log('[SomeoneContactList] SomeoneService centralized event not available');
      return;
    }

    console.log('[SomeoneContactList] SomeoneService centralized event available, setting up listener');
    const unsubscribe = someoneService.onSomeoneDataChanged.listen(() => {
      console.log('[SomeoneContactList] 🔔 SomeoneService data changed - refreshing Someone list');
      loadSomeoneList();
    });

    console.log('[SomeoneContactList] Centralized SomeoneService listener registered successfully');
    return () => {
      console.log('[SomeoneContactList] Cleaning up centralized SomeoneService listener');
      unsubscribe();
    };
  }, [someoneService, loadSomeoneList]);

  // Filter contacts based on search query
  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredList(someoneList);
    } else {
      const filtered = someoneList.filter(someone => 
        someone.displayName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        someone.personId.toLowerCase().includes(searchQuery.toLowerCase())
      );
      setFilteredList(filtered);
    }
  }, [someoneList, searchQuery]);

  // Handle card expansion toggle
  const toggleCardExpansion = useCallback((someoneId: string) => {
    setExpandedCards(prev => {
      const newSet = new Set(prev);
      if (newSet.has(someoneId)) {
        newSet.delete(someoneId);
      } else {
        newSet.add(someoneId);
      }
      return newSet;
    });
  }, []);

  // Handle Someone selection
  const handleSomeonePress = useCallback((someone: SomeoneDisplayInfo) => {
    console.log(`[SomeoneContactList] Someone selected: ${someone.displayName} (${someone.personId})`);
    onSomeoneSelected?.(someone);
  }, [onSomeoneSelected]);

  // Handle edit operations
  const handleEditSomeone = useCallback(async (someone: SomeoneDisplayInfo) => {
    if (!someoneService) return;
    
    console.log(`[SomeoneContactList] Edit Someone: ${someone.displayName}`);
    
    try {
      const capabilities = await someoneService.getEditingCapabilities(someone.someoneId);
      
             // Show edit options based on capabilities
       const editOptions: string[] = [];
       if (capabilities.canEditBasicInfo) editOptions.push('Edit Name & Description');
       if (capabilities.canTransferProfiles) editOptions.push('Move Profiles');
       if (capabilities.canMergeSomeone) editOptions.push('Merge with Another');
       if (capabilities.canSplitSomeone) editOptions.push('Split into Multiple');
       if (capabilities.canDeleteSomeone) editOptions.push('Delete');
      
      // Show alert with options (placeholder - would need proper modal)
      Alert.alert(
        t('details.edit') + ` ${someone.displayName}`,
        `${t('list.available_operations')}: ${editOptions.join(', ')}`,
        [
          { text: t('common:actions.cancel'), style: 'cancel' },
          { text: t('list.open_editor'), onPress: () => console.log('Open Someone editor') }
        ]
      );
      
    } catch (err) {
      console.error('[SomeoneContactList] Failed to get editing capabilities:', err);
      Alert.alert(t('details.error'), t('list.editing_error'));
    }
  }, [someoneService]);

  // Render Someone item with expandable sections
  const renderSomeoneItem = useCallback(({ item }: { item: SomeoneDisplayInfo }) => {
    const isExpanded = expandedCards.has(item.someoneId);
    const connectionInfo = item.connections 
      ? t('list.connections_count', { 
          active: item.connections.active, 
          total: item.connections.total 
        })
      : t('list.no_connections');

    return (
      <Card style={[styles.someoneCard, { backgroundColor: theme.colors.surface }]}>
        <View style={styles.cardContainer}>
          <Card.Content style={styles.cardContent}>
            <TouchableOpacity 
              style={styles.mainHeader}
              onPress={() => handleSomeonePress(item)}
              onLongPress={showEditControls ? () => handleEditSomeone(item) : undefined}
            >
              <View style={styles.someoneHeader}>
                <Text variant="titleMedium" style={[styles.displayName, { color: theme.colors.onSurface }]}>
                  {item.displayName}
                </Text>
                <View style={styles.badges}>
                  {item.isCurrentUser && (
                    <Card style={[styles.badge, { backgroundColor: theme.colors.primary }]}>
                      <Text variant="labelSmall" style={[styles.badgeText, { color: theme.colors.onPrimary }]}>
                        {t('details.you_badge')}
                      </Text>
                    </Card>
                  )}
                  {item.isAI && (
                    <Card style={[styles.badge, { backgroundColor: theme.colors.secondary }]}>
                      <Text variant="labelSmall" style={[styles.badgeText, { color: theme.colors.onSecondary }]}>
                        {t('details.ai_badge')}
                      </Text>
                    </Card>
                  )}
                </View>
              </View>
              
              {item.description && (
                <Text variant="bodyMedium" style={[styles.description, { color: theme.colors.onSurfaceVariant }]}>
                  {item.description}
                </Text>
              )}
              
              <View style={styles.metaInfo}>
                <Text variant="bodySmall" style={[styles.connectionInfo, { color: theme.colors.onSurfaceVariant }]}>
                  {connectionInfo}
                </Text>
                {item.allProfiles.length > 1 && (
                  <Text variant="bodySmall" style={[styles.profileCount, { color: theme.colors.onSurfaceVariant }]}>
                    {t('details.profile_count')}: {item.allProfiles.length}
                  </Text>
                )}
              </View>
            </TouchableOpacity>

            {/* Chevron - Simply positioned in bottom right corner of card */}
            <TouchableOpacity 
              style={styles.cornerChevron}
              onPress={() => toggleCardExpansion(item.someoneId)}
            >
              <IconButton
                icon={isExpanded ? 'chevron-up' : 'chevron-down'}
                size={20}
                iconColor={theme.colors.primary}
                style={styles.chevronIcon}
              />
            </TouchableOpacity>

                      {/* Expanded Details */}
            {isExpanded && (
              <View style={styles.expandedContent}>
                {/* Technical Information */}
                <View style={styles.section}>
                  <Text variant="labelLarge" style={[styles.sectionTitle, { color: theme.colors.onSurface }]}>
                    {t('details.technical_info')}
                  </Text>
                  <View style={styles.sectionContent}>
                    <Text variant="bodySmall" style={[styles.techDetail, { color: theme.colors.onSurfaceVariant }]}>
                      {t('details.someone_id')}: {item.someoneId.substring(0, 16)}...
                    </Text>
                    <Text variant="bodySmall" style={[styles.techDetail, { color: theme.colors.onSurfaceVariant }]}>
                      {t('details.person_id')}: {item.personId.substring(0, 16)}...
                    </Text>
                    <Text variant="bodySmall" style={[styles.techDetail, { color: theme.colors.onSurfaceVariant }]}>
                      Main Profile ID: {item.mainProfile.profileId.substring(0, 16)}...
                    </Text>
                  </View>
                </View>

                {/* Profile Information */}
                <View style={styles.section}>
                  <Text variant="labelLarge" style={[styles.sectionTitle, { color: theme.colors.onSurface }]}>
                    Profile Information ({item.allProfiles.length})
                  </Text>
                  <View style={styles.sectionContent}>
                    {item.allProfiles.map((profile, index) => (
                      <View key={profile.profileId} style={styles.profileItem}>
                        <Text variant="bodySmall" style={[styles.profileText, { color: theme.colors.onSurfaceVariant }]}>
                          Profile {index + 1}: {profile.displayName || 'Unnamed'}
                        </Text>
                        <Text variant="bodySmall" style={[styles.techDetail, { color: theme.colors.outline }]}>
                          ID: {profile.profileId.substring(0, 16)}...
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>

                {/* Connection Details */}
                {item.connections && (
                  <View style={styles.section}>
                    <Text variant="labelLarge" style={[styles.sectionTitle, { color: theme.colors.onSurface }]}>
                      {t('details.connection_info')}
                    </Text>
                    <View style={styles.sectionContent}>
                      <Text variant="bodySmall" style={[styles.connectionDetail, { color: theme.colors.onSurfaceVariant }]}>
                        Total: {item.connections.total}, Active: {item.connections.active}
                      </Text>
                      {item.connections.lastSeen && (
                        <Text variant="bodySmall" style={[styles.connectionDetail, { color: theme.colors.onSurfaceVariant }]}>
                          {t('details.last_seen')}: {item.connections.lastSeen.toLocaleString()}
                        </Text>
                      )}
                      {item.connections.connectionDetails.slice(0, 3).map((conn, index) => (
                        <Text key={index} variant="bodySmall" style={[styles.techDetail, { color: theme.colors.outline }]}>
                          Connection {index + 1}: {conn.remoteInstanceId?.substring(0, 16)}... 
                          {conn.isConnected ? ' (Active)' : ' (Inactive)'}
                        </Text>
                      ))}
                      {item.connections.connectionDetails.length > 3 && (
                        <Text variant="bodySmall" style={[styles.techDetail, { color: theme.colors.outline }]}>
                          ... and {item.connections.connectionDetails.length - 3} more
                        </Text>
                      )}
                    </View>
                  </View>
                )}
              </View>
            )}
          </Card.Content>
        </View>
      </Card>
    );
  }, [handleSomeonePress, handleEditSomeone, showEditControls, theme, t, expandedCards, toggleCardExpansion]);

  // Render loading state using system template
  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Card style={styles.emptyCard}>
          <Card.Content style={styles.centered}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
            <Text variant="bodyLarge" style={[styles.statusText, { color: theme.colors.onSurfaceVariant }]}>
              {t('list.loading')}
            </Text>
          </Card.Content>
        </Card>
      </View>
    );
  }

  // Render error state using system template
  if (error) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Card style={[styles.errorCard, { backgroundColor: theme.colors.errorContainer }]}>
          <Card.Content style={styles.centered}>
            <Text variant="titleMedium" style={[styles.errorTitle, { color: theme.colors.onErrorContainer }]}>
              {t('list.error')}
            </Text>
            <Text variant="bodyMedium" style={[styles.errorMessage, { color: theme.colors.onErrorContainer }]}>
              {error}
            </Text>
            <Text variant="bodySmall" style={[styles.errorMessage, { color: theme.colors.onErrorContainer }]}>
              Debug info: LeuteModel available: {appModel?.appModel?.leuteModel ? 'Yes' : 'No'}, 
              Service initialized: {someoneService ? 'Yes' : 'No'}
            </Text>
            <Button 
              mode="contained" 
              onPress={loadSomeoneList}
              style={styles.actionButton}
              icon="refresh"
            >
              {t('common:actions.retry')}
            </Button>
          </Card.Content>
        </Card>
      </View>
    );
  }

  // Render empty state using system template
  if (someoneList.length === 0) {
    return (
      <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Card style={styles.emptyCard}>
          <Card.Content style={styles.centered}>
            <Text variant="headlineSmall" style={[styles.emptyTitle, { color: theme.colors.onSurface }]}>
              {t('list.no_contacts')}
            </Text>
            <Text variant="bodyLarge" style={[styles.emptySubtext, { color: theme.colors.onSurfaceVariant }]}>
              {filter === 'connected' && t('list.no_connected')}
              {filter === 'ai' && t('list.no_ai')}
              {filter === 'people' && t('list.no_people')}
              {filter === 'people_and_self' && t('list.no_people')}
              {filter === 'all' && t('list.empty')}
            </Text>
            <Text variant="bodySmall" style={[styles.emptySubtext, { color: theme.colors.onSurfaceVariant, marginTop: 16 }]}>
              Debug: Filter="{filter}", LeuteModel={appModel?.appModel?.leuteModel ? 'OK' : 'Missing'}, 
              Service={someoneService ? 'OK' : 'Missing'}, Loading={loading ? 'Yes' : 'No'}
            </Text>
            <Button 
              mode="outlined" 
              onPress={loadSomeoneList}
              style={styles.actionButton}
              icon="refresh"
            >
              Refresh Contacts
            </Button>
          </Card.Content>
        </Card>
      </View>
    );
  }

  // Render Someone list with search
  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      {/* Render loading state using system template  */}
      {loading && (
        <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
          <Card style={styles.emptyCard}>
            <Card.Content style={styles.centered}>
              <ActivityIndicator size="large" color={theme.colors.primary} />
              <Text variant="bodyLarge" style={[styles.statusText, { color: theme.colors.onSurfaceVariant }]}>
                {t('list.loading')}
              </Text>
            </Card.Content>
          </Card>
        </View>
      )}

      {/* Render error state using system template */}
      {error && (
        <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
          <Card style={[styles.errorCard, { backgroundColor: theme.colors.errorContainer }]}>
            <Card.Content style={styles.centered}>
              <Text variant="headlineSmall" style={[styles.errorTitle, { color: theme.colors.onErrorContainer }]}>
                {t('list.error_title')}
              </Text>
              <Text variant="bodyLarge" style={[styles.errorMessage, { color: theme.colors.onErrorContainer }]}>
                {error}
              </Text>
              <Button 
                mode="contained"
                onPress={loadSomeoneList}
                style={styles.actionButton}
                buttonColor={theme.colors.error}
                textColor={theme.colors.onError}
              >
                {t('list.retry')}
              </Button>
            </Card.Content>
          </Card>
        </View>
      )}

      {/* Render main content when not loading or error */}
      {!loading && !error && (
        <>
          {/* Render empty state using system template */}
          {someoneList.length === 0 ? (
            <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
              <Card style={styles.emptyCard}>
                <Card.Content style={styles.centered}>
                  <Text variant="headlineSmall" style={[styles.emptyTitle, { color: theme.colors.onSurface }]}>
                    {t('list.no_contacts')}
                  </Text>
                  <Text variant="bodyLarge" style={[styles.emptySubtext, { color: theme.colors.onSurfaceVariant }]}>
                    {filter === 'connected' && t('list.no_connected')}
                    {filter === 'ai' && t('list.no_ai')}
                    {filter === 'people' && t('list.no_people')}
                    {filter === 'people_and_self' && t('list.no_people_or_self')}
                    {filter === 'all' && t('list.no_all')}
                    {searchQuery && t('list.no_search_results')}
                  </Text>
                  <Text variant="bodySmall" style={[styles.emptySubtext, { color: theme.colors.outline, marginTop: 8 }]}>
                    Debug: Filter={filter}, Query="{searchQuery}", Total={someoneList.length}, Filtered={filteredList.length}
                  </Text>
                </Card.Content>
              </Card>
            </View>
          ) : (
            <FlatList
              data={filteredList}
              keyExtractor={(item) => item.someoneId}
              renderItem={renderSomeoneItem}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
            />
          )}
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  searchBar: {
    margin: 16,
    borderRadius: 8,
  },
  listContent: {
    padding: 16,
  },
  someoneCard: {
    marginBottom: 12,
    borderRadius: 12,
    elevation: 2,
  },
  cardContainer: {
    position: 'relative',
  },
  cardContent: {
    padding: 16,
    paddingRight: 48, // Leave space for chevron
  },
  someoneHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  displayName: {
    flex: 1,
  },
  badges: {
    flexDirection: 'row',
    gap: 8,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  badgeText: {
    textAlign: 'center',
  },
  description: {
    marginBottom: 8,
    fontStyle: 'italic',
  },
  metaInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  personId: {
    fontFamily: 'monospace',
  },
  connectionInfo: {
    // no specific styles needed
  },
  profileCount: {
    textAlign: 'right',
    marginTop: 4,
  },
  statusText: {
    marginTop: 16,
    textAlign: 'center',
  },
  errorCard: {
    margin: 16,
    borderRadius: 12,
  },
  errorTitle: {
    marginBottom: 8,
    textAlign: 'center',
  },
  errorMessage: {
    marginBottom: 24,
    textAlign: 'center',
  },
  emptyCard: {
    margin: 16,
    borderRadius: 12,
  },
  emptyTitle: {
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtext: {
    textAlign: 'center',
  },
  actionButton: {
    marginTop: 16,
  },
  // Expandable content styles
  mainHeader: {
    // Content flows naturally
  },
  cornerChevron: {
    position: 'absolute',
    bottom: 16,
    right: 16,
  },
  chevronIcon: {
    margin: 0,
  },
  expandedContent: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  section: {
    marginBottom: 16,
  },
  sectionTitle: {
    marginBottom: 8,
    fontWeight: '600',
  },
  sectionContent: {
    paddingLeft: 12,
  },
  techDetail: {
    fontFamily: 'monospace',
    fontSize: 12,
    marginBottom: 4,
  },
  profileItem: {
    marginBottom: 8,
    paddingVertical: 4,
  },
  profileText: {
    marginBottom: 2,
  },
  connectionDetail: {
    marginBottom: 4,
  },
}); 
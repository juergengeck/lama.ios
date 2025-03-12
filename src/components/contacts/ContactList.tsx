/**
 * ContactList Component
 * 
 * Mobile version of one.leute's LeuteView component.
 * Uses react-native-paper components instead of MUI.
 * 
 * NOTE: When changes are needed in this component, refer to the equivalent
 * functionality in one.leute to ensure consistency between platforms.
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
import type { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import AIAssistantModel from '../../models/AIAssistantModel';
import { isAIProfileAsync } from '../../utils/contactUtils';

/**
 * ROOT CAUSE AND SOLUTION:
 * 
 * The TypeScript error was occurring because when importing with "type" keyword,
 * TypeScript isn't always able to correctly resolve the full type hierarchy.
 * 
 * Specifically:
 * 1. The base Model class defines 'onUpdated', but TypeScript wasn't seeing that 
 *    LeuteModel inherits this property.
 * 2. LeuteModel defines 'me()' in its type definition, but for some reason TypeScript 
 *    wasn't resolving it in this specific file.
 * 3. SomeoneModel defines methods like 'getMainProfileDisplayName', but TypeScript 
 *    wasn't seeing them.
 * 
 * The solution is to use type assertions within the component code to help TypeScript 
 * understand the actual runtime behavior, while keeping the public interface compatible 
 * with the standard types.
 */

// Helper type for internal use only - not exposed in the component interface
type SomeoneModelWithMethods = SomeoneModel & {
  getMainProfileDisplayName(): Promise<string>;
  mainProfile(): Promise<ProfileModel>;
  leuteModel?: any; // Add leuteModel property
  personId?: SHA256IdHash<Person>; // Add personId property
};

interface ContactListProps {
  /**
   * LeuteModel instance for accessing contacts
   */
  leuteModel: LeuteModel;
  /**
   * Optional AIAssistantModel for AI contact information
   */
  aiModel?: AIAssistantModel;
}

interface SomeonePreview {
  name: string;
  mainProfile: ProfileModel;
  model: SomeoneModel;
  avatar?: string;
}

export function ContactList({ leuteModel, aiModel }: ContactListProps) {
  const { t } = useTranslation('contacts');
  const router = useRouter();
  const theme = useTheme();
  const [isLoading, setIsLoading] = useState(true);
  const [me, setMe] = useState<SomeonePreview | null>(null);
  const [others, setOthers] = useState<SomeonePreview[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Create a safer implementation of getMainProfileDisplayName
  const getSafeDisplayName = async (someoneModel: SomeoneModelWithMethods): Promise<string> => {
    try {
      // First try to get the display name using the existing method
      const displayName = await someoneModel.getMainProfileDisplayName();
      if (displayName) return displayName;
      
      // Get the profile to check if it's an AI contact
      try {
        const profile = await someoneModel.mainProfile();
        if (profile) {
          // Check if this is an AI profile
          const isAI = await isAIProfileAsync(profile);
          if (isAI) {
            // For AI contacts, use LLM name if available
            if (profile.data && profile.data.llm && profile.data.llm.name) {
              return profile.data.llm.name;
            }
            
            // Fallback to other properties
            const modelName = 
              (profile.architecture && typeof profile.architecture === 'string') ? profile.architecture :
              (profile.modelType && typeof profile.modelType === 'string') ? profile.modelType :
              (profile.data && profile.data.modelName && typeof profile.data.modelName === 'string') ? profile.data.modelName :
              'AI Assistant';
            return modelName;
          }
        }
      } catch (profileError) {
        console.error('Error accessing profile:', profileError);
      }
      
      // For regular contacts with no name, use a default
      return 'Unnamed Contact';
    } catch (error) {
      console.error('Error getting display name:', error);
      return 'Error Getting Name';
    }
  };

  // Enhanced version of contact loading with better error handling
  const loadContacts = async () => {
    setIsLoading(true);
    setError(null);
    
    try {
      // --- Get Current User's Contact ---
      try {
        const meModel = await (leuteModel as any).me() as SomeoneModelWithMethods;
        if (!meModel) throw new Error('Could not retrieve current user model');
        
        let meMainProfile;
        try {
          meMainProfile = await meModel.mainProfile();
          if (!meMainProfile) throw new Error('Could not retrieve current user profile');
        } catch (profileErr) {
          console.error('Failed to get main profile for current user:', profileErr);
          throw new Error('Failed to load your contact information');
        }
        
        const meName = await getSafeDisplayName(meModel);
        
        setMe({
          name: meName,
          mainProfile: meMainProfile,
          model: meModel,
          avatar: meMainProfile && meMainProfile.data && typeof meMainProfile.data.avatarUrl === 'string' 
            ? meMainProfile.data.avatarUrl 
            : undefined
        });
      } catch (meError) {
        console.error('Error loading current user contact:', meError);
        // Continue loading other contacts even if we can't load the current user
      }

      // --- Get Other Contacts ---
      try {
        // Get raw contacts list
        const othersModels = await leuteModel.others() as SomeoneModelWithMethods[];
        
        // Process each contact with comprehensive error handling
        const validContacts = await Promise.all(
          othersModels.map(async (someone) => {
            try {
              if (!someone) return null;
              
              // Try to get main profile with explicit error handling
              let mainProfile;
              try {
                mainProfile = await someone.mainProfile();
                if (!mainProfile) {
                  console.log('No main profile found for contact, skipping');
                  return null;
                }
              } catch (profileErr) {
                console.log('Error retrieving contact profile, skipping:', profileErr);
                return null;
              }
              
              // Get display name safely
              const name = await getSafeDisplayName(someone);
              
              return {
                name,
                mainProfile,
                model: someone,
                avatar: mainProfile && mainProfile.data && typeof mainProfile.data.avatarUrl === 'string' 
                  ? mainProfile.data.avatarUrl 
                  : undefined
              } as SomeonePreview;
            } catch (contactErr) {
              console.log('Error processing individual contact, skipping:', contactErr);
              return null;
            }
          })
        );
        
        // First filter out nulls
        const nonNullContacts: SomeonePreview[] = [];
        for (const contact of validContacts) {
          if (contact !== null) {
            nonNullContacts.push(contact);
          }
        }
        
        // Then sort by name
        nonNullContacts.sort((a, b) => a.name.localeCompare(b.name));
        
        // Set the state with properly typed array
        setOthers(nonNullContacts);
      } catch (othersError) {
        console.error('Error loading other contacts:', othersError);
        // Continue with any contacts we might have already loaded
        if (others.length > 0) {
          console.log(`Continuing with ${others.length} previously loaded contacts`);
        } else {
          setError('Failed to load contacts');
        }
      }
    } catch (e) {
      console.error('Fatal error in loadContacts:', e);
      setError('Failed to load contacts');
    } finally {
      setIsLoading(false);
    }
  };

  // Load contacts
  useEffect(() => {
    loadContacts();

    // Subscribe to contact updates - onUpdated is inherited from the Model base class
    // Use type assertion to help TypeScript understand the method
    const unsubscribe = (leuteModel as any).onUpdated.listen(() => {
      loadContacts();
    });

    return () => {
      unsubscribe();
    };
  }, [leuteModel]);

  // Filter contacts based on search query
  const filteredOthers = others.filter(contact => {
    // Ensure contact and contact.name are valid before using string methods
    if (!contact || !contact.name || typeof contact.name !== 'string') {
      return false;
    }
    // Use toLowerCase only after ensuring we have a valid string
    const lowerName = contact.name.toLowerCase();
    const lowerQuery = searchQuery.toLowerCase();
    return lowerName.includes(lowerQuery);
  });

  const handleContactPress = useCallback((someone: SomeonePreview) => {
    router.push(`/(screens)/contacts/${someone.mainProfile.personId}`);
  }, [router]);

  const handleAddContact = useCallback(() => {
    router.push('/(screens)/contacts/add-contact');
  }, [router]);

  const meContact = me;

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Searchbar
        placeholder={t('contacts.search')}
        onChangeText={setSearchQuery}
        value={searchQuery}
        style={[styles.searchBar, { backgroundColor: theme.colors.surface }]}
        inputStyle={{ color: theme.colors.onSurface }}
        placeholderTextColor={theme.colors.onSurfaceVariant}
        iconColor={theme.colors.onSurfaceVariant}
      />
      
      {isLoading ? (
        <View style={styles.centerContainer}>
          <Text>{t('common.loading')}</Text>
        </View>
      ) : error ? (
        <View style={styles.centerContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <IconButton
            icon="refresh"
            onPress={loadContacts}
            style={styles.refreshButton}
          />
        </View>
      ) : (
        <>
          {meContact && (
            <>
              <View style={styles.contactsSection}>
                <Text style={styles.sectionHeader}>{t('contacts.me')}</Text>
                <List.Item
                  title={meContact.name}
                  left={props => <List.Icon {...props} icon="account" />}
                  onPress={() => handleContactPress(meContact)}
                />
              </View>
              <Divider />
            </>
          )}

          <View style={styles.contactsSection}>
            <Text style={styles.sectionHeader}>{t('contacts.others')}</Text>
            {filteredOthers.length > 0 ? (
              <FlatList
                data={filteredOthers}
                keyExtractor={(item, index) => `contact-${item.mainProfile.personId || index}`}
                renderItem={({ item }) => (
                  <List.Item
                    title={item.name}
                    left={props => <List.Icon {...props} icon="account" />}
                    onPress={() => handleContactPress(item)}
                  />
                )}
              />
            ) : (
              <View style={styles.centerContainer}>
                <Text>
                  {searchQuery ? t('contacts.noResults') : t('contacts.noContacts')}
                </Text>
              </View>
            )}
          </View>
          
          <View style={styles.addButton}>
            <IconButton
              icon="plus"
              size={24}
              mode="contained"
              onPress={handleAddContact}
            />
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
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
  contactsSection: {
    padding: 16,
  },
  sectionHeader: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  addButton: {
    position: 'absolute',
    right: 16,
    bottom: 16,
  },
  errorText: {
    color: 'red',
    marginBottom: 16,
  },
  refreshButton: {
    marginTop: 8,
  },
}); 
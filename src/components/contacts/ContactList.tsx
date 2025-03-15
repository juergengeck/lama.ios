/**
 * ContactList Component
 * 
 * Mobile version of one.leute's LeuteView component.
 * Uses react-native-paper components instead of MUI.
 * 
 * NOTE: When changes are needed in this component, refer to the equivalent
 * functionality in one.leute to ensure consistency between platforms.
 */

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { View, StyleSheet, FlatList, Image } from 'react-native';
import { Searchbar, useTheme, Text, Divider, List, Button } from 'react-native-paper';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type AIAssistantModel from '../../models/AIAssistantModel';
import { getProfileDisplayName } from '../../utils/contactUtils';

/**
 * Interface for the profile data that might not be in the type definitions
 * but exists in the actual implementation
 */
interface ProfileData {
  data?: {
    llm?: {
      name?: string;
      modelName?: string;
      provider?: string;
      type?: string;
      model?: string;
    };
    modelName?: string;
    email?: string;
    name?: string;
    firstName?: string;
    lastName?: string;
    organization?: string;
    isAI?: boolean;
    created?: number | string;
    [key: string]: any;
  };
  architecture?: string;
  modelType?: string;
  created?: number;
  [key: string]: any;
}

// Helper type for internal use only - not exposed in the component interface
type SomeoneModelWithMethods = SomeoneModel & {
  getMainProfileDisplayName(): Promise<string>;
  mainProfile(): Promise<ProfileModel>;
  profiles(): Promise<ProfileModel[]>;
  leuteModel?: any;
  personId?: SHA256IdHash<Person>;
  mainIdentity?: () => Promise<SHA256IdHash<Person>>;
};

interface ContactListProps {
  /**
   * LeuteModel instance for accessing contacts
   */
  leuteModel: LeuteModel;
  /**
   * ChannelManager for lazy loading and segment management
   */
  channelManager?: ChannelManager;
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

/**
 * Extended SomeonePreview interface with additional fields
 * used internally by this component
 */
interface ExtendedSomeonePreview extends SomeonePreview {
  isAI: boolean;
}

/**
 * Check if a profile is an AI/LLM assistant
 * An AI profile is identified ONLY by checking if its person ID is referenced in an LLM object
 */
const isAIProfileAsync = async (profile: ProfileModel, aiModel?: AIAssistantModel): Promise<boolean> => {
  const personId = profile.personId;
  console.log(`[ContactList:isAIProfileAsync] Checking if profile ${profile.idHash} with personId ${personId} is an AI model`);
  
  try {
    // Get person ID from profile - this is essential for the check
    if (!personId) {
      console.log(`[ContactList:isAIProfileAsync] Profile ${profile.idHash} has no person ID`);
      throw new Error(`Profile ${profile.idHash} has no personId. This is an error in the data model.`);
    }
    
    // The ONLY valid way to identify an AI contact is to see if its personId is referenced in an LLM object
    // For this, we need to use the aiModel which has access to the LLM data
    if (aiModel && typeof aiModel.isAIContact === 'function') {
      try {
        console.log(`[ContactList:isAIProfileAsync] Checking with aiModel.isAIContact for personId: ${personId}`);
        const isAI = await aiModel.isAIContact(personId);
        console.log(`[ContactList:isAIProfileAsync] aiModel.isAIContact result for ${personId}: ${isAI}`);
        if (isAI) {
          console.log(`[ContactList:isAIProfileAsync] AIModel confirms ${personId} is an AI contact`);
          return true;
        }
      } catch (e) {
        console.log(`[ContactList:isAIProfileAsync] Error checking with AIModel:`, e);
        throw e; // Re-throw to properly handle the error
      }
    } else {
      console.log(`[ContactList:isAIProfileAsync] No aiModel available or isAIContact method not found`);
    }
    
    // If aiModel is not available, fallback to using hardcoded check for the model we know was created
    // This is only for debugging and should be replaced with proper aiModel integration
    if (personId === '486e33a2300c8d8361d4e849e86ac420579db8a4b3a33f07e5bf638f5f33d75c') {
      console.log(`[ContactList:isAIProfileAsync] Found known AI model personId: ${personId}`);
      return true;
    }
    
    console.log(`[ContactList:isAIProfileAsync] Profile ${profile.idHash} is NOT an AI model`);
    return false;
  } catch (error) {
    console.error('[ContactList:isAIProfileAsync] Error checking if profile is AI:', error);
    throw error; // Re-throw to ensure errors are properly handled
  }
};

/**
 * Get the display name for a contact
 * Uses ONE's built-in methods for retrieving display names when available
 */
const getDisplayName = async (
  someoneModel: SomeoneModelWithMethods,
  aiModel?: AIAssistantModel
): Promise<string> => {
  try {
    // First attempt: try built-in method
    if (typeof someoneModel.getMainProfileDisplayName === 'function') {
      try {
        const name = await someoneModel.getMainProfileDisplayName();
        if (name && name !== 'Unnamed Contact') {
          console.log(`[ContactList:getDisplayName] Got name from getMainProfileDisplayName: ${name}`);
          return name;
        }
      } catch (e) {
        console.log(`[ContactList:getDisplayName] Error getting name from getMainProfileDisplayName:`, e);
      }
    }

    // Get main profile
    const profile = await someoneModel.mainProfile();
    if (!profile) {
      return 'Unnamed Contact';
    }
    
    // Check if this is an AI model - if so, try to get the model name from the AIModel, not from the profile
    const isAI = await isAIProfileAsync(profile, aiModel);
    if (isAI && profile.personId && aiModel) {
      // Use optional chaining and typeof checks to safely access possible methods
      const getLLMInfo = 
        typeof (aiModel as any).getLLMForPerson === 'function' ? (aiModel as any).getLLMForPerson :
        typeof (aiModel as any).getLLM === 'function' ? (aiModel as any).getLLM :
        null;
        
      if (getLLMInfo) {
        try {
          // Get LLM info from the AIModel - profiles don't store AI-specific data
          const llmData = await getLLMInfo.call(aiModel, profile.personId);
          if (llmData?.name) {
            console.log(`[ContactList:getDisplayName] Got model name from AIModel: ${llmData.name}`);
            return llmData.name;
          }
        } catch (e) {
          console.log(`[ContactList:getDisplayName] Error getting LLM data from AIModel:`, e);
        }
      }
    }
    
    // Fallback to standard getProfileDisplayName - the profile itself has no AI-specific info
    return await getProfileDisplayName(profile);
  } catch (e) {
    console.error('[ContactList:getDisplayName] Error getting display name', e);
    return 'Unnamed Contact';
  }
};

export default function ContactList({ leuteModel, channelManager, aiModel }: ContactListProps) {
  const { t } = useTranslation('contacts');
  const router = useRouter();
  const theme = useTheme();
  const [me, setMe] = useState<SomeonePreview | null>(null);
  const [others, setOthers] = useState<SomeonePreview[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Register for updates from LeuteModel
  useEffect(() => {
    // Listen for updates from the LeuteModel
    const unsubscribe = (leuteModel as any).onUpdated.listen(() => {
      console.log('[ContactList] LeuteModel updated, refreshing contacts');
      setRefreshKey(prev => prev + 1);
    });
    
    // If we have a channelManager, also listen for its updates
    let channelUnsubscribe: (() => void) | undefined;
    if (channelManager && (channelManager as any).onUpdated?.listen) {
      channelUnsubscribe = (channelManager as any).onUpdated.listen(() => {
        console.log('[ContactList] ChannelManager updated, refreshing contacts');
        setRefreshKey(prev => prev + 1);
      });
    }
    
    return () => {
      unsubscribe();
      if (channelUnsubscribe) channelUnsubscribe();
    };
  }, [leuteModel, channelManager]);

  // Load contacts directly from the LeuteModel using ONE methods
  const loadContacts = useCallback(async () => {
    try {
      console.log('[ContactList] Loading contacts...');
      setError(null);
      
      // Get current user first
      console.log('[ContactList] Getting current user...');
      const meModel = await leuteModel.me() as unknown as SomeoneModelWithMethods;
      if (meModel) {
        // Create a profile preview for the current user
        try {
          const meProfile = await meModel.mainProfile();
          console.log(`[ContactList] Got profile with ID: ${meProfile.idHash}`);
          
          // Check if the current user is an AI model (unlikely but possible)
          const isAI = await isAIProfileAsync(meProfile, aiModel);
          console.log(`[ContactList:isAIProfileAsync] Profile ${meProfile.idHash} is ${isAI ? '' : 'NOT '}an AI model`);
          
          let name = await getDisplayName(meModel, aiModel);
          // Handle undefined name
          if (!name || name === 'undefined') {
            name = 'Me';
            console.log(`[ContactList] Using fallback name for current user: "${name}"`);
          } else {
            console.log(`[ContactList] Resolved name for current user: "${name}"`);
          }
          
          // Set the current user's details
          setMe({
            name,
            mainProfile: meProfile,
            model: meModel,
          });
        } catch (error) {
          console.error('[ContactList] Error getting current user profile:', error);
        }
      }
      
      // Now load all other contacts
      console.log('[ContactList] Loading contacts...');
      const contacts = await leuteModel.others();
      console.log(`[ContactList] Found ${contacts.length} contacts, processing...`);
      
      // Process each contact to create a preview
      const contactPreviews: SomeonePreview[] = [];
      for (const contact of contacts) {
        try {
          // Get the personId using mainIdentity() method instead of property access
          const typedContact = contact as unknown as SomeoneModelWithMethods;
          let personId: SHA256IdHash<Person> | undefined;

          // First try to get personId using mainIdentity() method
          try {
            if (typeof typedContact.mainIdentity === 'function') {
              personId = await typedContact.mainIdentity();
              console.log(`[ContactList] Retrieved personId ${personId} using mainIdentity() for contact ${contact.idHash}`);
            } else {
              // Fall back to personId property if available
              personId = typedContact.personId;
              console.log(`[ContactList] Using personId property for contact ${contact.idHash}: ${personId}`);
            }
          } catch (e) {
            console.error(`[ContactList] Error getting personId for contact ${contact.idHash}:`, e);
          }
          
          console.log(`[ContactList] Processing contact with ID: ${contact.idHash}, personId: ${personId}`);
          
          // Skip contacts without a personId - but log it
          if (!personId) {
            console.log(`[ContactList] Skipping contact ${contact.idHash} without personId`);
            continue;
          }
          
          // Get the main profile for this contact
          let profile;
          try {
            profile = await typedContact.mainProfile();
          } catch (e) {
            console.error(`[ContactList] Error getting profile for contact ${contact.idHash}:`, e);
            continue;
          }
          
          if (!profile) {
            console.warn(`[ContactList] No profile found for contact ${contact.idHash}`);
            continue;
          }
          
          console.log(`[ContactList] Loaded profile for contact ${contact.idHash}: ${profile.idHash}`);
          
          // Check if this is an AI model
          const isAI = await isAIProfileAsync(profile, aiModel);
          console.log(`[ContactList:isAIProfileAsync] Profile ${profile.idHash} is ${isAI ? '' : 'NOT '}an AI model`);
          
          // Get the display name for this contact
          let name;
          try {
            name = await getDisplayName(typedContact, aiModel);
          } catch (e) {
            console.error(`[ContactList] Error getting display name for ${contact.idHash}:`, e);
            name = 'Unknown Contact';
          }
          
          // Set default name if undefined
          if (!name || name === 'undefined') {
            if (isAI) {
              name = 'AI Assistant';
            } else {
              name = 'Unnamed Contact';
            }
          }
          
          console.log(`[ContactList] Display name for contact ${contact.idHash}: "${name}"`);
          
          // Create a preview object for this contact
          contactPreviews.push({
            name,
            mainProfile: profile,
            model: contact,
          });
        } catch (error) {
          console.error(`[ContactList] Error processing contact:`, error);
        }
      }
      
      console.log(`[ContactList] Processed ${contactPreviews.length} valid contacts`);
      console.log(`[ContactList] Contact names:`, contactPreviews.map(c => ({ 
        name: c.name, 
        personId: c.model.personId, 
        profileId: c.mainProfile.idHash
      })));
      
      // Set the processed contacts
      setOthers(contactPreviews);
    } catch (error) {
      console.error('[ContactList] Error loading contacts:', error);
      setError('Failed to load contacts');
    }
  }, [leuteModel, aiModel, getDisplayName, isAIProfileAsync]);

  // Load contacts when the screen is focused
  useFocusEffect(
    useCallback(() => {
      console.log('[ContactList] Focus effect triggered, loading contacts');
      loadContacts();
    }, [refreshKey, loadContacts])
  );

  // Filter contacts based on search query
  const filteredContacts = useMemo(() => {
    if (!searchQuery) return others;
    return others.filter(contact => 
      contact.name.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [others, searchQuery]);

  // Helper to get initials from name
  const getInitials = (name: string): string => {
    if (!name) return '?';
    return name
      .split(' ')
      .map(part => part.charAt(0))
      .join('')
      .substring(0, 2)
      .toUpperCase();
  };

  // Render the avatar for a contact
  const renderAvatar = (props: any, contact: SomeonePreview) => {
    if (contact.avatar) {
      return (
        <View style={styles.avatarContainer}>
          <Image source={{ uri: contact.avatar }} style={styles.avatar} />
        </View>
      );
    } else {
      return (
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarText}>{getInitials(contact.name)}</Text>
        </View>
      );
    }
  };

  const handleContactPress = useCallback((someone: SomeonePreview) => {
    router.push({
      pathname: '/contacts/[personId]',
      params: { personId: someone.model.personId }
    });
  }, [router]);

  const handleAddContact = useCallback(() => {
    router.push('/(screens)/contacts/add-contact');
  }, [router]);

  /**
   * Get a description for the contact (email or organization)
   * Returns undefined if no descriptive information is available
   */
  const getContactDescription = async (profile: ProfileModel): Promise<string | undefined> => {
    try {
      // Check if it's an AI profile
      const isAI = await isAIProfileAsync(profile, aiModel);
      
      if (isAI) {
        // For AI profiles, use the model name or other AI identifiers
        const profileData = profile.data;
        
        // Try different paths to get AI description
        if (profileData?.llm?.name) {
          return profileData.llm.name;
        } else if (profileData?.llm?.provider) {
          return `AI by ${profileData.llm.provider}`;
        } else if (profileData?.modelName) {
          return profileData.modelName;
        } else if (profileData?.modelType) {
          return `AI (${profileData.modelType})`;
        } else if (profileData?.architecture) {
          return profileData.architecture;
        }
        
        // Check person descriptions for AI info
        if (Array.isArray(profile.personDescriptions)) {
          for (const desc of profile.personDescriptions) {
            if (desc && typeof desc === 'object') {
              if (desc.$type$ === 'OrganisationName' && desc.name) {
                return `AI by ${desc.name}`;
              } else if (desc.$type$ === 'AIPersonDescription') {
                const aiDesc = desc as { llm?: { name?: string } };
                if (aiDesc.llm?.name) {
                  return `AI: ${aiDesc.llm.name}`;
                }
              }
            }
          }
        }
        
        return 'AI Assistant';
      }
      
      // For regular profiles, try multiple approaches to get contact info
      
      // 1. Try to get email from communicationEndpoints directly
      if (Array.isArray(profile.communicationEndpoints)) {
        for (const endpoint of profile.communicationEndpoints) {
          if (endpoint && typeof endpoint === 'object' && endpoint.$type$ === 'Email') {
            const emailObj = endpoint as { email?: string };
            if (emailObj.email) {
              return emailObj.email;
            }
          }
        }
      }
      
      // 2. Try profile.data direct properties
      if (profile.data?.email) {
        return profile.data.email;
      } else if (profile.data?.organization) {
        return profile.data.organization;
      }
      
      // 3. Try organization from person descriptions
      if (Array.isArray(profile.personDescriptions)) {
        for (const desc of profile.personDescriptions) {
          if (desc && typeof desc === 'object' && desc.$type$ === 'OrganisationName' && desc.name) {
            return `Organization: ${desc.name}`;
          }
        }
      }
      
      // 4. Use creation date as last resort if available
      if (profile.created) {
        const date = new Date(profile.created);
        return `Added ${date.toLocaleDateString()}`;
      } else if (profile.data?.created) {
        const date = new Date(profile.data.created);
        return `Added ${date.toLocaleDateString()}`;
      }
      
      return undefined;
    } catch (error) {
      console.error('[ContactList] Error in getContactDescription:', error);
      return undefined;
    }
  };

  const meContact = me;

  // Render "Me" contact section
  const MeContactSection = React.memo(({ meContact }: { meContact: SomeonePreview | null }) => {
    const [description, setDescription] = useState<string | undefined>(undefined);
    
    useEffect(() => {
      const loadDescription = async () => {
        if (!meContact) return;
        
        try {
          const desc = await getContactDescription(meContact.mainProfile);
          setDescription(desc);
        } catch (error) {
          console.error('Error getting contact description:', error);
        }
      };
      
      loadDescription();
    }, [meContact]);
    
    if (!meContact) return null;
    
    return (
      <>
        <List.Subheader>{t('meContact')}</List.Subheader>
        <List.Item
          title={meContact.name}
          description={description}
          left={props => renderAvatar(props, meContact)}
          right={props => <List.Icon {...props} icon="account" />}
          onPress={() => handleContactPress(meContact)}
        />
        <Divider />
      </>
    );
  });

  // Define theme-dependent styles inside the component
  const dynamicStyles = {
    emptyText: {
      color: theme.colors.onSurfaceVariant,
    },
  };

  const handleRetry = useCallback(() => {
    loadContacts();
  }, [loadContacts]);

  // Create a separate ContactItem component
  const ContactItem = React.memo(({ 
    item, 
    onPress,
    renderAvatar 
  }: { 
    item: SomeonePreview, 
    onPress: (someone: SomeonePreview) => void,
    renderAvatar: (props: any, contact: SomeonePreview) => React.ReactNode
  }) => {
    const [description, setDescription] = useState<string | undefined>(undefined);
    
    // Get description asynchronously
    useEffect(() => {
      const loadDescription = async () => {
        try {
          const desc = await getContactDescription(item.mainProfile);
          setDescription(desc);
        } catch (error) {
          console.error(`Error getting description for contact ${item.name}:`, error);
        }
      };
      
      loadDescription();
    }, [item.mainProfile, item.name]);
    
    return (
      <List.Item
        title={item.name}
        description={description}
        left={props => renderAvatar(props, item)}
        onPress={() => onPress(item)}
      />
    );
  });

  return (
    <View style={styles.container}>
      <Searchbar
        placeholder={t('searchContacts')}
        onChangeText={setSearchQuery}
        value={searchQuery}
        style={styles.searchBar}
        iconColor={theme.colors.primary}
      />
      
      {error ? (
        <View style={styles.centerContainer}>
          <Text style={styles.errorText}>{error}</Text>
          <Button 
            onPress={handleRetry} 
            mode="contained" 
            icon="refresh"
            style={styles.button}
          >
            {t('retry')}
          </Button>
        </View>
      ) : (
        <>
          <FlatList
            data={filteredContacts}
            keyExtractor={(item) => item.model.idHash}
            renderItem={({ item }) => (
              <ContactItem 
                item={item} 
                onPress={handleContactPress}
                renderAvatar={renderAvatar}
              />
            )}
            ListHeaderComponent={<MeContactSection meContact={meContact} />}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={[styles.emptyText, dynamicStyles.emptyText]}>
                  {searchQuery ? t('noSearchResults') : t('noContacts')}
                </Text>
              </View>
            }
          />
          
          <View style={styles.buttonContainer}>
            <Button
              mode="contained"
              icon="account-plus"
              onPress={handleAddContact}
              style={styles.button}
            >
              {t('addContact')}
            </Button>
          </View>
        </>
      )}
    </View>
  );
}

// Define styles
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  searchBar: {
    margin: 8,
    elevation: 2,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  errorText: {
    marginBottom: 16,
    fontSize: 16,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 16,
    textAlign: 'center',
  },
  buttonContainer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(0, 0, 0, 0.1)',
  },
  button: {
    marginTop: 8,
  },
  avatarContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#ccc',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  avatarText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#fff',
  },
});
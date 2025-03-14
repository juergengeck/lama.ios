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
import { getObjectByIdHash, getCurrentVersion } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { SHA256Hash, SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type AIAssistantModel from '../../models/AIAssistantModel';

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
    };
    modelName?: string;
    email?: string;
    organization?: string;
    isAI?: boolean;
    created?: number | string;
  };
  architecture?: string;
  modelType?: string;
  created?: number;
}

// Extended ProfileModel that includes methods not in the original type definitions
interface ExtendedProfileModel extends ProfileModel {
  getCommunicationEndpointsWithType?: (type: string) => Promise<any[]>;
}

// Helper type for internal use only - not exposed in the component interface
type SomeoneModelWithMethods = SomeoneModel & {
  getMainProfileDisplayName(): Promise<string>;
  mainProfile(): Promise<ExtendedProfileModel>;
  profiles(): Promise<ExtendedProfileModel[]>;
  leuteModel?: any;
  personId?: SHA256IdHash<Person>;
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
 * Check if a profile belongs to an AI/LLM assistant
 * This is a local implementation that doesn't require importing from AIAssistantModel
 * 
 * @param profile The profile to check
 * @returns True if the profile is an AI profile
 */
async function isAIProfileAsync(profile: ProfileModel): Promise<boolean> {
  // No profile, not an AI
  if (!profile) {
    return false;
  }

  // Check for AI flag in profile data
  if (profile.data && profile.data.ai === true) {
    return true;
  }
  
  // Check for AI/LLM objects in person descriptions
  if (profile.personDescriptions && Array.isArray(profile.personDescriptions)) {
    // Check for AIPersonDescription type
    const hasAIDescription = profile.personDescriptions.some(
      (desc: any) => desc && (desc.$type$ === 'AIPersonDescription' || (desc.ai === true && desc.llm))
    );
    
    if (hasAIDescription) {
      return true;
    }
    
    // Check for LLM object directly
    const hasLLM = profile.personDescriptions.some(
      (desc: any) => desc && desc.$type$ === 'LLM'
    );
    
    if (hasLLM) {
      return true;
    }
  }
  
  // Check email patterns associated with AI models
  if (profile.communicationEndpoints && Array.isArray(profile.communicationEndpoints)) {
    const hasAIEmail = profile.communicationEndpoints.some((endpoint: any) => {
      if (endpoint && endpoint.$type$ === 'Email' && endpoint.email) {
        const email = endpoint.email.toLowerCase();
        return email.endsWith('@ai.assistant') || 
                email.endsWith('@ai.model') || 
                email.includes('assistant') || 
                email.includes('model') || 
                email.includes('ai-');
      }
      return false;
    });
    
    if (hasAIEmail) {
      return true;
    }
  }
  
  // Not detected as AI
  return false;
}

export default function ContactList({ leuteModel, channelManager, aiModel }: ContactListProps) {
  const { t } = useTranslation('contacts');
  const router = useRouter();
  const theme = useTheme();
  const [me, setMe] = useState<SomeonePreview | null>(null);
  const [others, setOthers] = useState<SomeonePreview[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  /**
   * Get display name for a Someone object
   * Will throw errors if data is missing or invalid
   */
  const getDisplayName = useCallback(async (someoneModel: SomeoneModelWithMethods): Promise<string> => {
    try {
      // First try the standard method
      const displayName = await someoneModel.getMainProfileDisplayName();
      if (displayName && displayName !== 'undefined') {
        return displayName;
      }
      
      // If that fails, try getting the name directly from the profile
      const profile = await someoneModel.mainProfile();
      if (!profile) {
        throw new Error('No main profile found');
      }
      
     // // get the profile version hash - removed because getObjectFromIdHash is not defined
     // const profileVersion = getObjectFromIdHash(profile.idHash);

      // Try getting PersonName from personDescriptions
      if (profile.descriptionsOfType) {
        const names = profile.descriptionsOfType('PersonName');
        if (names && names.length > 0 && names[0].name) {
          return names[0].name;
        }
      }
      
      // Try getting name from profile data
      if (profile.data?.name) {
        return profile.data.name;
      }
      
      // Check if it's an AI profile and use LLM name
      if (profile.data?.llm?.name) {
        return profile.data.llm.name;
      }
      
      // Try getting email as fallback - prioritizing this higher
      if (profile.getCommunicationEndpointsWithType) {
        try {
          const emails = await profile.getCommunicationEndpointsWithType('Email');
          if (emails && emails.length > 0 && emails[0].email) {
            // Just return the part before @ for a cleaner display
            const emailName = emails[0].email.split('@')[0];
            // Convert first letter to uppercase for a nicer display
            return emailName.charAt(0).toUpperCase() + emailName.slice(1);
          }
        } catch (error) {
          console.log('[ContactList] Error getting email endpoints:', error);
        }
      }
      
      // Direct check on profile.data.email as another way to get email
      if (profile.data?.email) {
        const emailName = profile.data.email.split('@')[0];
        return emailName.charAt(0).toUpperCase() + emailName.slice(1);
      }
      
      // Use personId as last resort before the generic fallback
      if (someoneModel.personId) {
        return `Contact ${someoneModel.personId.substring(0, 8)}`;
      }
      
      // If all else fails, return a fallback name
      return 'Unnamed Contact';
    } catch (error) {
      console.error(`[ContactList] Error getting display name for contact:`, error);
      return 'Unnamed Contact';
    }
  }, []);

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

  // Load contacts directly from the local database
  const loadContacts = useCallback(async () => {
    console.log('[ContactList] Loading contacts...');
    setError(null);
    
    try {
      // Get my contact information
      console.log('[ContactList] Getting current user...');
      const meModel = await leuteModel.me();
      
      if (!meModel) {
        throw new Error('Failed to get current user model');
      }
      
      // Get the profile ID hash first
      const profileIdHash = await meModel.mainProfile();
      
      if (!profileIdHash) {
        throw new Error('Failed to get main profile ID for current user');
      }
      
      console.log(`[ContactList] Got profile ID hash: ${profileIdHash.idHash}, now loading version info...`);
      
      // STRAIGHT APPROACH: Get the raw version data directly 
      const result = await getObjectByIdHash(profileIdHash.idHash);
      
      // Get the current version directly
      const currentVersion = await getCurrentVersion(profileIdHash.idHash);
      
      console.log(`[ContactList] DIRECT VERSION DATA:`, {
        result: result, 
        resultJson: JSON.stringify(result),
        currentVersion: currentVersion,
        currentVersionJson: currentVersion ? JSON.stringify(currentVersion) : "null"
      });
      
      // Cast the result to the expected type for compatibility
      const mainProfile = result.obj as unknown as ProfileModel;
      
      // Create the me contact entry
      setMe({
        name: await getDisplayName(meModel as SomeoneModelWithMethods),
        mainProfile,
        model: meModel as unknown as SomeoneModel,
        avatar: undefined
      });
      
      // Load other contacts
      console.log('[ContactList] Loading contacts...');
      const othersModels = await leuteModel.others();
      
      console.log(`[ContactList] Found ${othersModels.length} contacts, processing...`);
      
      // Process and convert to contact previews - allow each contact to completely fail if it's broken
      const contactPromises = othersModels.map(async (someoneModel) => {
        try {
          console.log(`[ContactList] Processing contact with ID: ${someoneModel.idHash}`);
          
          // Load the profile directly from the SomeoneModel - this already uses constructFromLatestVersion internally
          const profile = await (someoneModel as SomeoneModelWithMethods).mainProfile();
          
          if (!profile) {
            console.error(`[ContactList] No profile found for contact ${someoneModel.idHash}`);
            throw new Error(`No profile found for contact ${someoneModel.idHash}`);
          }
          
          console.log(`[ContactList] Successfully loaded profile for contact ${someoneModel.idHash}`);
          
          // Log the loaded profile structure for debugging
          console.log(`[ContactList] Profile details:`, {
            idHash: profile.idHash,
            personDescriptionsCount: Array.isArray(profile.personDescriptions) ? profile.personDescriptions.length : 0,
            communicationEndpointsCount: Array.isArray(profile.communicationEndpoints) ? profile.communicationEndpoints.length : 0,
            hasData: profile.data ? 'yes' : 'no',
            dataFields: profile.data ? Object.keys(profile.data) : []
          });
          
          // Optional: Check if we need to inspect raw object version data
          if (profile.personDescriptions.length === 0 && profile.communicationEndpoints.length === 0) {
            console.log(`[ContactList] WARNING: Profile has no descriptions or endpoints, inspecting raw version data...`);
            
            // Get the profile ID hash first
            const profileIdHash = await (someoneModel as SomeoneModelWithMethods).mainProfile();
            
            // DIRECT APPROACH: Get the raw version data directly for debugging only
            const result = await getObjectByIdHash(profileIdHash.idHash);
            const currentVersion = await getCurrentVersion(profileIdHash.idHash);
            
            console.log(`[ContactList] DIRECT VERSION DATA for ${profileIdHash.idHash}:`, {
              resultObj: result.obj ? JSON.stringify(result.obj) : "null",
              hash: result.hash,
              status: result.status,
              timestamp: result.timestamp,
              currentVersionObj: currentVersion?.obj ? JSON.stringify(currentVersion.obj) : "null",
              currentVersionHash: currentVersion?.hash
            });
            
            // Log the actual Profile object structure
            if (result.obj) {
              const profileObj = result.obj;
              console.log(`[ContactList] Profile Object Properties for ${profileIdHash.idHash}:`, {
                type: profileObj.$type$,
                versionHash: profileObj.$versionHash$,
                profileId: profileObj.profileId,
                personId: profileObj.personId,
                owner: profileObj.owner,
                communicationEndpointCount: Array.isArray(profileObj.communicationEndpoint) ? profileObj.communicationEndpoint.length : 'not an array',
                personDescriptionCount: Array.isArray(profileObj.personDescription) ? profileObj.personDescription.length : 'not an array',
                hasValidStructure: 
                  profileObj.$type$ === 'Profile' && 
                  typeof profileObj.profileId === 'string' &&
                  Array.isArray(profileObj.communicationEndpoint) &&
                  Array.isArray(profileObj.personDescription)
              });
            }
          }
          
          // Get the contact display name
          const name = await getDisplayName(someoneModel as SomeoneModelWithMethods);
          console.log(`[ContactList] Resolved display name for contact ${someoneModel.idHash}: "${name}"`);
          
          return {
            name,
            mainProfile: profile,
            model: someoneModel,
            avatar: undefined,
            isAI: await isAIProfileAsync(profile)
          } as SomeonePreview;
        } catch (contactError) {
          console.error(`[ContactList] Error processing contact ${someoneModel.idHash}:`, contactError);
          if (contactError instanceof Error && contactError.stack) {
            console.error(`[ContactList] Error stack:`, contactError.stack);
          }
          return null;
        }
      });
      
      // Filter out failed contacts
      const contacts = (await Promise.all(contactPromises)).filter(a => a !== null) as SomeonePreview[];
      
      console.log(`[ContactList] Processed ${contacts.length} valid contacts`);
      setOthers(contacts);
    } catch (error) {
      console.error('[ContactList] Error loading contacts:', error);
      setError(`Failed to load contacts: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, [leuteModel, getDisplayName]);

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
  const getContactDescription = async (profile: ExtendedProfileModel): Promise<string | undefined> => {
    try {
      // First check if it's an AI profile
      if (aiModel) {
        const isAI = await isAIProfileAsync(profile);
        if (isAI) {
          // For AI profiles, use the model name or other AI identifiers
          const profileData = profile as unknown as ProfileData;
          
          // Try different paths to get AI description
          if (profileData.data?.llm?.modelName) {
            return profileData.data.llm.modelName;
          } else if (profileData.data?.llm?.name) {
            return `AI: ${profileData.data.llm.name}`;
          } else if (profileData.data?.modelName) {
            return profileData.data.modelName;
          } else if (profileData.modelType) {
            return `AI (${profileData.modelType})`;
          } else if (profileData.architecture) {
            return profileData.architecture;
          } else if (profileData.data?.llm?.provider) {
            return `AI by ${profileData.data.llm.provider}`;
          }
          
          return 'AI Assistant';
        }
      }
      
      // For regular profiles, try multiple approaches to get contact info
      
      // 1. Try profile.data direct properties
      if (profile.data?.email) {
        return profile.data.email;
      } else if (profile.data?.organization) {
        return profile.data.organization;
      }
      
      // 2. Try communication endpoints for email
      if (profile.getCommunicationEndpointsWithType) {
        try {
          const emails = await profile.getCommunicationEndpointsWithType('Email');
          if (emails && emails.length > 0 && emails[0].email) {
            return emails[0].email;
          }
        } catch (error) {
          console.log('[ContactList] Error getting email endpoints:', error);
        }
      }
      
      // 3. Try organization from person descriptions
      if (profile.descriptionsOfType) {
        try {
          const orgs = profile.descriptionsOfType('OrganisationName');
          if (orgs && orgs.length > 0 && orgs[0].name) {
            return `Organization: ${orgs[0].name}`;
          }
        } catch (error) {
          console.log('[ContactList] Error getting organization:', error);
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
          const desc = await getContactDescription(meContact.mainProfile as ExtendedProfileModel);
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
          const desc = await getContactDescription(item.mainProfile as ExtendedProfileModel);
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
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
import { Searchbar, useTheme, Text, Divider, List, Button, Menu, IconButton } from 'react-native-paper';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { SHA256IdHash, SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type AIAssistantModel from '../../models/AIAssistantModel';
import { getProfileDisplayName } from '../../utils/contactUtils';
import { routes } from '../../../app/routes';
import LamaIcon from '@src/assets/images/lama.one.svg';
import { AppModel } from '../../models/AppModel';
import { useAppModel } from '../../hooks/useAppModel';
import { detectAndFixDuplicateContacts } from '../../utils/contactUtils';
import VerifiableCredentialExport from './VerifiableCredentialExport';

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

/**
 * Extended SomeoneModel interface with the methods we need
 * to work around TypeScript definition limitations
 */
interface SomeoneModelWithMethods extends Omit<SomeoneModel, 'mainIdentity'> {
  mainProfile(): Promise<ProfileModel>;
  mainIdentity?: () => Promise<SHA256IdHash<Person>>;
  personId?: SHA256IdHash<Person>;
}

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
   * AIAssistantModel for AI contact identification
   */
  aiModel: AIAssistantModel;
}

// Update the SomeonePreview interface to use our extended SomeoneModel
interface SomeonePreview {
  name: string;
  mainProfile: ProfileModel;
  model: SomeoneModelWithMethods;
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
 * Checks if a profile is an AI model (LLM assistant)
 * Only uses the direct personId check via AIAssistantModel.isAIContact
 */
const isAIProfileAsync = async (profile: ProfileModel, aiAssistant: AIAssistantModel): Promise<boolean> => {
  try {
    // Get the person ID from the profile
    const personId = profile.personId;
    if (!personId) {
      console.log(`[ContactList:isAIProfileAsync] Profile ${profile.idHash} has no person ID`);
      return false;
    }
    
    // Check directly using the AI assistant model
    const isAI = aiAssistant.isAIContact(personId);
    console.log(`[ContactList:isAIProfileAsync] aiAssistant.isAIContact result for ${personId}: ${isAI}`);
    return isAI;
  } catch (error) {
    console.error('[ContactList:isAIProfileAsync] Error checking if profile is AI:', error);
    return false;
  }
};

/**
 * Checks if a contact is the current user
 */
const isCurrentUser = async (contact: SomeoneModel, leuteModel: LeuteModel): Promise<boolean> => {
  try {
    const me = await leuteModel.me();
    if (!me || !contact) return false;
    return (me as any).idHash === (contact as any).idHash;
  } catch (e) {
    console.error('[ContactList:isCurrentUser] Error checking if contact is current user:', e);
    return false;
  }
};

/**
 * Gets a display name for a contact
 * Uses ONE's built-in methods for retrieving display names from profiles
 * Falls back to "You" for the current user profile if no name is found
 */
const getDisplayName = async (contact: SomeoneModel, leuteModel?: LeuteModel): Promise<string> => {
  try {
    // Get the profile from the contact
    const profile = await contact.mainProfile();
    
    if (!profile) {
      throw new Error(`Contact ${(contact as any).idHash} has no main profile`);
    }
    
    // Check if this is the current user's profile (owner)
    const isOwner = leuteModel && await isCurrentUser(contact, leuteModel);
    if (isOwner) {
      // Try to get a proper name for the owner first
      try {
        const displayName = await getProfileDisplayName(profile, {
          fallbackName: "Your Contact", 
          fallbackToEmail: true
        });
        return displayName !== "Your Contact" ? displayName : "You";
      } catch (e) {
        console.log(`[ContactList:getDisplayName] Using default name for current user`);
        return "You";
      }
    }
    
    // For other contacts, try using the utility function first
    try {
      const displayName = await getProfileDisplayName(profile, {
        fallbackName: "",
        fallbackToEmail: true
      });
      if (displayName) return displayName;
    } catch (e) {
      console.log(`[ContactList:getDisplayName] Error using getProfileDisplayName: ${e}`);
    }
    
    // Try to find a name in personDescriptions
    if (profile.personDescriptions && Array.isArray(profile.personDescriptions)) {
      for (const desc of profile.personDescriptions) {
        // Check if it's an object or a hash reference
        if (typeof desc === 'object' && desc.$type$ === 'PersonName' && desc.name) {
          return desc.name;
        }
        
        // If it's a hash reference, we need to load it
        if (typeof desc === 'string') {
          try {
            const descObj = await getObject(desc as SHA256Hash<any>);
            if (descObj && descObj.$type$ === 'PersonName' && descObj.name) {
              return descObj.name;
            }
          } catch (e) {
            console.log(`[ContactList:getDisplayName] Error loading description object: ${e}`);
          }
        }
      }
    }
    
    // If we couldn't find a name through the normal means, use the built-in method if available
    if (typeof contact.getMainProfileDisplayName === 'function') {
      const name = await contact.getMainProfileDisplayName();
      if (name) {
        return name;
      }
    }
    
    // If we get here, there's no name available - return fallback
    return isOwner ? "You" : "Unnamed Contact";
  } catch (error) {
    console.error(`[ContactList:getDisplayName] Error getting display name for contact ${(contact as any).idHash}:`, error);
    return "Unnamed Contact"; // Fallback rather than throwing
  }
};

export default function ContactList({ leuteModel, channelManager, aiModel }: ContactListProps) {
  const { t } = useTranslation('contacts');
  const router = useRouter();
  const theme = useTheme();
  
  const [me, setMe] = useState<ExtendedSomeonePreview | null>(null);
  const [others, setOthers] = useState<ExtendedSomeonePreview[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [menuVisible, setMenuVisible] = useState<string | null>(null);
  const [isFixingContacts, setIsFixingContacts] = useState(false);
  const [diagnosisResult, setDiagnosisResult] = useState<any>(null);
  const [selectedContactForCredentials, setSelectedContactForCredentials] = useState<ExtendedSomeonePreview | null>(null);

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
      
      // Check if LeuteModel is ready before proceeding
      if (!leuteModel || !leuteModel.state || leuteModel.state.currentState !== 'Initialised') {
        console.error('[ContactList] LeuteModel is not initialized yet');
        setError('Contact system is not ready yet. Please try again in a moment.');
        return;
      }
      
      // Get current user first
      console.log('[ContactList] Getting current user...');
      const meModel = await leuteModel.me() as unknown as SomeoneModelWithMethods;
      if (meModel) {
        // Create a profile preview for the current user
        try {
          const meProfile = await meModel.mainProfile();
          console.log(`[ContactList] Got profile with ID: ${meProfile.idHash}`);
          
          // Check if aiModel is ready before using it
          let isAI = false;
          try {
            if (aiModel && aiModel.isReady && typeof aiModel.isReady === 'function' && aiModel.isReady()) {
              isAI = await isAIProfileAsync(meProfile, aiModel);
              console.log(`[ContactList:isAIProfileAsync] Profile ${meProfile.idHash} is ${isAI ? '' : 'NOT '}an AI model`);
            } else {
              console.log('[ContactList] AIAssistantModel not ready, skipping AI check');
            }
          } catch (aiError) {
            console.warn('[ContactList] Error checking AI status, continuing without AI detection:', aiError);
          }
          
          // Use proper personId
          const myPersonId = meModel.personId || (meModel.mainIdentity && typeof meModel.mainIdentity === 'function' ? await meModel.mainIdentity() : undefined);
          
          // Get display name
          let name;
          if (myPersonId) {
            name = await getDisplayName(meModel, leuteModel);
          } else {
            name = 'Me';
          }
          
          // Set the current user's details
          setMe({
            name,
            mainProfile: meProfile,
            model: meModel,
            isAI,
          });
        } catch (error) {
          console.error('[ContactList] Error getting current user profile:', error);
        }
      }
      
      // Now load all contacts
      console.log('[ContactList] Loading contacts...');
      let contacts = await leuteModel.others();
      console.log(`[ContactList] Found ${contacts.length} contacts`);
      
      // Process each contact to create a preview
      const contactPreviews: ExtendedSomeonePreview[] = [];
      for (const contact of contacts) {
        try {
          // Get the personId using mainIdentity() method instead of property access
          const typedContact = contact as unknown as SomeoneModelWithMethods;
          let personId: SHA256IdHash<Person> | undefined;

          // First try to get personId using mainIdentity() method
          try {
            if (typedContact.mainIdentity && typeof typedContact.mainIdentity === 'function') {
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
          
          // Use the aiAssistant from instance for AI checks
          let isAI = false;
          try {
            // Check if aiModel is ready before using it
            if (aiModel && aiModel.isReady && typeof aiModel.isReady === 'function' && aiModel.isReady()) {
              isAI = await isAIProfileAsync(profile, aiModel);
              console.log(`[ContactList:isAIProfileAsync] Profile ${profile.idHash} is ${isAI ? '' : 'NOT '}an AI model`);
            } else {
              console.log(`[ContactList] AIAssistantModel not ready for contact ${contact.idHash}, skipping AI check`);
            }
          } catch (aiError) {
            console.warn(`[ContactList] Error checking AI status for ${contact.idHash}, continuing without AI detection:`, aiError);
          }
          
          // Get the display name for this contact using aiAssistant directly
          let name;
          try {
            name = await getDisplayName(typedContact, leuteModel);
          } catch (e: unknown) {
            console.error(`[ContactList] Error getting display name for ${contact.idHash}:`, e);
            // Propagate the error instead of falling back to a hash
            const errorMessage = e instanceof Error ? e.message : String(e);
            throw new Error(`Failed to get display name for contact ${contact.idHash}: ${errorMessage}`);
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
            isAI,
          });
        } catch (error) {
          console.error(`[ContactList] Error processing contact:`, error);
        }
      }
      
      console.log(`[ContactList] Processed ${contactPreviews.length} valid contacts`);
      console.log(`[ContactList] Contact names:`, contactPreviews.map(c => ({ 
        name: c.name, 
        personId: c.model.personId, 
        profileId: c.mainProfile.idHash,
        isAI: c.isAI
      })));
      
      // Set the processed contacts
      setOthers(contactPreviews);
      
      // Diagnostic logging - print the personId for each contact
      console.log("======= CONTACT DIAGNOSTIC LOG =======");
      console.log(`Total contacts found: ${contactPreviews.length}`);
      
      // Group contacts by Person ID for analysis
      const personIdGroups = new Map();
      
      // Count by Person ID
      for (const preview of contactPreviews) {
        try {
          // Get Person ID for this contact
          const someone = preview.model as SomeoneModelWithMethods;
          let personId = '<unknown>';
          
          if (someone.mainIdentity && typeof someone.mainIdentity === 'function') {
            const id = await someone.mainIdentity();
            personId = id ? id.toString() : '<unknown>';
          } else if (someone.personId) {
            personId = someone.personId.toString();
          }
          
          // Add to group
          if (!personIdGroups.has(personId)) {
            personIdGroups.set(personId, []);
          }
          personIdGroups.get(personId).push({
            someoneId: someone.idHash,
            name: preview.name,
            isAI: preview.isAI
          });
        } catch (error) {
          console.error('Error getting Person ID:', error);
        }
      }
      
      // Print all person groups
      console.log("Person ID groups (duplicate contacts have same Person ID):");
      for (const [personId, contacts] of personIdGroups.entries()) {
        console.log(`Person ID: ${personId}`);
        console.log(`  Has ${contacts.length} Someone objects`);
        for (const contact of contacts) {
          console.log(`  - Someone ID: ${contact.someoneId} | Name: ${contact.name} | AI: ${contact.isAI ? 'YES' : 'No'}`);
        }
      }
      
      // Check for AI contacts specifically
      const aiContacts = contactPreviews.filter(c => c.isAI);
      console.log(`AI Contacts Found: ${aiContacts.length}`);
      for (const ai of aiContacts) {
        console.log(`- AI: ${ai.name} | Someone ID: ${ai.model.idHash}`);
      }
      
      console.log("======= END DIAGNOSTIC LOG =======");
    } catch (error) {
      console.error('[ContactList] Error loading contacts:', error);
      setError('Failed to load contacts');
    }
  }, [leuteModel, channelManager, aiModel]);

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
  const renderAvatar = (props: any, contact: ExtendedSomeonePreview) => {
    // Check if this is an AI contact
    const isAI = contact.isAI;
    
    if (isAI) {
      // Use a simple color background with a label for AI contacts
      // SVG is causing rendering issues, so we'll use a basic View with text "AI" for now
      return (
        <View style={[styles.avatarContainer, { backgroundColor: theme.colors.primary }]}>
          <Text style={styles.avatarText}>AI</Text>
        </View>
      );
    } else if (contact.avatar) {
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

  const handleContactPress = useCallback((someone: ExtendedSomeonePreview) => {
    router.push({
      pathname: `${routes.screens.contactDetails}/${someone.model.idHash}`,
    });
  }, [router]);

  const handleAddContact = useCallback(() => {
    router.push(routes.screens.addContact);
  }, [router]);

  // Handler for creating a topic with a contact
  const handleCreateTopic = useCallback(async (contact: ExtendedSomeonePreview) => {
    setMenuVisible(null);
    
    try {
      // Get the personId for this contact
      const personId = await contact.model.mainIdentity?.();
      if (!personId) {
        throw new Error(`Contact ${contact.name} has no person ID`);
      }
      
      console.log(`[ContactList] Creating topic with contact ${contact.name} (${personId})`);
      
      // Get current user's personId - try multiple approaches
      let myPersonId;
      
      // Try from leuteModel.me()
      console.log(`[ContactList] Getting personId from leuteModel.me()`);
      try {
        const me = await leuteModel.me();
        console.log(`[ContactList] Got me from leuteModel:`, me);
        
        if (me) {
          // Try direct property
          if (me.personId) {
            console.log(`[ContactList] Using personId property: ${me.personId}`);
            myPersonId = me.personId;
          } 
          // Try mainIdentity method
          else if (typeof me.mainIdentity === 'function') {
            console.log(`[ContactList] Using mainIdentity method`);
            myPersonId = await me.mainIdentity();
            console.log(`[ContactList] Got personId from mainIdentity: ${myPersonId}`);
          }
          // Try getting from mainProfile
          else if (typeof me.mainProfile === 'function') {
            console.log(`[ContactList] Using mainProfile method`);
            const profile = await me.mainProfile();
            if (profile && profile.personId) {
              console.log(`[ContactList] Got personId from mainProfile: ${profile.personId}`);
              myPersonId = profile.personId;
            }
          }
        }
      } catch (meError) {
        console.error(`[ContactList] Error getting me:`, meError);
      }
      
      if (!myPersonId) {
        // Final fallback - use hard-coded instance owner information
        // This is a last resort when all other methods fail
        console.warn(`[ContactList] All personId retrieval methods failed, using instance owner fallback`);
        
        // Try getting it from any 'me' contact in the list
        if (me && me.model && typeof me.model.mainIdentity === 'function') {
          myPersonId = await me.model.mainIdentity();
          console.log(`[ContactList] Got instance owner personId from me contact: ${myPersonId}`);
        }
      }
      
      if (!myPersonId) {
        throw new Error('Could not get current user personId');
      }
      
      console.log(`[ContactList] Using myPersonId: ${myPersonId} for topic creation`);
      
      // Navigate to the new topic screen with contact info
      router.push({
        pathname: '/(screens)/topics/new',
        params: {
          contactId: contact.model.idHash,
          contactPersonId: personId,
          contactName: contact.name,
          myPersonId: typeof myPersonId === 'string' ? myPersonId : String(myPersonId)
        }
      });
    } catch (error) {
      console.error('[ContactList] Error creating topic with contact:', error);
      // We want to see the exact error for debugging
      alert(`Failed to create topic: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, [leuteModel, router, me]);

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

  // Add handler for showing LLM details
  const handleShowDetails = useCallback(async (contact: ExtendedSomeonePreview) => {
    setMenuVisible(null);
    
    try {
      // Get the profile data
      const profile = contact.mainProfile;
      const profileData = profile.data;
      
      // Try to get LLM info from profile data
      let llmInfo = '';
      
      if (profileData?.llm?.name) {
        llmInfo += `Model: ${profileData.llm.name}\n`;
      }
      if (profileData?.llm?.provider) {
        llmInfo += `Provider: ${profileData.llm.provider}\n`;
      }
      if (profileData?.modelName) {
        llmInfo += `Model Name: ${profileData.modelName}\n`;
      }
      if (profileData?.modelType) {
        llmInfo += `Model Type: ${profileData.modelType}\n`;
      }
      if (profileData?.architecture) {
        llmInfo += `Architecture: ${profileData.architecture}\n`;
      }
      
      // Get the model info directly from the AI assistant
      const personId = await contact.model.mainIdentity();
      if (personId && aiModel.isAIContact(personId)) {
        // The model name is available in the logs when isAIContact is called
        llmInfo += `\nModel Details:\n`;
        
        // Try to get model path and load additional info if we have an LLMManager
        if (aiModel.llmManager) {
          try {
            const models = await aiModel.llmManager.listModels();
            const model = models.find(m => m.personId && m.personId.toString() === personId.toString());
            
            if (model) {
              if (model.name) llmInfo += `Name: ${model.name}\n`;
              if (model.architecture) llmInfo += `Architecture: ${model.architecture}\n`;
              if (model.parameters) llmInfo += `Parameters: ${model.parameters}\n`;
              if (model.contextLength) llmInfo += `Context Length: ${model.contextLength}\n`;
              if (model.quantization) llmInfo += `Quantization: ${model.quantization}\n`;
            }
          } catch (e) {
            console.log('Could not load additional model info:', e);
          }
        }
      }
      
      // Show the info in an alert
      if (llmInfo) {
        alert(llmInfo);
      } else {
        alert('No model details available');
      }
    } catch (error) {
      console.error('Error showing LLM details:', error);
      alert('Failed to load model details');
    }
  }, [aiModel]);

  // Custom component to render the three-dots menu
  const renderContactMenu = useCallback((contact: ExtendedSomeonePreview) => {
    return (
      <View style={styles.rightComponentContainer}>
        {contact.isAI && <List.Icon icon="robot" color={theme.colors.primary} />}
        
        <Menu
          visible={menuVisible === contact.model.idHash}
          onDismiss={() => setMenuVisible(null)}
          anchor={
            <IconButton
              icon="dots-vertical"
              size={20}
              onPress={() => setMenuVisible(contact.model.idHash)}
            />
          }
        >
          <Menu.Item 
            title={t('contextMenu.createTopic')} 
            leadingIcon="message-text" 
            onPress={() => handleCreateTopic(contact)} 
          />
          <Menu.Item 
            title={t('details.edit')} 
            leadingIcon="pencil" 
            onPress={() => {
              setMenuVisible(null);
              router.push(`/(screens)/contacts/edit/${contact.model.idHash}`);
            }} 
          />
          {contact.isAI && (
            <Menu.Item
              title="Details"
              leadingIcon="information"
              onPress={() => handleShowDetails(contact)}
            />
          )}
          
          {/* Add verifiable credential export option */}
          <Menu.Item
            title={t('verifiableCredentials.export')}
            leadingIcon="certificate"
            onPress={() => {
              setMenuVisible(null);
              setSelectedContactForCredentials(contact);
            }}
          />
        </Menu>
      </View>
    );
  }, [menuVisible, t, handleCreateTopic, router, theme.colors.primary, handleShowDetails]);

  // Updated MeContactSection to include the three-dots menu
  const MeContactSection = React.memo(({ meContact }: { meContact: ExtendedSomeonePreview | null }) => {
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
        <List.Subheader style={styles.listSubheader}>{t('me')}</List.Subheader>
        <List.Item
          title={meContact.name}
          description={description}
          left={props => renderAvatar(props, meContact)}
          right={() => renderContactMenu(meContact)}
          onPress={() => handleContactPress(meContact)}
          style={styles.listItem}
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

  // Updated ContactItem to use the shared renderContactMenu function
  const ContactItem = React.memo(({ item, onPress }: { item: ExtendedSomeonePreview; onPress: (contact: ExtendedSomeonePreview) => void }) => {
    const [description, setDescription] = useState<string | undefined>(undefined);
    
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
        right={() => renderContactMenu(item)}
        onPress={() => onPress(item)}
        style={styles.listItem}
      />
    );
  });

  /**
   * Run contact diagnostics and fix duplicate contacts
   */
  const handleFixContacts = useCallback(async () => {
    try {
      setIsFixingContacts(true);
      console.log('[ContactList] Running contact diagnostics and fix');
      
      // Run the diagnostic utility
      const result = await detectAndFixDuplicateContacts(leuteModel);
      console.log('[ContactList] Diagnosis complete:', result);
      
      // Show results to the user
      setDiagnosisResult(result);
      
      // Refresh contacts list
      await loadContacts();
      
      // Reset diagnosis result after a delay
      setTimeout(() => {
        setDiagnosisResult(null);
      }, 5000);
    } catch (error) {
      console.error('[ContactList] Error fixing contacts:', error);
      alert(`Error fixing contacts: ${error instanceof Error ? error.message : 'unknown error'}`);
    } finally {
      setIsFixingContacts(false);
    }
  }, [leuteModel, loadContacts]);

  return (
    <View style={styles.container}>
      <Searchbar
        placeholder={t('list.search')}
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
              />
            )}
            ListHeaderComponent={<MeContactSection meContact={meContact} />}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={[styles.emptyText, dynamicStyles.emptyText]}>
                  {searchQuery ? t('noResults') : t('noContacts')}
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
              {t('add_contact.add')}
            </Button>
            
            <Button
              mode="outlined"
              icon="account-check"
              onPress={handleFixContacts}
              style={styles.button}
              loading={isFixingContacts}
              disabled={isFixingContacts}
            >
              {isFixingContacts ? 'Fixing...' : 'Fix Contacts'}
            </Button>
          </View>
          
          {diagnosisResult && (
            <View style={styles.diagnosisContainer}>
              <Text style={styles.diagnosisText}>
                Fixed {diagnosisResult.duplicatesFixed} duplicates, {diagnosisResult.namesFixed} missing names
              </Text>
            </View>
          )}
          
          {selectedContactForCredentials && (
            <VerifiableCredentialExport
              personId={selectedContactForCredentials.model.personId as SHA256IdHash<Person>}
              visible={!!selectedContactForCredentials}
              onDismiss={() => setSelectedContactForCredentials(null)}
            />
          )}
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
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  button: {
    flex: 1,
    marginHorizontal: 4,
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
  rightComponentContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  listItem: {
    paddingLeft: 8, // Align with the search bar
  },
  listSubheader: {
    paddingLeft: 16, // Align with the search bar
  },
  diagnosisContainer: {
    padding: 8,
    backgroundColor: 'rgba(0, 120, 255, 0.1)',
    borderRadius: 4,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  diagnosisText: {
    fontSize: 14,
    textAlign: 'center',
  },
});
import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ActivityIndicator, ScrollView, Linking } from 'react-native';
import { Text, Button, Avatar, useTheme, Divider, IconButton, List } from 'react-native-paper';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useInstance } from '@src/providers/app';
import { Namespaces } from '@src/i18n/namespaces';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import ProfileModelClass from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { getObjectByIdHash, getCurrentVersion } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone.js';

// Debug Helper component
const DebugInfo = ({ title, data, expanded = false }: { title: string, data: any, expanded?: boolean }) => {
  const theme = useTheme();
  const [isExpanded, setIsExpanded] = useState(expanded);
  
  return (
    <View style={[styles.debugContainer, { borderColor: theme.colors.outline }]}>
      <Button 
        onPress={() => setIsExpanded(!isExpanded)} 
        mode="text" 
        compact 
        style={{ alignSelf: 'flex-start' }}
      >
        {title} {isExpanded ? '▼' : '▶'}
      </Button>
      
      {isExpanded && (
        <ScrollView style={styles.debugScrollView}>
          <Text style={{ fontFamily: 'monospace' }}>
            {typeof data === 'object' 
              ? JSON.stringify(data, (key, value) => {
                  // Special handling for circular references and functions
                  if (key === '$type$' || key === 'idHash' || key === 'personId') {
                    return String(value);
                  }
                  if (typeof value === 'function') {
                    return '[Function]';
                  }
                  return value;
                }, 2) 
              : String(data)}
          </Text>
        </ScrollView>
      )}
    </View>
  );
};

// Type definitions for person descriptions
interface PersonDescription {
  $type$: string;
  [key: string]: any;
}

interface ContactInfo {
  name: string | null;
  email: string | null;
  avatarUrl: string | null;
  phoneNumbers: {type: string; number: string}[];
  addresses: {type: string; address: string}[];
  organization: string | null;
}

export default function ContactDetailsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation(Namespaces.CONTACTS);
  const { instance } = useInstance();
  const { id } = useLocalSearchParams<{ id: string }>();
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contactInfo, setContactInfo] = useState<ContactInfo>({
    name: null,
    email: null,
    avatarUrl: null,
    phoneNumbers: [],
    addresses: [],
    organization: null
  });
  
  // Debug state
  const [debugInfo, setDebugInfo] = useState<{
    personId: string | null;
    someone: any | null;
    profile: any | null;
    personDescriptions: any[] | null;
    logs: string[];
    contactsList: any[] | null;
  }>({
    personId: null,
    someone: null,
    profile: null,
    personDescriptions: null,
    logs: ["Initializing contact details screen"],
    contactsList: null
  });
  
  const addDebugLog = (message: string) => {
    setDebugInfo(prev => ({
      ...prev,
      logs: [...prev.logs, `${new Date().toLocaleTimeString()}: ${message}`]
    }));
    console.log(`[ContactDetails] ${message}`);
  };
  
  // Add a helper function to log object properties in detail
  const logObjectDetails = (prefix: string, obj: any) => {
    addDebugLog(`${prefix} Raw object properties before processing:`);
    if (!obj) {
      addDebugLog(`${prefix} Object is null or undefined`);
      return;
    }
    
    // Check for $type$ property
    if (obj.$type$) {
      addDebugLog(`${prefix} Object has $type$ property: ${obj.$type$}`);
    } else {
      addDebugLog(`${prefix} Object is missing $type$ property - this might be a type issue`);
      
      // Log more raw details about the object
      try {
        const objKeys = Object.keys(obj);
        addDebugLog(`${prefix} Object keys: ${objKeys.join(', ')}`);
        
        // If it has a serialize method, try to see what it returns
        if (typeof obj.serialize === 'function') {
          const serialized = obj.serialize();
          addDebugLog(`${prefix} Serialized object: ${JSON.stringify(serialized)}`);
        }
        
        // If no $type$ property, check the prototype chain
        const proto = Object.getPrototypeOf(obj);
        if (proto) {
          const protoKeys = Object.getOwnPropertyNames(proto);
          addDebugLog(`${prefix} Prototype methods: ${protoKeys.join(', ')}`);
          
          // Check if constructor has relevant info
          if (obj.constructor && obj.constructor.name) {
            addDebugLog(`${prefix} Constructor name: ${obj.constructor.name}`);
          }
        }
        
        // Manual attempt to detect the type based on available properties/methods
        if (obj.identities && typeof obj.identities === 'function') {
          addDebugLog(`${prefix} Manually setting $type$ to 'Someone'`);
          obj.$type$ = 'Someone';
        } else if (obj.personDescriptions) {
          addDebugLog(`${prefix} Manually setting $type$ to 'Profile'`);
          obj.$type$ = 'Profile';
        }
      } catch (e) {
        addDebugLog(`${prefix} Error analyzing object: ${e}`);
      }
    }
  };
  
  useEffect(() => {
    async function loadContact() {
      addDebugLog(`Starting to load contact with ID: ${id}`);
      
      if (!instance?.leuteModel) {
        addDebugLog("Error: LeuteModel is not available");
        setError(t('details.errors.not_available'));
        setLoading(false);
        return;
      }
      
      try {
        // Try to get the Someone object for this contact
        const personId = id as SHA256IdHash<Person>;
        addDebugLog(`Using personId: ${personId}`);
        setDebugInfo(prev => ({ ...prev, personId: personId as string }));
        
        // Get all contacts - these are properly constructed Someone objects
        const contacts = await instance.leuteModel.others();
        addDebugLog(`Found ${contacts.length} contacts in leuteModel.others()`);
        setDebugInfo(prev => ({ ...prev, contactsList: contacts }));
        
        // Log all contacts for debugging with more detail
        contacts.forEach((contact: any, index: number) => {
          // Get all methods and properties
          const proto = Object.getPrototypeOf(contact) || {};
          const methods = Object.getOwnPropertyNames(proto);
          const props = Object.keys(contact);
          
          addDebugLog(`Contact #${index + 1} - idHash: ${contact.idHash}, type: ${contact.$type$}`);
          addDebugLog(`Contact #${index + 1} - Methods: ${methods.join(', ')}`);
          addDebugLog(`Contact #${index + 1} - Properties: ${props.join(', ')}`);
          
          // Add detailed logging for each contact
          if (contact.mainIdentity && typeof contact.mainIdentity === 'function') {
            try {
              const mainIdentity = contact.mainIdentity();
              addDebugLog(`Contact #${index + 1} - mainIdentity: ${mainIdentity}`);
            } catch (e) {
              addDebugLog(`Contact #${index + 1} - Error getting mainIdentity: ${e}`);
            }
          }
        });
        
        // First, try to find the contact in the others() list which should have proper Someone objects
        let someone = null;
        for (const contact of contacts) {
          if (contact.identities && typeof contact.identities === 'function') {
            const identities = contact.identities();
            if (identities) {
              for (const identity of identities) {
                if (identity === personId) {
                  someone = contact;
                  addDebugLog(`Found contact in contacts list with identity matching personId`);
                  break;
                }
              }
            }
            if (someone) break;
          }
        }
        
        // If not found in contacts, add to contacts and try again
        if (!someone) {
          addDebugLog("Contact not found in contacts list. Adding to contacts and trying again.");
          
          // Add to contacts
          try {
            // Cast to proper SHA256IdHash<Someone> type for addSomeoneElse
            // Need to cast to unknown first to satisfy TypeScript
            await instance.leuteModel.addSomeoneElse(personId as unknown as SHA256IdHash<Someone>);
            addDebugLog("Added person to contacts. Getting updated contacts list.");
            
            // Get updated contacts list
            const updatedContacts = await instance.leuteModel.others();
            addDebugLog(`Found ${updatedContacts.length} contacts after adding.`);
            
            // Try to find the contact again
            for (const contact of updatedContacts) {
              if (contact.identities && typeof contact.identities === 'function') {
                const identities = contact.identities();
                if (identities) {
                  for (const identity of identities) {
                    if (identity === personId) {
                      someone = contact;
                      addDebugLog(`Found contact in updated contacts list`);
                      break;
                    }
                  }
                }
                if (someone) break;
              }
            }
          } catch (addError) {
            addDebugLog(`Error adding person to contacts: ${addError}`);
          }
        }
        
        // If not found in contacts or after adding, try direct getSomeone approach
        if (!someone) {
          addDebugLog("Trying direct getSomeone approach");
          try {
            someone = await instance.leuteModel.getSomeone(personId);
            logObjectDetails('[Direct getSomeone]', someone);
            
            if (someone) {
              addDebugLog(`Someone object retrieved via direct getSomeone. IdHash: ${someone.idHash}`);
            } else {
              addDebugLog("Direct getSomeone returned null");
            }
          } catch (e) {
            addDebugLog(`Error in direct getSomeone: ${e}`);
          }
        }
        
        if (!someone) {
          addDebugLog("Could not find Someone object for this person in contacts list.");
          setError(t('details.errors.not_found'));
          setLoading(false);
          return;
        }
        
        logObjectDetails('[Someone]', someone);
        const someoneInfo = {
          $type$: someone.$type$ || 'Unknown Type',
          idHash: someone.idHash || 'Unknown idHash',
          personId: personId,
          hasMainIdentity: typeof someone.mainIdentity === 'function',
          hasMainProfile: typeof someone.mainProfile === 'function',
          methods: Object.getOwnPropertyNames(Object.getPrototypeOf(someone) || {}),
          properties: Object.keys(someone)
        };
        
        setDebugInfo(prev => ({ ...prev, someone: someoneInfo }));
        
        // Get the profile to display name and other details
        addDebugLog("Attempting to get main profile with someone.mainProfile()");
        let profile;
        try {
          // Use the Someone.mainProfile() method directly - this already handles proper profile loading
          profile = await someone.mainProfile();
          
          if (!profile) {
            throw new Error('No profile returned from mainProfile()');
          }
          
          addDebugLog(`Successfully loaded profile with ID: ${profile.idHash}`);
          
          // Log the loaded profile structure for debugging
          addDebugLog(`Profile details:`);
          addDebugLog(`- Person ID: ${profile.personId}`);
          addDebugLog(`- Description count: ${Array.isArray(profile.personDescriptions) ? profile.personDescriptions.length : 0}`);
          addDebugLog(`- Communication endpoints count: ${Array.isArray(profile.communicationEndpoints) ? profile.communicationEndpoints.length : 0}`);
          addDebugLog(`- Has data: ${profile.data ? 'yes' : 'no'}`);
          if (profile.data) {
            addDebugLog(`- Data fields: ${Object.keys(profile.data).join(', ')}`);
          }
          
          // Optional: Check if we need to inspect raw object version data for debugging
          if (profile.personDescriptions.length === 0 && profile.communicationEndpoints.length === 0) {
            addDebugLog(`WARNING: Profile has no descriptions or endpoints, inspecting raw version data...`);
            
            // First, get the profile ID hash
            const profileIdHash = await someone.mainProfile();
            
            // DIRECT APPROACH: Get the raw version data directly for debugging only
            const result = await getObjectByIdHash(profileIdHash.idHash);
            const currentVersion = await getCurrentVersion(profileIdHash.idHash);
            
            addDebugLog(`DIRECT VERSION DATA for ${profileIdHash.idHash}:`);
            addDebugLog(`Result object: ${JSON.stringify(result.obj)}`);
            addDebugLog(`Hash: ${result.hash}`);
            addDebugLog(`Status: ${result.status}`);
            addDebugLog(`Timestamp: ${result.timestamp}`);
            addDebugLog(`Current version object: ${JSON.stringify(currentVersion?.obj)}`);
            addDebugLog(`Current version hash: ${currentVersion?.hash}`);
            
            // Log the actual Profile object structure
            if (result.obj) {
              const profileObj = result.obj;
              addDebugLog(`Profile Object Properties for ${profileIdHash.idHash}:`);
              addDebugLog(`Type: ${profileObj.$type$}`);
              addDebugLog(`Version hash: ${profileObj.$versionHash$}`);
              addDebugLog(`Profile ID: ${profileObj.profileId}`);
              addDebugLog(`Person ID: ${profileObj.personId}`);
              addDebugLog(`Owner: ${profileObj.owner}`);
              addDebugLog(`Communication endpoint count: ${Array.isArray(profileObj.communicationEndpoint) ? profileObj.communicationEndpoint.length : 'not an array'}`);
              addDebugLog(`Person description count: ${Array.isArray(profileObj.personDescription) ? profileObj.personDescription.length : 'not an array'}`);
            }
          }
          
          logObjectDetails('[Profile]', profile);
        } catch (profileError) {
          addDebugLog(`Error getting/loading profile: ${profileError}`);
          // Try alternative approaches if mainProfile fails
          if (someone.profiles && typeof someone.profiles === 'function') {
            try {
              const allProfiles = await someone.profiles();
              addDebugLog(`Found ${allProfiles.length} profiles via profiles() method`);
              if (allProfiles.length > 0) {
                // Get the profile ID hash
                const profileIdHash = allProfiles[0];
                
                // Use ProfileModelClass to get a properly initialized profile with all data loaded
                profile = await ProfileModelClass.constructFromLatestVersion(profileIdHash.idHash);
                
                addDebugLog(`Using first profile from profiles() method and loading latest version`);
              }
            } catch (e) {
              addDebugLog(`Error getting profiles: ${e}`);
            }
          }
        }
        
        if (!profile) {
          addDebugLog("Error: Profile object not found");
          setError(t('details.errors.no_profile'));
          setLoading(false);
          return;
        }
        
        // Use casting for accessing $type$ on the profile
        const profileType = (profile as any).$type$ || 'Unknown Type';
        addDebugLog(`Profile retrieved. Type: ${profileType}, ID: ${profile.idHash}`);
        
        // Store profile for debugging
        const safeProfile = {
          $type$: (profile as any).$type$ || 'Unknown Type',
          idHash: profile.idHash || 'Unknown idHash',
          personId: profile.personId || 'Unknown personId',
          personDescriptions: profile.personDescriptions || [],
          hasData: !!profile.data,
          dataKeys: profile.data ? Object.keys(profile.data) : [],
          methods: Object.getOwnPropertyNames(Object.getPrototypeOf(profile) || {}),
          properties: Object.keys(profile)
        };
        setDebugInfo(prev => ({ ...prev, profile: safeProfile }));
        
        // Also log the person descriptions
        const personDescriptions = profile.personDescriptions || [];
        if (Array.isArray(personDescriptions)) {
          addDebugLog(`Found ${personDescriptions.length} person descriptions`);
          setDebugInfo(prev => ({ ...prev, personDescriptions }));
          
          // Process all person descriptions to build the contact info
          const info: ContactInfo = {
            name: null,
            email: null,
            avatarUrl: null,
            phoneNumbers: [],
            addresses: [],
            organization: null
          };
          
          // Extract data from person descriptions
          for (const desc of personDescriptions) {
            if (!desc || typeof desc !== 'object') continue;
            
            const type = desc.$type$;
            addDebugLog(`Processing description of type: ${type}`);
            
            switch (type) {
              case 'PersonName':
                info.name = desc.name || null;
                addDebugLog(`Found name: ${desc.name || 'null'}`);
                break;
                
              case 'Email':
                info.email = desc.address || null;
                addDebugLog(`Found email: ${desc.address || 'null'}`);
                break;
                
              case 'ProfileImage':
                // Handle profile image if present
                addDebugLog(`Found ProfileImage`);
                break;
                
              case 'PhoneNumber':
                if (desc.number) {
                  addDebugLog(`Found phone number: ${desc.number}, type: ${desc.type || 'Other'}`);
                  info.phoneNumbers.push({
                    type: desc.type || 'Other',
                    number: desc.number
                  });
                }
                break;
                
              case 'PostalAddress':
                if (desc.formatted) {
                  addDebugLog(`Found address: ${desc.formatted}, type: ${desc.type || 'Other'}`);
                  info.addresses.push({
                    type: desc.type || 'Other',
                    address: desc.formatted
                  });
                }
                break;
                
              case 'OrganisationName':
                info.organization = desc.name || null;
                addDebugLog(`Found organization: ${desc.name || 'null'}`);
                break;
                
              case 'LLM':
              case 'AIPersonDescription':
                // Handle AI model data
                addDebugLog(`Found AI metadata of type ${type}`);
                if (!info.name && (desc.name || desc.model || desc.modelName)) {
                  info.name = desc.name || desc.model || desc.modelName;
                  addDebugLog(`Using AI model name: ${info.name}`);
                }
                
                // If it's a nested structure with llm property
                if (desc.llm && typeof desc.llm === 'object') {
                  if (!info.name && (desc.llm.name || desc.llm.model || desc.llm.modelName)) {
                    info.name = desc.llm.name || desc.llm.model || desc.llm.modelName;
                    addDebugLog(`Using nested AI model name: ${info.name}`);
                  }
                  
                  // Set organization from provider if available
                  if (desc.llm.provider && !info.organization) {
                    info.organization = desc.llm.provider.charAt(0).toUpperCase() + desc.llm.provider.slice(1);
                    addDebugLog(`Using AI provider as organization: ${info.organization}`);
                  }
                } 
                // Direct properties
                else if (desc.provider && !info.organization) {
                  info.organization = desc.provider.charAt(0).toUpperCase() + desc.provider.slice(1);
                  addDebugLog(`Using AI provider as organization: ${info.organization}`);
                }
                break;
                
              default:
                // Log unknown description types for debugging
                addDebugLog(`Unknown description type: ${type}`);
            }
          }
          
          // Check for avatar URL in profile data
          if (profile.data?.avatarUrl) {
            addDebugLog(`Found avatar URL: ${profile.data.avatarUrl}`);
            info.avatarUrl = profile.data.avatarUrl;
          }
          
          // If no name was found, check profile.data for AI metadata
          if (profile.data) {
            addDebugLog('Checking profile.data for additional information');
            
            // Check for AI model information
            if (profile.data.ai === true || profile.data.isAI === true) {
              addDebugLog('Found AI flag in profile data');
              
              // Check for model name if not already set
              if (!info.name) {
                const modelName = profile.data.name || 
                                  profile.data.modelName || 
                                  profile.data.model ||
                                  (profile.data.llm && profile.data.llm.name) ||
                                  (profile.data.llm && profile.data.llm.model);
                
                if (modelName) {
                  info.name = modelName;
                  addDebugLog(`Using AI model name from profile data: ${modelName}`);
                }
              }
              
              // Check for provider/organization if not already set
              if (!info.organization) {
                const provider = profile.data.provider || 
                                (profile.data.llm && profile.data.llm.provider) ||
                                (profile.data.AIMetadata && profile.data.AIMetadata.provider);
                
                if (provider) {
                  info.organization = provider.charAt(0).toUpperCase() + provider.slice(1);
                  addDebugLog(`Using AI provider from profile data: ${info.organization}`);
                }
              }
              
              // Check AIMetadata
              if (profile.data.AIMetadata) {
                addDebugLog('Found AIMetadata in profile data');
                
                if (!info.name && (profile.data.AIMetadata.name || profile.data.AIMetadata.id)) {
                  info.name = profile.data.AIMetadata.name || profile.data.AIMetadata.id;
                  addDebugLog(`Using name from AIMetadata: ${info.name}`);
                }
                
                if (!info.organization && profile.data.AIMetadata.provider) {
                  info.organization = profile.data.AIMetadata.provider.charAt(0).toUpperCase() + 
                                      profile.data.AIMetadata.provider.slice(1);
                  addDebugLog(`Using provider from AIMetadata: ${info.organization}`);
                }
              }
            }
            
            // Check for email if not already set
            if (!info.email && profile.data.email) {
              info.email = profile.data.email;
              addDebugLog(`Using email from profile data: ${info.email}`);
            }
          }
          
          // For AI models that still have no name, try to use email prefix as name
          if (!info.name && info.email && 
              (info.email.includes('@llama.local') || 
               info.email.includes('@lama.ai') || 
               info.email.includes('@ai.assistant'))) {
            const emailPrefix = info.email.split('@')[0];
            info.name = emailPrefix
              .split('-')
              .map(word => word.charAt(0).toUpperCase() + word.slice(1))
              .join(' ');
            addDebugLog(`Using formatted email prefix as name: ${info.name}`);
          }
          
          setContactInfo(info);
        } else {
          addDebugLog("No person descriptions found in profile");
        }
        
        setLoading(false);
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : String(err);
        addDebugLog(`Error loading contact: ${errorMessage}`);
        console.error('Error loading contact:', err);
        setError(t('details.errors.loading'));
        setLoading(false);
      }
    }
    
    loadContact();
  }, [id, instance, t]);
  
  const handleEdit = () => {
    addDebugLog("Edit button pressed");
    // Placeholder for edit functionality
    router.push(`/(screens)/contacts/edit/${id}`);
  };
  
  const handleDelete = async () => {
    addDebugLog("Delete button pressed");
    if (!instance?.leuteModel || !id) {
      addDebugLog("Cannot delete - leuteModel or id is missing");
      return;
    }
    
    try {
      // Implement the proper delete logic here
      // This might vary depending on how contacts should be deleted
      addDebugLog("Delete functionality not implemented yet");
      
      // Navigate back after deletion
      router.back();
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      addDebugLog(`Error deleting contact: ${errorMessage}`);
      console.error('Error deleting contact:', err);
      setError(t('details.errors.delete'));
    }
  };
  
  const handleCall = (phoneNumber: string) => {
    Linking.openURL(`tel:${phoneNumber}`);
  };
  
  const handleEmail = (email: string) => {
    Linking.openURL(`mailto:${email}`);
  };
  
  const handleAddress = (address: string) => {
    // Open maps app with the address
    const encodedAddress = encodeURIComponent(address);
    Linking.openURL(`https://maps.apple.com/?q=${encodedAddress}`);
  };
  
  if (loading) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor: theme.colors.background }]}>
        <ActivityIndicator size="large" color={theme.colors.primary} />
        <Text style={{ marginTop: 16 }}>{t('details.loading')}</Text>
        <DebugInfo title="Loading Logs" data={debugInfo.logs} expanded={true} />
      </View>
    );
  }
  
  if (error) {
    return (
      <ScrollView style={[styles.container, { backgroundColor: theme.colors.background }]}>
        <Stack.Screen options={{ title: t('details.title') }} />
        <View style={styles.centered}>
          <Text variant="headlineSmall" style={{ marginBottom: 16 }}>{t('details.error')}</Text>
          <Text style={{ marginBottom: 24, color: theme.colors.error }}>{error}</Text>
          <Button mode="contained" onPress={() => router.back()}>
            {t('common:actions.back')}
          </Button>
        </View>
        
        <Divider style={styles.divider} />
        
        <DebugInfo title="Error Logs" data={debugInfo.logs} expanded={true} />
        <DebugInfo title="Person ID" data={debugInfo.personId} />
        <DebugInfo title="Contacts List" data={debugInfo.contactsList} />
        <DebugInfo title="Someone Object" data={debugInfo.someone} />
        <DebugInfo title="Profile Object" data={debugInfo.profile} />
        <DebugInfo title="Person Descriptions" data={debugInfo.personDescriptions} />
      </ScrollView>
    );
  }
  
  return (
    <ScrollView style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Stack.Screen 
        options={{ 
          title: contactInfo.name || t('unnamed'),
          headerBackTitle: t('common:actions.back'),
          headerLeft: () => (
            <IconButton
              icon="arrow-left"
              size={24}
              onPress={() => router.push('/(tabs)/contacts')}
            />
          )
        }} 
      />
      
      <View style={styles.profileHeader}>
        <Avatar.Text 
          size={80} 
          label={contactInfo.name ? contactInfo.name.substring(0, 2).toUpperCase() : '?'} 
          style={styles.avatar}
        />
        <Text variant="headlineMedium" style={styles.nameText}>
          {contactInfo.name || t('unnamed')}
        </Text>
        {contactInfo.organization && (
          <Text variant="bodyLarge" style={styles.organizationText}>
            {contactInfo.organization}
          </Text>
        )}
      </View>
      
      <Divider style={styles.divider} />
      
      {/* Contact Info Section */}
      <View style={styles.contactInfoSection}>
        {/* Email */}
        {contactInfo.email && (
          <List.Item
            title={contactInfo.email}
            description={t('details.email')}
            left={props => <List.Icon {...props} icon="email" />}
            right={props => (
              <IconButton
                {...props}
                icon="send"
                onPress={() => handleEmail(contactInfo.email!)}
              />
            )}
            style={styles.contactItem}
          />
        )}
        
        {/* Phone Numbers */}
        {contactInfo.phoneNumbers.map((phone, index) => (
          <List.Item
            key={`phone-${index}`}
            title={phone.number}
            description={phone.type}
            left={props => <List.Icon {...props} icon="phone" />}
            right={props => (
              <IconButton
                {...props}
                icon="phone-outgoing"
                onPress={() => handleCall(phone.number)}
              />
            )}
            style={styles.contactItem}
          />
        ))}
        
        {/* Addresses */}
        {contactInfo.addresses.map((address, index) => (
          <List.Item
            key={`address-${index}`}
            title={address.address}
            description={address.type}
            left={props => <List.Icon {...props} icon="map-marker" />}
            right={props => (
              <IconButton
                {...props}
                icon="map"
                onPress={() => handleAddress(address.address)}
              />
            )}
            style={styles.contactItem}
          />
        ))}
        
        {/* ID Info */}
        <List.Item
          title={id || '-'}
          description={t('details.contact_id')}
          left={props => <List.Icon {...props} icon="card-account-details" />}
          style={styles.contactItem}
        />
      </View>
      
      <View style={styles.actionsContainer}>
        <Button 
          mode="outlined" 
          onPress={handleEdit}
          style={styles.actionButton}
        >
          {t('details.edit')}
        </Button>
        
        <Button 
          mode="outlined" 
          onPress={handleDelete}
          textColor={theme.colors.error}
          style={styles.actionButton}
        >
          {t('details.delete')}
        </Button>
      </View>
      
      <Divider style={styles.divider} />
      
      {/* Debug Information */}
      <Text variant="titleMedium" style={[styles.sectionTitle, { marginTop: 16, marginLeft: 16 }]}>
        Debug Information
      </Text>
      
      <DebugInfo title="Log Messages" data={debugInfo.logs} expanded={true} />
      <DebugInfo title="Person ID" data={debugInfo.personId} />
      <DebugInfo title="Contacts List" data={debugInfo.contactsList} />
      <DebugInfo title="Someone Object" data={debugInfo.someone} />
      <DebugInfo title="Profile Object" data={debugInfo.profile} />
      <DebugInfo title="Person Descriptions" data={debugInfo.personDescriptions} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 16,
  },
  centered: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  profileHeader: {
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 24,
  },
  avatar: {
    marginBottom: 16,
  },
  nameText: {
    marginBottom: 8,
    textAlign: 'center',
  },
  organizationText: {
    marginBottom: 8,
    textAlign: 'center',
    opacity: 0.7,
  },
  divider: {
    marginVertical: 16,
  },
  contactInfoSection: {
    marginBottom: 24,
  },
  contactItem: {
    paddingVertical: 8,
  },
  infoSection: {
    marginBottom: 24,
    padding: 16,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  infoText: {
    marginBottom: 8,
  },
  actionsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 16,
  },
  actionButton: {
    minWidth: 120,
  },
  debugContainer: {
    margin: 8,
    padding: 8,
    borderWidth: 1,
    borderRadius: 8,
  },
  debugScrollView: {
    maxHeight: 200,
  },
}); 
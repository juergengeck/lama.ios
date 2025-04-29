/**
 * Leute Connection Screen
 * 
 * Screen for managing connection to leute.one service
 */

import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  SafeAreaView, 
  TouchableOpacity, 
  Switch,
  TextInput,
  Alert
} from 'react-native';
import { useConnection } from '../hooks/useConnection';
import { getLeuteConnectService } from '../services/LeuteConnectService';
import ConnectionStatus from '../components/Leute/ConnectionStatus';
import { SERVERS, isValidCommServerUrl } from '../config/server';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person } from '@refinio/one.core/lib/recipes.js';
import { ModelService } from '../services/ModelService';
import { ConnectionInfo } from '@refinio/one.models/lib/misc/ConnectionEstablishment/LeuteConnectionsModule.js';

/**
 * Screen for managing connection to leute.one service
 */
export const LeuteConnectionScreen: React.FC = () => {
  // Use our connection hook
  const { 
    isConnected,
    isConnecting,
    error,
    connections,
    connect,
    disconnect,
    setConnectionsEnabled,
    setPersonConnectionEnabled,
    connectionsEnabled,
    serverUrl
  } = useConnection(false); // Don't connect automatically
  
  // Local state
  const [customServerUrl, setCustomServerUrl] = useState(serverUrl);
  const [serverValid, setServerValid] = useState(true);
  const [personNames, setPersonNames] = useState<Record<string, string>>({});
  
  // Fetch person names when connections change
  useEffect(() => {
    const fetchPersonNames = async () => {
      const names: Record<string, string> = {};
      const leuteModel = ModelService.getLeuteModel();
      
      if (!leuteModel) return;
      
      for (const connection of connections) {
        try {
          // Use existing function if available
          if (typeof leuteModel.getPersonName === 'function') {
            const name = leuteModel.getPersonName(connection.remotePersonId);
            if (name) {
              names[connection.remotePersonId] = name;
              continue;
            }
          }
          
          // Fallback: Try to get profile and extract name
          const someone = await leuteModel.getSomeone(connection.remotePersonId);
          if (someone) {
            // Try to get a name from profile descriptors
            const profile = await someone.mainProfile();
            if (profile && profile.personDescriptions) {
              const nameDesc = profile.personDescriptions.find((d: any) => d.$type$ === 'PersonName');
              if (nameDesc && 'name' in nameDesc) {
                names[connection.remotePersonId] = nameDesc.name;
                continue;
              }
            }
          }
          
          // If all else fails, use the ID hash
          names[connection.remotePersonId] = `Person (${connection.remotePersonId.substring(0, 8)}...)`;
        } catch (error) {
          names[connection.remotePersonId] = `Unknown (${connection.remotePersonId.substring(0, 8)}...)`;
        }
      }
      
      setPersonNames(names);
    };
    
    fetchPersonNames();
  }, [connections]);
  
  // Validate custom server URL
  const validateServerUrl = (url: string) => {
    const isValid = isValidCommServerUrl(url);
    setServerValid(isValid);
    return isValid;
  };
  
  // Apply custom server URL
  const applyCustomServer = () => {
    if (!validateServerUrl(customServerUrl)) {
      Alert.alert(
        'Invalid URL', 
        'The server URL must start with ws:// or wss://'
      );
      return;
    }
    
    // If already connected, confirm disconnection first
    if (isConnected) {
      Alert.alert(
        'Disconnect Required',
        'Changing the server requires disconnecting first. Do you want to proceed?',
        [
          {
            text: 'Cancel',
            style: 'cancel'
          },
          {
            text: 'Disconnect & Change',
            onPress: async () => {
              await disconnect();
              // Wait a bit to ensure disconnection completes
              setTimeout(() => {
                // Update server URL in LeuteConnectService
                const service = getLeuteConnectService();
                service.serverUrl = customServerUrl;
              }, 500);
            }
          }
        ]
      );
    } else {
      // Update server URL directly
      const service = getLeuteConnectService();
      service.serverUrl = customServerUrl;
    }
  };
  
  // Reset to default server URL
  const resetToDefaultServer = () => {
    const defaultUrl = SERVERS.PRODUCTION.COMM_SERVER;
    setCustomServerUrl(defaultUrl);
    validateServerUrl(defaultUrl);
    
    // Apply if not connected
    if (!isConnected) {
      const service = getLeuteConnectService();
      service.serverUrl = defaultUrl;
    } else {
      Alert.alert(
        'Disconnect Required',
        'Resetting to the default server requires disconnecting first. Do you want to proceed?',
        [
          {
            text: 'Cancel',
            style: 'cancel'
          },
          {
            text: 'Disconnect & Reset',
            onPress: async () => {
              await disconnect();
              // Wait a bit to ensure disconnection completes
              setTimeout(() => {
                // Update server URL in LeuteConnectService
                const service = getLeuteConnectService();
                service.serverUrl = defaultUrl;
              }, 500);
            }
          }
        ]
      );
    }
  };
  
  // Toggle connection for a specific person
  const togglePersonConnection = async (personId: SHA256IdHash<Person>, enabled: boolean) => {
    await setPersonConnectionEnabled(personId, enabled);
  };
  
  // Render a connection item
  const renderConnectionItem = ({ item }: { item: ConnectionInfo }) => {
    const personId = item.remotePersonId;
    const personName = personNames[personId] || `Person (${personId.substring(0, 8)}...)`;
    
    return (
      <View style={styles.connectionItem}>
        <View style={styles.connectionInfo}>
          <Text style={styles.connectionName}>{personName}</Text>
          <Text style={styles.connectionDetails}>
            ID: {personId.substring(0, 8)}...{personId.substring(personId.length - 4)}
          </Text>
          <Text style={styles.connectionDetails}>
            Instance: {item.remoteInstanceId.substring(0, 8)}...
          </Text>
        </View>
        
        <TouchableOpacity
          style={[styles.connectionButton, styles.disconnectButton]}
          onPress={() => togglePersonConnection(personId, false)}
        >
          <Text style={styles.buttonText}>Disable</Text>
        </TouchableOpacity>
      </View>
    );
  };
  
  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.title}>Leute.one Connection</Text>
      
      <ConnectionStatus showControls showDetails />
      
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Connection Settings</Text>
        
        <View style={styles.settingRow}>
          <Text style={styles.settingLabel}>Enable New Connections</Text>
          <Switch
            value={connectionsEnabled}
            onValueChange={setConnectionsEnabled}
            disabled={!isConnected}
          />
        </View>
        
        <View style={styles.serverSection}>
          <Text style={styles.settingLabel}>Server URL</Text>
          <TextInput
            style={[
              styles.serverInput,
              !serverValid && styles.invalidInput
            ]}
            value={customServerUrl}
            onChangeText={(text) => {
              setCustomServerUrl(text);
              validateServerUrl(text);
            }}
            placeholder="ws://server-url"
            autoCapitalize="none"
            autoCorrect={false}
          />
          
          <View style={styles.serverButtons}>
            <TouchableOpacity
              style={[styles.button, styles.applyButton]}
              onPress={applyCustomServer}
              disabled={!serverValid}
            >
              <Text style={styles.buttonText}>Apply</Text>
            </TouchableOpacity>
            
            <TouchableOpacity
              style={[styles.button, styles.resetButton]}
              onPress={resetToDefaultServer}
            >
              <Text style={styles.buttonText}>Reset to Default</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
      
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Active Connections ({connections.length})</Text>
        
        {connections.length === 0 ? (
          <Text style={styles.emptyState}>
            {isConnected 
              ? 'No active connections. Connect to leute.one to establish connections with others.'
              : 'Connect to leute.one to see active connections.'}
          </Text>
        ) : (
          <FlatList
            data={connections}
            renderItem={renderConnectionItem}
            keyExtractor={(item) => `${item.remotePersonId}-${item.remoteInstanceId}`}
            contentContainerStyle={styles.connectionsList}
          />
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  section: {
    marginTop: 24,
    backgroundColor: '#f9f9f9',
    borderRadius: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: '#eaeaea',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 12,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#eaeaea',
  },
  settingLabel: {
    fontSize: 16,
  },
  serverSection: {
    marginTop: 16,
  },
  serverInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 4,
    padding: 8,
    marginTop: 8,
    fontSize: 14,
  },
  invalidInput: {
    borderColor: '#f44336',
  },
  serverButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
  },
  button: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 4,
    marginLeft: 8,
  },
  applyButton: {
    backgroundColor: '#4caf50',
  },
  resetButton: {
    backgroundColor: '#607d8b',
  },
  connectButton: {
    backgroundColor: '#2196f3',
  },
  disconnectButton: {
    backgroundColor: '#f44336',
  },
  buttonText: {
    color: 'white',
    fontWeight: '500',
  },
  emptyState: {
    fontSize: 14,
    color: '#666',
    fontStyle: 'italic',
    textAlign: 'center',
    marginTop: 16,
  },
  connectionsList: {
    paddingBottom: 16,
  },
  connectionItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eaeaea',
  },
  connectionInfo: {
    flex: 1,
  },
  connectionName: {
    fontSize: 16,
    fontWeight: '500',
  },
  connectionDetails: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  connectionButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 4,
    marginLeft: 8,
  },
});

export default LeuteConnectionScreen; 
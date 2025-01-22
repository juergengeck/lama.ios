/**
 * DetailedInstanceSettings Component
 * 
 * Mobile version of one.leute's DetailedInstanceSettingsView component.
 * Uses react-native-paper components instead of MUI.
 */

import React, { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import { Card, Text, Button, List, useTheme, Portal, Dialog, SegmentedButtons } from 'react-native-paper';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Instance, Person } from '@refinio/one.core/lib/recipes.js';
import { getIdObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type Authenticator from '@refinio/one.models/lib/models/Authenticator/Authenticator.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import { getInstancesOfPerson } from '@refinio/one.models/lib/misc/instance.js';
import type { OneInstanceEndpoint } from '@refinio/one.models/lib/recipes/Leute/CommunicationEndpoints.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';

interface InstanceSettingsDetails {
  ownerName: string;
  language: string;
  instance: InstanceDetails;
}

interface InstanceDetails {
  id?: SHA256IdHash<Instance>;
  name: string;
  isLocal: string;
  owner: SHA256IdHash<Person>;
}

interface DetailedInstanceSettingsProps {
  leuteModel: LeuteModel;
  one: Authenticator;
  connectionsModel: ConnectionsModel;
  channelManager: ChannelManager;
}

export function DetailedInstanceSettings({ 
  leuteModel, 
  one, 
  connectionsModel, 
  channelManager 
}: DetailedInstanceSettingsProps) {
  const router = useRouter();
  const theme = useTheme();
  const { t, i18n: i18nInstance } = useTranslation();
  const { personId } = useLocalSearchParams<{ personId: SHA256IdHash<Person> }>();

  const [instanceSettingsDetails, setInstanceSettingsDetails] = useState<InstanceSettingsDetails>();
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState(i18nInstance.language);

  useEffect(() => {
    async function fetchInstanceSettingsDetails(personId: SHA256IdHash<Person>): Promise<void> {
      const mainProfile = await leuteModel.getMainProfile(personId);
      const ownerName = leuteModel.getPersonName(mainProfile.personId);
      const instanceDetails = await getInstanceDetailsForProfile(mainProfile);

      setInstanceSettingsDetails({
        ownerName: ownerName,
        language: i18nInstance.language,
        instance: instanceDetails
      });
      setSelectedLanguage(i18nInstance.language);
    }

    if (personId) {
      fetchInstanceSettingsDetails(personId).catch(() => {
        // Show error toast
        router.replace('/settings');
      });
    }
  }, [i18nInstance.language, personId, leuteModel]);

  async function handleLanguageChange(value: string) {
    await i18nInstance.changeLanguage(value);
    setSelectedLanguage(value);
  }

  async function handleDeleteInstance(): Promise<void> {
    try {
      await one.logoutAndErase();
      // Show success toast
      router.replace('/');
    } catch (e) {
      if (String(e).includes("InvalidStateError: Failed to read the 'result' property from 'IDBRequest'")) {
        one.authState.triggerEvent('logout_done');
        router.replace('/');
      } else {
        throw e;
      }
    }
  }

  async function getInstanceDetailsForProfile(mainProfile: ProfileModel): Promise<InstanceDetails> {
    try {
      const instances = await getInstancesOfPerson(mainProfile.personId);
      if (instances.length === 0) {
        return {
          name: leuteModel.getPersonName(mainProfile.personId),
          isLocal: 'false',
          owner: mainProfile.personId
        };
      }

      let instanceId: SHA256IdHash<Instance>;
      let isLocal: boolean;
      const localInstances = instances.filter(instance => instance.local);
      if (localInstances.length > 0) {
        instanceId = localInstances[0].instanceId;
        isLocal = true;
      } else {
        instanceId = instances[0].instanceId;
        isLocal = false;
      }

      return {
        id: instanceId,
        name: (await getIdObject(instanceId)).name,
        isLocal: isLocal.toString(),
        owner: mainProfile.personId
      };
    } catch (e) {
      const endpoint = mainProfile.communicationEndpoints.find(
        aEndpoint => aEndpoint.$type$ === 'OneInstanceEndpoint'
      ) as OneInstanceEndpoint | undefined;

      return {
        id: endpoint?.instanceId,
        name: leuteModel.getPersonName(mainProfile.personId),
        isLocal: 'false',
        owner: mainProfile.personId
      };
    }
  }

  return (
    <ScrollView style={styles.container}>
      <Portal>
        <Dialog visible={deleteModalVisible} onDismiss={() => setDeleteModalVisible(false)}>
          <Dialog.Title>{t('settings.deleteModal.title')}</Dialog.Title>
          <Dialog.Content>
            <Text>{t('settings.deleteModal.content')}</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setDeleteModalVisible(false)}>
              {t('common.cancel')}
            </Button>
            <Button onPress={handleDeleteInstance}>
              {t('common.delete')}
            </Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Text variant="titleLarge" style={styles.title}>Instance</Text>

      <Card style={styles.card}>
        <Card.Content>
          <List.Section>
            <List.Item
              title={t('settings.ownerName')}
              description={instanceSettingsDetails?.ownerName}
            />
            <List.Item
              title={t('settings.isLocal')}
              description={instanceSettingsDetails?.instance.isLocal}
            />
            <List.Item
              title={t('settings.instanceOwner')}
              description={instanceSettingsDetails?.instance.owner}
            />
            <List.Item
              title={t('settings.language')}
              description={
                <SegmentedButtons
                  value={selectedLanguage}
                  onValueChange={handleLanguageChange}
                  buttons={[
                    { value: 'en', label: 'English' },
                    { value: 'de', label: 'Deutsch' }
                  ]}
                />
              }
            />
          </List.Section>

          {instanceSettingsDetails?.instance.isLocal === 'true' && (
            <View style={styles.backupSection}>
              <Text variant="titleMedium" style={styles.sectionTitle}>
                {t('settings.backup.title')}
              </Text>
              <Button mode="contained" style={styles.button}>
                {t('settings.backup.create')}
              </Button>
              <Button mode="outlined" style={styles.button}>
                {t('settings.backup.restore')}
              </Button>
            </View>
          )}
        </Card.Content>
        <Card.Actions>
          <Button 
            mode="contained" 
            onPress={() => setDeleteModalVisible(true)}
            buttonColor={theme.colors.error}
            textColor={theme.colors.onError}
          >
            {t('settings.deleteInstance')}
          </Button>
        </Card.Actions>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  title: {
    padding: 16,
  },
  card: {
    margin: 16,
  },
  select: {
    marginTop: 8,
  },
  backupSection: {
    marginTop: 24,
  },
  sectionTitle: {
    marginBottom: 16,
  },
  button: {
    marginVertical: 8,
  },
}); 
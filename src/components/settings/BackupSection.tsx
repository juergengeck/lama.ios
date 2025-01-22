/**
 * BackupSection Component
 * 
 * Mobile version of one.leute's BackupSection component.
 * Uses react-native-paper components instead of MUI.
 */

import React, { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Button, Portal, Dialog, ActivityIndicator, Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { getNthVersionMapHash } from '@refinio/one.core/lib/version-map-query.js';
import { implode } from '@refinio/one.core/lib/microdata-imploder.js';
import { explode } from '@refinio/one.core/lib/microdata-exploder.js';
import { isString } from '@refinio/one.core/lib/util/type-checks-basic.js';

interface BackupSectionProps {
  channelManager: ChannelManager;
  onBackupSuccess: () => void;
  onBackupError: (message: string) => void;
}

async function restoreInstance(uri: string): Promise<boolean> {
  try {
    const content = await FileSystem.readAsStringAsync(uri);
    const parsed = JSON.parse(content);
    
    if (Array.isArray(parsed) && parsed.every(isString)) {
      const microdataArray = parsed as string[];
      for (const microdata of microdataArray) {
        try {
          await explode(microdata);
        } catch (e) {
          console.error(e);
          return false;
        }
      }
      return true;
    }
  } catch (e) {
    console.error(e);
  }
  return false;
}

async function backupInstance(channelManager: ChannelManager): Promise<string> {
  const hashesToImplode: SHA256Hash[] = [];
  const channelsInfo = await channelManager.channels();
  
  await Promise.all(
    channelsInfo.map(async channelInfo => {
      const channelIdHash = await calculateIdHashOfObj({
        $type$: 'ChannelInfo',
        id: channelInfo.id,
        owner: channelInfo.owner
      });
      const channelHash = await getNthVersionMapHash(channelIdHash);
      return hashesToImplode.push(channelHash);
    })
  );

  const microdataArray: string[] = [];
  for (const hashToImplode of hashesToImplode) {
    microdataArray.push(await implode(hashToImplode));
  }

  return JSON.stringify(microdataArray);
}

export function BackupSection({ 
  channelManager,
  onBackupSuccess,
  onBackupError
}: BackupSectionProps) {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);

  const handleExport = async () => {
    try {
      setLoading(true);
      const backupData = await backupInstance(channelManager);
      
      const backupFile = `${FileSystem.documentDirectory}backup.json`;
      await FileSystem.writeAsStringAsync(backupFile, backupData);
      
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(backupFile);
        onBackupSuccess();
      } else {
        onBackupError(t('settings.exportBackupUnavailable'));
      }
    } catch (e) {
      onBackupError(t('settings.exportBackupError'));
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    try {
      setLoading(true);
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/json'
      });
      
      if (!result.canceled && result.assets?.[0]) {
        if (await restoreInstance(result.assets[0].uri)) {
          onBackupSuccess();
        } else {
          onBackupError(t('settings.importBackupUnsuccessful'));
        }
      }
    } catch (e) {
      onBackupError(t('settings.importBackupError'));
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Portal>
        <Dialog visible={loading} dismissable={false}>
          <Dialog.Content style={styles.loadingContent}>
            <ActivityIndicator size="large" />
            <Text style={styles.loadingText}>{t('common.loading')}</Text>
          </Dialog.Content>
        </Dialog>
      </Portal>

      <Button 
        mode="contained"
        onPress={handleExport}
        style={styles.button}
      >
        {t('settings.exportBackup')}
      </Button>

      <Button 
        mode="outlined"
        onPress={handleImport}
        style={styles.button}
      >
        {t('settings.importBackup')}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
  },
  button: {
    marginVertical: 8,
  },
  loadingContent: {
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
  },
}); 
import React, { useMemo } from 'react';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Namespaces } from '@src/i18n/namespaces';
import ContactList from '@src/components/contacts/ContactList';
import { useInstance } from '@src/providers/app';
import { useAppModel } from '@src/hooks/useAppModel';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import type AIAssistantModel from '@src/models/AIAssistantModel';

export default function ContactsScreen() {
  const { t } = useTranslation(Namespaces.CONTACTS);
  const { instance } = useInstance();
  const { appModel } = useAppModel();

  // Get AIAssistantModel from the AppModel
  const aiAssistantModel = useMemo<AIAssistantModel | undefined>(() => {
    if (!appModel) return undefined;
    
    try {
      return appModel.getAIAssistantModel();
    } catch (e) {
      console.warn('[ContactsScreen] Error getting AIAssistantModel:', e);
      return undefined;
    }
  }, [appModel]);

  if (!instance || !instance.leuteModel) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" />
        <Text style={styles.loadingText}>{t('common:loading')}</Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: t('title'),
          headerBackTitle: t('common:actions.back'),
        }}
      />
      <ContactList 
        leuteModel={instance.leuteModel} 
        aiModel={aiAssistantModel} 
      />
    </>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
  },
}); 
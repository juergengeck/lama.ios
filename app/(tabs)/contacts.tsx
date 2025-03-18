import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useInstance } from '@src/providers/app';
import { useTheme } from 'react-native-paper';
import ContactList from '@src/components/contacts/ContactList';
import { useAppModel } from '@src/hooks/useAppModel';
import type AIAssistantModel from '@src/models/AIAssistantModel';

export default function ContactsTab() {
  const { instance } = useInstance();
  const { appModel } = useAppModel();
  const theme = useTheme();
  
  // Try to get AIAssistantModel safely
  const aiAssistantModel = React.useMemo<AIAssistantModel | undefined>(() => {
    if (!appModel) return undefined;
    
    try {
      return appModel.getAIAssistantModel();
    } catch (e) {
      console.warn('[ContactsTab] Error getting AIAssistantModel:', e);
      return undefined;
    }
  }, [appModel]);

  if (!instance) {
    return null;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ContactList 
        leuteModel={instance.leuteModel} 
        channelManager={instance.channelManager}
        aiModel={aiAssistantModel}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
}); 
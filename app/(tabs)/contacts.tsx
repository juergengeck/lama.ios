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
  
  // Try to get AIAssistantModel safely with more robust error handling
  const aiAssistantModel = React.useMemo<AIAssistantModel | undefined>(() => {
    if (!appModel) return undefined;
    
    try {
      // Check if appModel has necessary methods
      if (typeof appModel.getAIAssistantModel !== 'function') {
        console.warn('[ContactsTab] appModel.getAIAssistantModel is not a function');
        return undefined;
      }
      
      // Try to get the AI assistant model
      const model = appModel.getAIAssistantModel();
      
      // Verify it has the necessary methods for contacts tab
      if (!model) {
        console.warn('[ContactsTab] getAIAssistantModel returned null/undefined');
        return undefined;
      }
      
      if (typeof model.isAIContact !== 'function') {
        console.warn('[ContactsTab] AIAssistantModel missing isAIContact method');
        // Still return the model, as ContactList has fallbacks
      }
      
      return model;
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
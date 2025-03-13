import React from 'react';
import { View, StyleSheet } from 'react-native';
import { useInstance } from '@src/providers/app';
import { useTheme } from 'react-native-paper';
import ContactList from '@src/components/contacts/ContactList';

export default function ContactsTab() {
  const { instance } = useInstance();
  const theme = useTheme();

  if (!instance) {
    return null;
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <ContactList 
        leuteModel={instance.leuteModel} 
        channelManager={instance.channelManager}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
}); 
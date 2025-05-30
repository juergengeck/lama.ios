import React, { useState, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { IconButton, Text, Button } from 'react-native-paper';
import { router } from 'expo-router';
import { useInstance } from '@src/providers/app';
import { SomeoneContactList } from '../../src/components/SomeoneContactList';
// Debug imports temporarily removed to fix TypeScript import issues
// import { diagnoseDuplicateSomeoneObjects, quickDuplicateCheck } from '../../src/scripts/debugDuplicateSomeone';

export default function ContactsScreen() {
  const { instance } = useInstance();
  const [duplicatesFound, setDuplicatesFound] = useState<boolean | null>(null);

  const runDuplicateCheck = async () => {
    if (!instance?.leuteModel) {
      console.warn('LeuteModel not available for duplicate check');
      return;
    }
    
    try {
      // Temporarily disabled to fix import issues
      // const hasDuplicates = await quickDuplicateCheck(instance.leuteModel);
      // setDuplicatesFound(hasDuplicates);
      setDuplicatesFound(false);
    } catch (error) {
      console.error('Failed to run duplicate check:', error);
    }
  };

  const runComprehensiveDiagnosis = async () => {
    if (!instance?.leuteModel) {
      console.error('LeuteModel not available for diagnosis');
      return;
    }
    
    console.log('\n🔍 Running comprehensive duplicate Someone objects diagnosis...');
    // Temporarily disabled to fix import issues
    // await diagnoseDuplicateSomeoneObjects(instance.leuteModel);
    
    // Re-run duplicate check after diagnosis
    await runDuplicateCheck();
  };

  useEffect(() => {
    runDuplicateCheck();
  }, [instance?.leuteModel]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text variant="headlineMedium">Contacts</Text>
        <IconButton 
          icon="account-plus" 
          size={24} 
          onPress={() => router.push('/(screens)/contacts/add-contact')}
        />
      </View>

      <SomeoneContactList 
        filter="people_and_self"
        onSomeoneSelected={(someone) => {
          router.push(`/(screens)/contacts/someone/${someone.someoneId}`);
        }}
        showEditControls={true}
      />

      {/* Debug Controls - only show if duplicates detected */}
      {duplicatesFound && (
        <View style={styles.debugControls}>
          <Text variant="labelSmall" style={styles.debugLabel}>
            🚨 Duplicate Someone objects detected - violates content-addressed database principles
          </Text>
          <Button 
            mode="outlined" 
            onPress={runComprehensiveDiagnosis}
            style={styles.debugButton}
            icon="bug"
          >
            Diagnose Duplicates
          </Button>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: 'white',
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  debugControls: {
    backgroundColor: '#ffebee',
    padding: 12,
    marginTop: 8,
    marginHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#f44336',
  },
  debugLabel: {
    color: '#d32f2f',
    marginBottom: 8,
    fontWeight: 'bold',
  },
  debugButton: {
    borderColor: '#f44336',
  },
}); 
import React, { useState } from 'react';
import { View, Text, Button } from 'react-native';
import { ModelService } from '../../services/ModelService';

const AIModelSettings = () => {
  const [debug, setDebug] = useState(false);
  const [debugMessage, setDebugMessage] = useState('');

  // Add a debug button to force topic creation
  const handleForceTopicCreation = async () => {
    try {
      setDebugMessage('Forcing topic creation...');
      const appModel = ModelService.getAppModel();
      if (!appModel) {
        setDebugMessage('Error: AppModel not available');
        return;
      }
      
      const created = await appModel.forceTopicCreation();
      setDebugMessage(`Successfully created ${created} topics`);
    } catch (error) {
      console.error('[AIModelSettings] Error forcing topic creation:', error);
      setDebugMessage(`Error: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <View>
      {/* Debug functions section */}
      {debug && (
        <View style={styles.debugSection}>
          <Text style={styles.debugSectionTitle}>Debug Functions</Text>
          
          {/* Force topic creation button */}
          <Button 
            title="Force Topic Creation" 
            onPress={handleForceTopicCreation}
            containerStyle={styles.debugButton}
          />
          
          {/* Other debug buttons */}
          {/* ... existing debug buttons ... */}
          
          {debugMessage ? (
            <Text style={styles.debugMessage}>{debugMessage}</Text>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = {
  debugSection: {
    // Add appropriate styles for the debug section
  },
  debugSectionTitle: {
    // Add appropriate styles for the debug section title
  },
  debugButton: {
    // Add appropriate styles for the debug button
  },
  debugMessage: {
    // Add appropriate styles for the debug message
  },
};

export default AIModelSettings; 
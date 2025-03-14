/**
 * Test script for AI Contact creation
 * This helps verify that the fixes for the O2M-CONV error are working
 */

import { AppModel } from '../models/AppModel';
import AIAssistantModel from '../models/AIAssistantModel';

async function testAIContactCreation() {
  console.log('Starting AI Contact test...');
  
  try {
    // Initialize AppModel - don't require instance for testing
    console.log('Initializing AppModel...');
    const appModel = new AppModel();
    await appModel.init();
    console.log('AppModel initialized successfully.');
    
    // Create parameters for AIAssistantModel initialization
    const ownerPersonId = await appModel.leuteModel.myMainIdentity();
    const profile = await appModel.leuteModel.myProfile();
    if (!profile) {
      throw new Error('Could not get user profile');
    }
    const profileId = profile.idHash;
    
    // Initialize AIAssistantModel with the correct parameters
    console.log('Initializing AIAssistantModel...');
    const aiAssistantModel = new AIAssistantModel(
      appModel.leuteModel,
      ownerPersonId,
      profileId
    );
    
    // Initialize with the channel manager
    await aiAssistantModel.initialize(appModel.channelManager);
    
    // Test AI contact creation
    console.log('Creating AI contact...');
    const displayName = 'Test AI Assistant';
    
    const result = await aiAssistantModel.createAIContact(
      {
        displayName: displayName,
        personId: ownerPersonId, // Using owner as person ID for test
        llmData: {
          name: 'Test LLM',
          type: 'local',
          provider: 'lama',
          parameters: {
            temperature: 0.7,
            maxTokens: 2048,
            threads: 4
          }
        }
      },
      appModel
    );
    
    const success = result && result.personId && result.someoneId && result.profileId;
    
    console.log(`AI contact creation ${success ? 'succeeded' : 'failed'}`);
    
    // Test loading the contact we just created
    const contacts = await appModel.leuteModel.others();
    console.log(`Found ${contacts.length} contacts`);
    
    // Try to find our AI contact
    const aiContact = contacts.find(someone => {
      try {
        const someoneProfile = someone.mainProfile();
        if (someoneProfile && typeof someoneProfile.descriptionsOfType === 'function') {
          const personNames = someoneProfile.descriptionsOfType('PersonName');
          return personNames.some((personName: any) => personName.name === displayName);
        }
      } catch (e) {
        console.error('Error inspecting contact:', e);
      }
      return false;
    });
    
    if (aiContact) {
      console.log('Successfully found the AI contact we created:', 
        aiContact.idHash);
    } else {
      console.log('Could not find the AI contact we created');
    }
    
    console.log('Test completed successfully.');
  } catch (error) {
    console.error('Test failed with error:', error);
  }
}

// Run the test
testAIContactCreation().catch(console.error); 
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { ChatMessage } from '@refinio/one.models/lib/recipes/ChatRecipes.js';

interface LLMChannelData {
    $type$: 'LLMChannelData';
    llmName: string;
    modelType: 'local' | 'cloud' | 'anthropic' | 'openai';
    capabilities: string[];
    personId: SHA256IdHash<Person>;
    temperature: number;
    maxTokens: number;
    lastInitialized: number;
}

async function createLLMTopic(
    ownerPersonId: SHA256IdHash<Person>,
    llmPersonId: SHA256IdHash<Person>,
    llmName: string,
    modelType: 'local' | 'cloud' | 'anthropic' | 'openai',
    capabilities: string[] = ['chat']
) {
    // 1. Initialize managers
    const leuteModel = new LeuteModel('http://localhost:3000');
    const channelManager = new ChannelManager(leuteModel);
    const topicModel = new TopicModel(channelManager, leuteModel);

    // Initialize models
    await leuteModel.init();
    await channelManager.init();
    await topicModel.init();

    // 2. Create topic (this automatically creates the channel)
    const topic = await topicModel.createOneToOneTopic(
        ownerPersonId,  // from
        llmPersonId,    // to
        ownerPersonId   // channel owner
    );

    if (!topic.channel) {
        throw new Error('Topic created without channel ID');
    }

    // 3. Post LLM data to channel
    const llmData: LLMChannelData = {
        $type$: 'LLMChannelData',
        llmName,
        modelType,
        capabilities,
        personId: llmPersonId,
        temperature: 0.7,
        maxTokens: 2048,
        lastInitialized: Date.now()
    };

    await channelManager.postToChannel(topic.channel, llmData);
    return topic;
}

async function example(ownerPersonId: SHA256IdHash<Person>) {
    // 1. Initialize managers
    const leuteModel = new LeuteModel('http://localhost:3000'); // Pass commserver URL
    const channelManager = new ChannelManager(leuteModel);
    const topicModel = new TopicModel(channelManager, leuteModel);

    // Initialize models
    await leuteModel.init();
    await channelManager.init();
    await topicModel.init();

    // 2. Create a topic (this will automatically create a channel)
    const topic = await topicModel.createOneToOneTopic(
        ownerPersonId,  // from
        ownerPersonId,  // to (in this example, sending to self)
        ownerPersonId   // channel owner
    );

    // 3. Enter the topic room to send messages
    const room = await topicModel.enterTopicRoom(topic.id);
    
    // 4. Send a message using the room's sendMessage method
    await room.sendMessage('Hello World', ownerPersonId);
    console.log('Message sent to topic:', topic.id);

    // 5. Read messages from the channel
    const messages = await channelManager.getObjectsWithType('ChatMessage', {
        channelId: topic.channel
    });

    console.log('Messages:', messages);
} 
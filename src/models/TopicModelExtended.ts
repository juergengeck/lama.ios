import TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { JournalEntry } from '../recipes/JournalRecipes';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes.js';

/**
 * Extended TopicModel that adds journal entries for topic creation
 */
export class TopicModelExtended extends TopicModel {
  private readonly _channelManager: ChannelManager;

  constructor(channelManager: ChannelManager, leuteModel: LeuteModel) {
    super(channelManager, leuteModel);
    this._channelManager = channelManager;
  }

  /**
   * Create a one-to-one topic and log it in the journal
   */
  public async createOneToOneTopic(
    from: SHA256IdHash<Person>,
    to: SHA256IdHash<Person>,
    channelOwner?: SHA256IdHash<Person>
  ): Promise<Topic> {
    // Create the topic using the parent method
    const topic = await super.createOneToOneTopic(from, to, channelOwner);

    // Create journal entry
    const journalEntry: JournalEntry = {
      $type$: 'JournalEntry',
      $version$: 1,
      timestamp: Date.now(),
      type: 'topic-created',
      data: {
        topicId: topic.id,
        from,
        to,
        channelOwner,
        type: 'one-to-one'
      }
    };

    // Post to journal channel
    await this._channelManager.postToChannel('journal', journalEntry);

    return topic;
  }

  /**
   * Create a group topic and log it in the journal
   */
  public async createGroupTopic(
    topicName: string,
    topicId?: string,
    channelOwner?: SHA256IdHash<Person>
  ): Promise<Topic> {
    // Create the topic using the parent method
    const topic = await super.createGroupTopic(topicName, topicId, channelOwner);

    // Create journal entry
    const journalEntry: JournalEntry = {
      $type$: 'JournalEntry',
      $version$: 1,
      timestamp: Date.now(),
      type: 'topic-created',
      data: {
        topicId: topic.id,
        name: topicName,
        channelOwner,
        type: 'group'
      }
    };

    // Post to journal channel
    await this._channelManager.postToChannel('journal', journalEntry);

    return topic;
  }
} 
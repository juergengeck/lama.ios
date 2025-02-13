import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { JournalEntry } from '../recipes/JournalRecipes';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';

/**
 * Extended LeuteModel that adds journal entries for profile and topic creation
 */
export class LeuteModelExtended extends LeuteModel {
  private channelManager?: ChannelManager;

  constructor(commServerUrl: string, acceptUnknownPersons: boolean = true) {
    super(commServerUrl, acceptUnknownPersons);
  }

  /**
   * Set the channel manager instance
   */
  public setChannelManager(channelManager: ChannelManager): void {
    this.channelManager = channelManager;
  }

  /**
   * Create a profile for a person and log it in the journal
   */
  public async createProfileForPerson(personId: SHA256IdHash<Person>, ownerId: SHA256IdHash<Person>): Promise<ProfileModel> {
    // Create the profile using the parent method
    const profile = await super.createProfileForPerson(personId, ownerId);

    // Create journal entry if channel manager is available
    if (this.channelManager) {
      const journalEntry: JournalEntry = {
        $type$: 'JournalEntry',
        $version$: 1,
        timestamp: Date.now(),
        type: 'profile-created',
        data: {
          personId,
          profileId: profile.idHash,
          ownerId
        }
      };

      // Post to journal channel
      await this.channelManager.postToChannel('journal', journalEntry);
    }

    return profile;
  }
} 
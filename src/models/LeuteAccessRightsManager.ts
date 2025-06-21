import type {SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';
import type {Group, Instance, Person} from '@refinio/one.core/lib/recipes.js';
import {calculateIdHashOfObj} from '@refinio/one.core/lib/util/object.js';
import {serializeWithType} from '@refinio/one.core/lib/util/promise.js';
import {getAllEntries} from '@refinio/one.core/lib/reverse-map-query.js';
import {SET_ACCESS_MODE} from '@refinio/one.core/lib/storage-base-common.js';
import {getObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';
import {createAccess} from '@refinio/one.core/lib/access.js';

import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager';
import type {RawChannelEntry} from '@refinio/one.models/lib/models/ChannelManager';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import type {SignKey} from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import TrustedKeysManager from '@refinio/one.models/lib/models/Leute/TrustedKeysManager';
import type {ChannelInfo} from '@refinio/one.models/lib/recipes/ChannelRecipes';
// Using ConnectionsModel for pairing integration (following one.leute pattern)
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel';


/**
 * This type defines how access rights for channels are specified
 */
type ChannelAccessRights = {
    owner: SHA256IdHash<Person> | null; // The owner of the channels
    persons: SHA256IdHash<Person>[]; // The persons who should gain access
    groups: SHA256IdHash<Group>[];
    channels: string[]; // The channels that should gain access
};

type ChannelAccessRightsSingleChannel = Omit<ChannelAccessRights, 'channels'> & {channel: string};

type GroupConfig = {
    iom?: SHA256IdHash<Group>;
    leuteReplicant?: SHA256IdHash<Group>;
    glueReplicant?: SHA256IdHash<Group>;
    everyone?: SHA256IdHash<Group>;
};

/**
 * Access rights manager for Leute applications.
 * 
 * UPDATED: Now works with CommServerManager instead of ConnectionsModel to eliminate duplication.
 * Handles pairing success events from the CommServer protocol system.
 */
export default class LeuteAccessRightsManager {
    private readonly channelManager: ChannelManager;
    private readonly leuteModel: LeuteModel;
    private groupConfig: GroupConfig = {};

    /**
     * Create a new instance.
     *
     * @param channelManager
     * @param commServerManager - UPDATED: Now uses CommServerManager instead of ConnectionsModel
     * @param leuteModel
     */
    constructor(
        channelManager: ChannelManager,
        connectionsModel: any, // Real ConnectionsModel for proper pairing events
        leuteModel: LeuteModel
    ) {
        console.log('[LeuteAccessRightsManager] Constructor called - setting up pairing success handler with ConnectionsModel (following one.leute pattern)');
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;

        // CRITICAL: Use real ConnectionsModel pairing events (following one.leute pattern)
        console.log('[LeuteAccessRightsManager] Registering pairing success handler with ConnectionsModel...');
        
        // Listen to ConnectionsModel pairing events (the standard one.models way)
        // CORRECT PATTERN: connectionsModel.pairing.onPairingSuccess (from connections.md reference)
        if (connectionsModel?.pairing?.onPairingSuccess?.listen) {
            connectionsModel.pairing.onPairingSuccess.listen((
                _connection: any,
                initiatedLocally: boolean,
                localPersonId: SHA256IdHash<Person>,
                localInstanceId: SHA256IdHash<Instance>,
                remotePersonId: SHA256IdHash<Person>,
                remoteInstanceId: SHA256IdHash<Instance>,
                token: string
            ) => {
                console.log('[LeuteAccessRightsManager] 🎉 Pairing success detected via ConnectionsModel.pairing.onPairingSuccess, creating contact...');
                
                LeuteAccessRightsManager.trustPairingKeys(
                    leuteModel,
                    initiatedLocally,
                    localPersonId,
                    localInstanceId,
                    remotePersonId,
                    remoteInstanceId,
                    token
                ).catch(error => {
                    console.error('[LeuteAccessRightsManager] Error creating contact from pairing:', error);
                });
            });
            
            console.log('[LeuteAccessRightsManager] ✅ Pairing success handler registered with ConnectionsModel.pairing.onPairingSuccess');
        } else {
            console.warn('[LeuteAccessRightsManager] ConnectionsModel.pairing.onPairingSuccess not available - checking structure...');
            console.warn('[LeuteAccessRightsManager] ConnectionsModel keys:', Object.keys(connectionsModel || {}));
            console.warn('[LeuteAccessRightsManager] ConnectionsModel.pairing keys:', Object.keys(connectionsModel?.pairing || {}));
        }

        console.log('[LeuteAccessRightsManager] ✅ ConnectionsModel pairing integration complete (following one.leute pattern)');
        
        this.leuteModel.afterMainIdSwitch(() => {
            this.giveAccessToMainProfileForEverybody().catch(console.error);
        });

        // Share all questionnaire channels with IoM
        channelManager.onUpdated(
            (
                channelInfoIdHash: SHA256IdHash<ChannelInfo>,
                _channelId: string,
                _channelOwner: SHA256IdHash<Person> | null,
                _timeOfEarliestChange: Date,
                _data: RawChannelEntry[]
            ) => {
                createAccess([
                    {
                        id: channelInfoIdHash,
                        person: [],
                        group: this.groups('iom'),
                        mode: SET_ACCESS_MODE.ADD
                    }
                ]).catch(console.error);
            }
        );
    }

    /**
     * Set up the access rights handling for the application on the current instance.
     *
     * @param groups
     */
    public async init(groups?: GroupConfig): Promise<void> {
        if (groups) {
            this.groupConfig = groups;
        }
        await this.giveAccessToChannels();
        await this.giveAccessToMainProfileForEverybody();
    }

    /**
     * Shutdown the access rights manager
     */
    public async shutdown(): Promise<void> {
        this.groupConfig = {};
    }

    // ######## Group helper functions ########

    groups(...groupNames: Array<keyof GroupConfig>): SHA256IdHash<Group>[] {
        const groups: SHA256IdHash<Group>[] = [];
        for (const groupName of groupNames) {
            const groupConfigEntry = this.groupConfig[groupName];
            if (groupConfigEntry !== undefined) {
                groups.push(groupConfigEntry);
            }
        }
        return groups;
    }

    // ######## Share stuff functions ########

    /**
     * Gives access to the main profile for everybody.
     *
     * @private
     */
    private async giveAccessToMainProfileForEverybody(): Promise<void> {
        const me = await this.leuteModel.me();
        const mainProfile = await me.mainProfile();

        await serializeWithType('Share', async () => {
            const setAccessParam = {
                id: mainProfile.idHash,
                person: [],
                group: this.groups('everyone'),
                mode: SET_ACCESS_MODE.ADD
            };
            await createAccess([setAccessParam]);
        });
    }

    /**
     * This function trusts the keys of the newly paired connection and creates a contact.
     * 
     * FIXED: Now uses the EXACT one.leute pattern with createSomeoneWithShallowIdentity()
     * instead of the complex ensureContactExists() utility that was designed for AI contacts.
     *
     * @param leuteModel
     * @param _initiatedLocally
     * @param localPersonId
     * @param _localInstanceId
     * @param remotePersonId
     * @param _remoteInstanceId
     * @param _token
     */
    private static async trustPairingKeys(
        leuteModel: LeuteModel,
        _initiatedLocally: boolean,
        localPersonId: SHA256IdHash<Person>,
        _localInstanceId: SHA256IdHash<Instance>,
        remotePersonId: SHA256IdHash<Person>,
        _remoteInstanceId: SHA256IdHash<Instance>,
        _token: string
    ): Promise<void> {
        try {
            console.log(`[trustPairingKeys] Starting pairing process for remote Person: ${remotePersonId.toString().slice(0, 16)}...`);
            
            // CRITICAL FIX: Use LeuteModel.createSomeoneWithShallowIdentity to handle remote Person objects
            // This method properly handles Person objects that don't exist locally during pairing
            // This is the EXACT pattern used by working one.leute implementation
            
            console.log(`[trustPairingKeys] Creating contact using LeuteModel.createSomeoneWithShallowIdentity...`);
            const someoneIdHash = await leuteModel.createSomeoneWithShallowIdentity(remotePersonId);
            
            if (!someoneIdHash) {
                throw new Error(`Failed to create Someone for Person ${remotePersonId} using createSomeoneWithShallowIdentity`);
            }
            
            console.log(`[trustPairingKeys] ✅ Someone created successfully with ID: ${someoneIdHash.toString().slice(0, 16)}...`);
            
            // Now handle key certification if keys are available
            const keys = await getAllEntries(remotePersonId, 'Keys');

            if (keys.length > 0) {
                console.log(`[trustPairingKeys] Found ${keys.length} keys for remote person, processing key certification...`);
                const key = await getObject(keys[0]);

                const signKey: SignKey = {
                    $type$: 'SignKey',
                    key: key.publicSignKey
                };

                // Get the Profile that was created by createSomeoneWithShallowIdentity
                const someone = await leuteModel.getSomeone(remotePersonId);
                if (!someone) {
                    throw new Error('Someone was created but cannot be retrieved');
                }
                
                const profile = someone.mainProfileLazyLoad();
                
                // Update the profile with the sign key using ProfileModel.constructWithNewProfile
                const updatedProfile = await ProfileModel.constructWithNewProfile(
                    remotePersonId,
                    localPersonId,
                    'default',
                    [],
                    [signKey]
                );

                if (updatedProfile.loadedVersion === undefined) {
                    throw new Error('Profile model has no hash for profile with sign key');
                }

                const trust = leuteModel.trust;
                await trust.certify('TrustKeysCertificate', {profile: updatedProfile.loadedVersion});
                await trust.refreshCaches(); // Just a hack until we have a better way of refresh
                console.log(`[trustPairingKeys] ✅ Key signing succeeded for Person: ${remotePersonId.toString().slice(0, 16)}...`);
            } else {
                console.log(`[trustPairingKeys] ✅ Contact created successfully, no keys found yet (will be processed later)`);
            }
            
            console.log(`[trustPairingKeys] ✅ Pairing process completed successfully`);
        } catch (e) {
            console.error(`[trustPairingKeys] ❌ Pairing failed:`, e);
        }
    }

    /**
     * Setup access rights for the patient app.
     *
     * Note that this function is just a hack until group are functioning properly
     * TODO: this function should be removed when the group data sharing is working
     */
    private async giveAccessToChannels(): Promise<void> {
        const me = await this.leuteModel.me();
        const mainId = await me.mainIdentity();

        // Build list of access rights for our own channels
        const channelAccessRights = [
            {
                owner: mainId,
                persons: [],
                groups: this.groups('iom', 'leuteReplicant', 'glueReplicant'),
                channels: [QuestionnaireModel.channelId]
            },
            // Add chat channel access rights for federated communication
            {
                owner: mainId,
                persons: [],
                groups: this.groups('leuteReplicant', 'glueReplicant', 'everyone'),
                channels: ['chat-messages', 'topic-messages'] // Common chat channel names
            }
        ];
        await this.applyAccessRights(channelAccessRights);
    }

    // ######## Generic function for applying access rights ########

    /**
     * Apply the specified channel access rights by writing access objects.
     *
     * Note that the array should not have duplicate entries in regard to owner / channelname combinations.
     * Otherwise, only one of them will be applied. Which one is not deterministic.
     *
     * @param channelAccessRights
     */
    private async applyAccessRights(channelAccessRights: ChannelAccessRights[]): Promise<void> {
        await serializeWithType('IdAccess', async () => {
            // Transform each ChannelAccessRights element to multiple ChannelAccessRightsSingleChannel elements.
            const accessRights: ChannelAccessRightsSingleChannel[] = [];
            for (const accessRight of channelAccessRights) {
                const {channels, ...accessRightWithoutChannels} = accessRight;

                for (const channel of channels) {
                    accessRights.push({
                        ...accessRightWithoutChannels,
                        channel
                    });
                }
            }

            // Apply all access rights
            await Promise.all(
                accessRights.map(async accessInfo => {
                    await this.channelManager.createChannel(accessInfo.channel, accessInfo.owner);

                    const channelIdHash = await calculateIdHashOfObj({
                        $type$: 'ChannelInfo',
                        id: accessInfo.channel,
                        owner: accessInfo.owner === null ? undefined : accessInfo.owner
                    });

                    await createAccess([
                        {
                            id: channelIdHash,
                            person: accessInfo.persons,
                            group: accessInfo.groups,
                            mode: SET_ACCESS_MODE.ADD
                        }
                    ]);
                })
            );
        });
    }

    // ######## Public methods for dynamic access rights ########

    /**
     * Apply access rights to specific channels for federated communication.
     * This is useful for chat channels that are created dynamically.
     *
     * @param channelIds - Array of channel IDs to apply access rights to
     * @param owner - The owner of the channels (defaults to main identity)
     */
    public async applyAccessRightsToChannels(channelIds: string[], owner?: SHA256IdHash<Person>): Promise<void> {
        const me = await this.leuteModel.me();
        const channelOwner = owner || await me.mainIdentity();

        const channelAccessRights = [
            {
                owner: channelOwner,
                persons: [],
                groups: this.groups('leuteReplicant', 'glueReplicant', 'everyone'),
                channels: channelIds
            }
        ];

        await this.applyAccessRights(channelAccessRights);
        console.log('[LeuteAccessRightsManager] Applied access rights to channels:', channelIds);
    }
} 
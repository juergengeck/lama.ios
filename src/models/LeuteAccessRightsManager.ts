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
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel';
import type {SignKey} from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import TrustedKeysManager from '@refinio/one.models/lib/models/Leute/TrustedKeysManager';
import type {ChannelInfo} from '@refinio/one.models/lib/recipes/ChannelRecipes';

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
 * Access rights manager based exactly on one.leute reference implementation
 * This handles automatic access rights setup during pairing
 */
export default class LeuteAccessRightsManager {
    private readonly channelManager: ChannelManager;
    private readonly leuteModel: LeuteModel;
    private groupConfig: GroupConfig = {};

    /**
     * Create a new instance.
     *
     * @param channelManager
     * @param connectionsModel
     * @param leuteModel
     */
    constructor(
        channelManager: ChannelManager,
        connectionsModel: ConnectionsModel,
        leuteModel: LeuteModel
    ) {
        console.log('[LeuteAccessRightsManager] Constructor called - setting up pairing success handler');
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;

        // Register hook for new connections && contacts - EXACTLY like one.leute
        console.log('[LeuteAccessRightsManager] Checking connectionsModel.pairing availability:', !!connectionsModel?.pairing);
        console.log('[LeuteAccessRightsManager] Checking connectionsModel.pairing.onPairingSuccess:', typeof connectionsModel?.pairing?.onPairingSuccess);
        
        if (connectionsModel?.pairing?.onPairingSuccess) {
            console.log('[LeuteAccessRightsManager] ✅ Registering pairing success handler in constructor (like one.leute)');
            connectionsModel.pairing.onPairingSuccess.listen(
                LeuteAccessRightsManager.trustPairingKeys.bind(this, leuteModel.trust, connectionsModel)
            );
            console.log('[LeuteAccessRightsManager] ✅ Pairing success handler registered successfully');
            
            // Additional debug: Verify the handler registration
            console.log('[LeuteAccessRightsManager] 🔍 Verifying pairing success handler...');
            console.log('[LeuteAccessRightsManager] 🔍   - onPairingSuccess type:', typeof connectionsModel.pairing.onPairingSuccess);
            console.log('[LeuteAccessRightsManager] 🔍   - onPairingSuccess.listen type:', typeof connectionsModel.pairing.onPairingSuccess.listen);
            console.log('[LeuteAccessRightsManager] 🔍   - Pairing success handler registration completed');
        } else {
            console.error('[LeuteAccessRightsManager] ❌ connectionsModel.pairing.onPairingSuccess not available in constructor');
            console.error('[LeuteAccessRightsManager] connectionsModel exists:', !!connectionsModel);
            console.error('[LeuteAccessRightsManager] connectionsModel.pairing exists:', !!connectionsModel?.pairing);
        }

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
     * This function trusts the keys of the newly paired connection.
     * 
     * Since keys are transported after the established connection via chum, we need to wait
     * for them to be available.
     *
     * @param trust
     * @param connectionsModel
     * @param _initiatedLocally
     * @param localPersonId
     * @param _localInstanceId
     * @param remotePersonId
     * @param _remoteInstanceId
     * @param _token
     */
    private static async trustPairingKeys(
        trust: TrustedKeysManager,
        connectionsModel: ConnectionsModel,
        _initiatedLocally: boolean,
        localPersonId: SHA256IdHash<Person>,
        _localInstanceId: SHA256IdHash<Instance>,
        remotePersonId: SHA256IdHash<Person>,
        _remoteInstanceId: SHA256IdHash<Instance>,
        _token: string
    ): Promise<void> {
        try {
            console.log(`[LeuteAccessRightsManager] 🚨 PAIRING SUCCESS CALLED!`);
            console.log(`[LeuteAccessRightsManager]   - Local Person ID: ${localPersonId}`);
            console.log(`[LeuteAccessRightsManager]   - Remote Person ID: ${remotePersonId}`);
            
            console.log(`[LeuteAccessRightsManager] Attempting to get keys for ${remotePersonId}`);
            const keys = await getAllEntries(remotePersonId, 'Keys');

            if (keys.length > 0) {
                console.log(`[LeuteAccessRightsManager] Found ${keys.length} keys for ${remotePersonId}`);
                const key = await getObject(keys[0]);

                const signKey: SignKey = {
                    $type$: 'SignKey',
                    key: key.publicSignKey
                };

                const profile = await ProfileModel.constructWithNewProfile(
                    remotePersonId,
                    localPersonId,
                    'default',
                    [],
                    [signKey]
                );

                if (profile.loadedVersion === undefined) {
                    throw new Error('Profile model has no hash for profile with sign key');
                }

                await trust.certify('TrustKeysCertificate', { profile: profile.loadedVersion });
                await trust.refreshCaches();
                console.log(`[LeuteAccessRightsManager] ✅ Key signing succeeded for ${remotePersonId}`);
                
                // CRITICAL: Grant access rights to remote person for CHUM sync to work
                console.log(`[LeuteAccessRightsManager] 🔑 Granting access rights to remote person for CHUM sync...`);
                try {
                    // Grant access to all our owned objects to the remote person
                    await createAccess([
                        {
                            id: localPersonId, // Our person object
                            person: [remotePersonId], // Grant access to remote person
                            group: [],
                            mode: SET_ACCESS_MODE.ADD
                        }
                    ]);
                    console.log(`[LeuteAccessRightsManager] ✅ Access rights granted to ${remotePersonId} for local person ${localPersonId}`);
                } catch (accessError) {
                    console.error(`[LeuteAccessRightsManager] ❌ Failed to grant access rights:`, accessError);
                    // Don't throw - key trust succeeded, access rights failure shouldn't break pairing
                }
            } else {
                console.warn(`[LeuteAccessRightsManager] No keys found for ${remotePersonId} - CHUM sync may not have completed yet`);
            }
        } catch (e) {
            console.error(`[LeuteAccessRightsManager] Error in trustPairingKeys:`, e);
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
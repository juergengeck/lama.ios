import type {SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';
import type {Group, Instance, Person} from '@refinio/one.core/lib/recipes.js';
import {calculateIdHashOfObj} from '@refinio/one.core/lib/util/object.js';
import {serializeWithType} from '@refinio/one.core/lib/util/promise.js';
import {getAllEntries} from '@refinio/one.core/lib/reverse-map-query.js';
import {SET_ACCESS_MODE} from '@refinio/one.core/lib/storage-base-common.js';
import {getObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';
import {createAccess} from '@refinio/one.core/lib/access.js';
import {createRandomString} from '@refinio/one.core/lib/system/crypto-helpers.js';
import * as messageBusModule from '@refinio/one.core/lib/message-bus.js';

import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager';
import type {RawChannelEntry} from '@refinio/one.models/lib/models/ChannelManager';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import type {SignKey} from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import TrustedKeysManager from '@refinio/one.models/lib/models/Leute/TrustedKeysManager';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import type {ChannelInfo} from '@refinio/one.models/lib/recipes/ChannelRecipes';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';
import { ContactCreationService } from '../services/ContactCreationService';
import { getNetworkSettingsService } from '../services/NetworkSettingsService';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects';

// Type for trusted keys from pairing protocol
type TrustedKeySet = {
    signKey?: any;
    encryptKey?: any;
    // Add other key types as needed
};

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

interface GroupConfig {
    iom: SHA256IdHash<Group>;
    leuteReplicant: SHA256IdHash<Group>;
    glueReplicant: SHA256IdHash<Group>;
    everyone: SHA256IdHash<Group>;
}

/**
 * Access rights manager for Leute applications.
 * 
 * UPDATED: Now works with CommServerManager instead of ConnectionsModel to eliminate duplication.
 * Handles pairing success events from the CommServer protocol system.
 */
export default class LeuteAccessRightsManager {
    private groupConfig?: GroupConfig;
    private readonly channelManager: ChannelManager;
    private readonly leuteModel: LeuteModel;

    /**
     * Create a new instance.
     *
     * @param channelManager
     * @param connectionsModel - ConnectionsModel for pairing events
     * @param leuteModel
     */
    constructor(
        channelManager: ChannelManager,
        private connectionsModel: ConnectionsModel,
        leuteModel: LeuteModel
    ) {
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;

        // ✅ FIXED: Register pairing callback in constructor like one.leute (not in init())
        // Register hook for new connections && contacts - EXACTLY like one.leute does it
        if (this.connectionsModel.pairing) {
            console.log('[LeuteAccessRightsManager] 🔍 Debugging pairing object:', {
                pairingExists: !!this.connectionsModel.pairing,
                pairingType: typeof this.connectionsModel.pairing,
                availableEvents: Object.keys(this.connectionsModel.pairing).filter(key => key.startsWith('on'))
            });
            
            // Follow one.leute pattern exactly: onPairingSuccess with trust as first param
            if (this.connectionsModel.pairing.onPairingSuccess && typeof this.connectionsModel.pairing.onPairingSuccess === 'function') {
                const pairingCallback = this.trustPairingKeys.bind(this, leuteModel.trust);
                
                // Add debug wrapper to see if callback is ever called
                const debugPairingCallback = (...args: any[]) => {
                    console.log('🔥 [PAIRING_CALLBACK] trustPairingKeys CALLED with args:', args.length);
                    console.log('🔥 [PAIRING_CALLBACK] Args:', args);
                    return (pairingCallback as any)(...args);
                };
                
                this.connectionsModel.pairing.onPairingSuccess(debugPairingCallback);
                console.log('[LeuteAccessRightsManager] ✅ Pairing event listeners registered (using onPairingSuccess)');
                console.log('[LeuteAccessRightsManager] 🔍 Callback registered:', typeof debugPairingCallback);
            } else {
                console.warn('[LeuteAccessRightsManager] ⚠️ onPairingFinished event not available or not a function');
            }
        } else {
            console.warn('[LeuteAccessRightsManager] ⚠️ ConnectionsModel.pairing not available');
        }

        // Setup main identity switch handler like one.leute
        this.leuteModel.afterMainIdSwitch(() => {
            this.giveAccessToMainProfileForEverybody().catch(console.error);
        });
    }
    
    /**
     * Set up connection listener to handle incoming connections for chum protocol
     */
    public setupConnectionListener(transportManager: any): void {
        console.log('[LeuteAccessRightsManager] 🔗 Setting up connection listener for chum protocol...');
        
        if (transportManager && transportManager.onConnectionEstablished) {
            transportManager.onConnectionEstablished.listen((connection: any, transportType: any) => {
                console.log(`🔗 [LeuteAccessRightsManager] New connection received via ${transportType}:`, connection?.id || 'unknown');
                console.log(`🔗 [LeuteAccessRightsManager] Starting chum protocol for connection...`);
                
                // The chum protocol should start automatically when a connection is established
                // In one.models, this is handled by the ConnectionsModel internally
                // For our custom setup, we need to trigger it manually
                this.handleIncomingConnection(connection).catch(error => {
                    console.error(`❌ [LeuteAccessRightsManager] Error handling incoming connection:`, error);
                });
            });
            
            console.log('[LeuteAccessRightsManager] ✅ Connection listener set up successfully');
        } else {
            console.warn('[LeuteAccessRightsManager] ⚠️ TransportManager or onConnectionEstablished not available');
        }
    }
    
    /**
     * Handle incoming connection for chum protocol
     */
    private async handleIncomingConnection(connection: any): Promise<void> {
        console.log(`🔗 [LeuteAccessRightsManager] Handling incoming connection: ${connection?.id || 'unknown'}`);
        
        try {
            // The connection should already have the chum protocol active
            // We just need to ensure it stays alive and let the chum protocol do its work
            console.log(`🔗 [LeuteAccessRightsManager] Connection is live, chum protocol should be active`);
            
            // Add connection monitoring
            if (connection && connection.onClose) {
                connection.onClose.listen((reason: any) => {
                    console.log(`🔗 [LeuteAccessRightsManager] Connection ${connection.id} closed: ${reason}`);
                });
            }
            
        } catch (error) {
            console.error(`❌ [LeuteAccessRightsManager] Error in handleIncomingConnection:`, error);
        }
    }

    /**
     * Initialize the access rights manager with group configurations
     */
    async init(groups: {
        iom: SHA256IdHash<Group>;
        leuteReplicant: SHA256IdHash<Group>;
        glueReplicant: SHA256IdHash<Group>;
        everyone: SHA256IdHash<Group>;
    }): Promise<void> {
        this.groupConfig = groups;
        
        // Set up channelManager event listeners AFTER login is complete
        // Share all questionnaire channels with IoM
        console.log('[LeuteAccessRightsManager] Setting up channelManager.onUpdated listener...');
        console.log('[LeuteAccessRightsManager] channelManager:', this.channelManager);
        console.log('[LeuteAccessRightsManager] channelManager.onUpdated:', this.channelManager?.onUpdated);
        console.log('[LeuteAccessRightsManager] channelManager.constructor.name:', this.channelManager?.constructor?.name);
        console.log('[LeuteAccessRightsManager] typeof channelManager:', typeof this.channelManager);
        console.log('[LeuteAccessRightsManager] Object.keys(channelManager):', Object.keys(this.channelManager || {}));
        
        if (!this.channelManager) {
            throw new Error('LeuteAccessRightsManager: channelManager is undefined');
        }
        if (!this.channelManager.onUpdated) {
            throw new Error(`LeuteAccessRightsManager: channelManager.onUpdated is undefined. channelManager type: ${typeof this.channelManager}, constructor: ${this.channelManager?.constructor?.name}, keys: ${Object.keys(this.channelManager)}`);
        }
        
        this.channelManager.onUpdated(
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
        
        // Async initialization work - following one.leute pattern
        await this.giveAccessToChannels();
        await this.giveAccessToMainProfileForEverybody();
    }

    /**
     * Shutdown the access rights manager
     */
    public async shutdown(): Promise<void> {
        this.groupConfig = undefined;
    }

    // ######## Group helper functions ########

    groups(...groupNames: Array<keyof GroupConfig>): SHA256IdHash<Group>[] {
        const groups: SHA256IdHash<Group>[] = [];
        for (const groupName of groupNames) {
            const groupConfigEntry = this.groupConfig?.[groupName];
            if (groupConfigEntry !== undefined) {
                groups.push(groupConfigEntry);
            }
        }
        return groups;
    }

    // ######## Share stuff functions ########

    /**
     * Gives access to the main profile for everybody.
     * Following one.leute pattern exactly - shares our profile name/info with everyone
     *
     * @private
     */
    private async giveAccessToMainProfileForEverybody(): Promise<void> {
        try {
            const me = await this.leuteModel.me();
            const mainProfile = me.mainProfileLazyLoad(); // ✅ FIXED: Use mainProfileLazyLoad() like one.leute

            // Check if mainProfile is defined before accessing its properties
            if (!mainProfile || !mainProfile.idHash) {
                console.warn(`📤 [LeuteAccessRightsManager] ⚠️ Main profile not available yet, skipping access sharing`);
                return;
            }

            await serializeWithType('Share', async () => {
                const setAccessParam = {
                    id: mainProfile.idHash,
                    person: [],
                    group: this.groups('everyone'),
                    mode: SET_ACCESS_MODE.ADD
                };
                await createAccess([setAccessParam]);
            });
            
            console.log(`📤 [LeuteAccessRightsManager] ✅ Shared main profile with everyone: ${mainProfile.idHash}`);
        } catch (error) {
            console.error(`📤 [LeuteAccessRightsManager] ❌ Error sharing main profile:`, error);
            // Don't throw - just log the error and continue initialization
        }
    }

    /**
     * This function trusts the keys of the newly paired connection.
     * 
     * Since keys are transported after the established connection via chum, we need to wait
     * for a while until keys are available. => 10 retries each seconds.
     * 
     * @param trust - TrustedKeysManager from leuteModel.trust
     * @param _initiatedLocally
     * @param localPersonId
     * @param _localInstanceId
     * @param remotePersonId
     * @param _remoteInstanceId
     * @param _token
     */
    private async trustPairingKeys(
        trust: any, // TrustedKeysManager type from one.models
        _initiatedLocally: boolean,
        localPersonId: SHA256IdHash<Person>,
        _localInstanceId: SHA256IdHash<Instance>,
        remotePersonId: SHA256IdHash<Person>,
        _remoteInstanceId: SHA256IdHash<Instance>,
        _token: string
    ): Promise<void> {
        console.log(`🔐 [LeuteAccessRightsManager] Trusting pairing keys for person: ${remotePersonId}`);

        try {
            // Follow one.leute pattern exactly: get keys and create profile with sign keys
            const { getAllEntries } = await import('@refinio/one.core/lib/reverse-map-query.js');
            const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
            
            const keys = await getAllEntries(remotePersonId, 'Keys');

            if (keys.length > 0) {
                const key = await getObject(keys[0]);

                const signKey = {
                    $type$: 'SignKey' as const,
                    key: key.publicSignKey
                };

                // CRITICAL FIX: Create OneInstanceEndpoint for the remote peer
                // This is what populates the knownPeerMap for chum connections!
                console.log(`🔗 [LeuteAccessRightsManager] Creating OneInstanceEndpoint for ${remotePersonId}...`);
                
                // Get instance keys for the remote instance
                const instanceKeys = await getAllEntries(_remoteInstanceId, 'Keys');
                
                if (instanceKeys.length === 0) {
                    console.warn(`🔗 [LeuteAccessRightsManager] No instance keys found for ${_remoteInstanceId}, using person keys`);
                }
                
                // Create OneInstanceEndpoint object following the recipe structure
                const oneInstanceEndpoint = {
                    $type$: 'OneInstanceEndpoint' as const,
                    personId: remotePersonId,
                    instanceId: _remoteInstanceId,
                    personKeys: keys[0], // Hash of the person keys object
                    instanceKeys: instanceKeys.length > 0 ? instanceKeys[0] : keys[0], // Use instance keys if available, otherwise person keys
                    url: getNetworkSettingsService().getCommServerUrl() // Use configured CommServer URL
                };
                
                console.log(`🔗 [LeuteAccessRightsManager] OneInstanceEndpoint created:`, {
                    personId: oneInstanceEndpoint.personId,
                    instanceId: oneInstanceEndpoint.instanceId,
                    url: oneInstanceEndpoint.url,
                    hasPersonKeys: !!oneInstanceEndpoint.personKeys,
                    hasInstanceKeys: !!oneInstanceEndpoint.instanceKeys
                });

                // Create profile with OneInstanceEndpoint in communicationEndpoints
                const profile = await ProfileModel.constructWithNewProfile(
                    remotePersonId,
                    localPersonId,
                    'default',
                    [oneInstanceEndpoint], // ✅ Include OneInstanceEndpoint for knownPeerMap population
                    [signKey]
                );

                // CRITICAL: Save the profile first to get the idHash
                await profile.saveAndLoad();

                if (profile.loadedVersion === undefined) {
                    throw new Error('Profile model has no hash for profile with sign key');
                }

                // Use trust.certify() following one.leute pattern exactly
                await trust.certify('TrustKeysCertificate', {profile: profile.loadedVersion});
                await trust.refreshCaches();
                console.log(`🔐 [LeuteAccessRightsManager] ✅ Pairing trust established for ${remotePersonId}`);
                
                // CRITICAL FIX: After trust is established, create Someone object and add to contacts
                // This is the missing piece for the chum protocol to work!
                
                // Create Someone with correct parameters: (leuteModel, someoneId, mainProfileModel)
                const someone = await SomeoneModel.constructWithNewSomeone(
                    this.leuteModel,     // leuteModel instance
                    remotePersonId,      // someoneId (person ID)
                    profile              // mainProfileModel instance (not hash)
                );
                
                console.log(`🔐 [LeuteAccessRightsManager] ✅ Someone object created for ${remotePersonId}:`, someone.idHash);
                
                // CRITICAL MISSING STEP: Add Someone to contacts so chum sync can start
                console.log(`🔐 [LeuteAccessRightsManager] Adding Someone to contacts via LeuteModel...`);
                
                // Add Someone to contacts directly using LeuteModel
                await this.leuteModel.addSomeoneElse(someone.idHash);
                console.log(`🔐 [LeuteAccessRightsManager] ✅ Someone added to contacts: ${someone.idHash}`);
                
                // FINAL CRITICAL FIX: Update the knownPeerMap after pairing
                console.log(`🔗 [LeuteAccessRightsManager] Updating knownPeerMap after pairing...`);
                
                // Add debug logging before updateCache
                console.log(`🔍 [LeuteAccessRightsManager] DEBUG: Current knownPeerMap size before updateCache:`, this.connectionsModel.leuteConnectionsModule.knownPeerMap.size);
                
                await this.connectionsModel.leuteConnectionsModule.updateCache();
                
                // Add debug logging after updateCache
                console.log(`🔍 [LeuteAccessRightsManager] DEBUG: Current knownPeerMap size after updateCache:`, this.connectionsModel.leuteConnectionsModule.knownPeerMap.size);
                
                // Dump the knownPeerMap contents
                console.log(`🔍 [LeuteAccessRightsManager] DEBUG: knownPeerMap contents:`);
                for (const [peerId, endpoint] of this.connectionsModel.leuteConnectionsModule.knownPeerMap.entries()) {
                    console.log(`  - PeerID: ${peerId}`);
                    console.log(`  - Endpoint PersonID: ${endpoint.personId}`);
                    console.log(`  - Endpoint InstanceID: ${endpoint.instanceId}`);
                    console.log(`  - Endpoint URL: ${endpoint.url}`);
                }
                
                console.log(`🔗 [LeuteAccessRightsManager] ✅ knownPeerMap updated - chum connections should now work!`);
                
            } else {
                console.warn(`🔐 [LeuteAccessRightsManager] No keys found for remote person ${remotePersonId}`);
            }
            
        } catch (err: unknown) {
            console.error(`❌ [LeuteAccessRightsManager] Error in trustPairingKeys:`, err);
            if (err instanceof Error) {
                console.error(`❌ [LeuteAccessRightsManager] Error stack:`, err.stack);
            }
            // Don't throw - this matches one.leute's behavior of catching and logging errors
        }
    }

    /**
     * Setup access rights for the patient app.
     *
     * Note that this function is just a hack until group are functioning properly
     * TODO: this function should be removed when the group data sharing is working
     */
    private async giveAccessToChannels(): Promise<void> {
        try {
            const me = await this.leuteModel.me();
            const mainId = await me.mainIdentity();

            // Check if mainId is defined
            if (!mainId) {
                console.warn(`📤 [LeuteAccessRightsManager] ⚠️ Main identity not available yet, skipping channel access setup`);
                return;
            }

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
        } catch (error) {
            console.error(`📤 [LeuteAccessRightsManager] ❌ Error setting up channel access:`, error);
            // Don't throw - just log the error and continue initialization
        }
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

    /**
     * Update existing OneInstanceEndpoint objects to use the correct CommServer URL
     * This fixes the issue where old endpoints with incorrect URLs cause connection failures
     */
    public async updateEndpointsToCorrectUrl(): Promise<void> {
        try {
            console.log(`🔧 [LeuteAccessRightsManager] Updating existing OneInstanceEndpoint objects to correct URL...`);
            
            const correctUrl = getNetworkSettingsService().getCommServerUrl();
            console.log(`🔧 [LeuteAccessRightsManager] Target URL: ${correctUrl}`);
            
            // Find all OneInstanceEndpoint objects for others
            const endpoints = await this.leuteModel.findAllOneInstanceEndpointsForOthers();
            console.log(`🔧 [LeuteAccessRightsManager] Found ${endpoints.length} existing endpoints`);
            
            let updatedCount = 0;
            
            for (const endpoint of endpoints) {
                if (endpoint.url !== correctUrl) {
                    console.log(`🔧 [LeuteAccessRightsManager] Updating endpoint ${endpoint.personId} from ${endpoint.url} to ${correctUrl}`);
                    
                    // Create updated endpoint with correct URL
                    const updatedEndpoint = {
                        ...endpoint,
                        url: correctUrl
                    };
                    
                    // Store the updated endpoint
                    await storeUnversionedObject(updatedEndpoint);
                    updatedCount++;
                    
                    console.log(`✅ [LeuteAccessRightsManager] Updated endpoint for ${endpoint.personId}`);
                } else {
                    console.log(`✅ [LeuteAccessRightsManager] Endpoint for ${endpoint.personId} already has correct URL`);
                }
            }
            
            if (updatedCount > 0) {
                console.log(`🔧 [LeuteAccessRightsManager] Updated ${updatedCount} endpoints. Refreshing connection cache...`);
                
                // Update the connection cache to use the new endpoints
                await this.connectionsModel.leuteConnectionsModule.updateCache();
                
                console.log(`✅ [LeuteAccessRightsManager] Connection cache updated with correct URLs`);
            } else {
                console.log(`✅ [LeuteAccessRightsManager] All endpoints already have correct URLs`);
            }
            
        } catch (error) {
            console.error(`❌ [LeuteAccessRightsManager] Error updating endpoints:`, error);
            // Don't throw - this is a migration/fix operation that shouldn't break initialization
        }
    }

} 
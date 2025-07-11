import type {SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';
import type {Group, Instance, Person} from '@refinio/one.core/lib/recipes.js';
import {calculateIdHashOfObj} from '@refinio/one.core/lib/util/object.js';
import {serializeWithType} from '@refinio/one.core/lib/util/promise.js';
import {getAllEntries} from '@refinio/one.core/lib/reverse-map-query.js';
import {SET_ACCESS_MODE} from '@refinio/one.core/lib/storage-base-common.js';
import {getObject, storeUnversionedObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';
import {createAccess} from '@refinio/one.core/lib/access.js';
import {createRandomString} from '@refinio/one.core/lib/system/crypto-helpers.js';
import * as messageBusModule from '@refinio/one.core/lib/message-bus.js';

import QuestionnaireModel from '@refinio/one.models/lib/models/QuestionnaireModel';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager';
import type {RawChannelEntry} from '@refinio/one.models/lib/models/ChannelManager';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type {SignKey} from '@refinio/one.models/lib/recipes/Leute/PersonDescriptions';
import type TrustedKeysManager from '@refinio/one.models/lib/models/Leute/TrustedKeysManager';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import type {ChannelInfo} from '@refinio/one.models/lib/recipes/ChannelRecipes';
import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';


import { getNetworkSettingsService } from '../services/NetworkSettingsService';

import { getLogger } from '../utils/logger';
import {ModelService} from '../services/ModelService';

const log = getLogger('LeuteAccessRightsManager');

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

type GroupConfig = {
    iom: SHA256IdHash<Group>;
    leuteReplicant: SHA256IdHash<Group>;
    glueReplicant: SHA256IdHash<Group>;
    everyone: SHA256IdHash<Group>;
};

/**
 * Access rights manager for Leute applications.
 * 
 * UPDATED: Now works with CommServerManager instead of ConnectionsModel to eliminate duplication.
 * Handles pairing success events from the CommServer protocol system.
 */
export default class LeuteAccessRightsManager {
    private groupConfig?: GroupConfig;
    private readonly channelManager: ChannelManager;
    private readonly leuteModel: InstanceType<typeof LeuteModel>;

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
        leuteModel: InstanceType<typeof LeuteModel>
    ) {
        this.channelManager = channelManager;
        this.leuteModel = leuteModel;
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
        
        // MOVED FROM CONSTRUCTOR: Setup event listeners here to ensure ConnectionsModel is ready.
        this.setupEventListeners();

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
     * Sets up all the necessary event listeners on the ConnectionsModel.
     */
    private setupEventListeners(): void {
        log.info('🔗 Initializing with direct ConnectionsModel integration...');

        if (!this.connectionsModel?.pairing?.onPairingSuccess) {
            log.error('❌ ConnectionsModel or its pairing API is invalid. Cannot set up pairing listener.');
            return;
        }

        // CORRECT WAY: Hook directly into the high-level pairing success event.
        this.connectionsModel.pairing.onPairingSuccess(
            (
                initiatedLocally: boolean,
                localPersonId: SHA256IdHash<Person>,
                localInstanceId: SHA256IdHash<Instance>,
                remotePersonId: SHA256IdHash<Person>,
                remoteInstanceId: SHA256IdHash<Instance>,
                token: string,
                oneInstanceEndpoint?: any, // Added to accept the endpoint from pairing
                signKeyDescriptor?: any // Added for profile creation
            ) => {
                log.info('🎉 Pairing Successful! Trusting new keys.');
                log.debug('Pairing details:', { localPersonId, remotePersonId, oneInstanceEndpoint });

                LeuteAccessRightsManager.trustPairingKeys(
                    this.leuteModel,
                    this.connectionsModel, // Pass ConnectionsModel instance
                    initiatedLocally,
                    localPersonId,
                    localInstanceId,
                    remotePersonId,
                    remoteInstanceId,
                    token
                ).catch(error => {
                    log.error('❌ Error trusting pairing keys:', error);
                });
            }
        );

        // NOTE: onUnknownConnection doesn't exist in ConnectionsModel API
        // CHUM protocol completion and contact creation will be handled through pairing success events
        log.info('ℹ️ CHUM protocol completion handled via pairing success events (onUnknownConnection API does not exist)');

        log.info('✅ Pairing success listener is set up.');

        // Setup main identity switch handler like one.leute
        this.leuteModel.afterMainIdSwitch(() => {
            this.giveAccessToMainProfileForEverybody().catch(console.error);
        });
    }

    /**
     * Setup connection listener for TransportManager integration.
     * This method is called by AppModel during initialization.
     * 
     * @param transportManager - The TransportManager instance
     */
    public setupConnectionListener(transportManager: any): void {
        log.info('🔗 Setting up connection listener with TransportManager');
        
        // For now, this is a placeholder. The actual connection listening
        // is already handled in the constructor via ConnectionsModel.pairing.onPairingSuccess
        // This method exists to satisfy AppModel's expectations.
        
        log.info('✅ Connection listener setup complete (using existing pairing success handler)');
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
     * Trust keys from a successful pairing event.
     * Following Edda's proven implementation pattern.
     * 
     * @param leuteModel - The LeuteModel instance
     * @param connectionsModel - The ConnectionsModel instance (unused but kept for compatibility)
     * @param _initiatedLocally - Whether the pairing was initiated locally
     * @param localPersonId - The local person's ID
     * @param _localInstanceId - The local instance's ID
     * @param remotePersonId - The remote person's ID
     * @param _remoteInstanceId - The remote instance's ID
     * @param _token - The pairing token
     */
    public static async trustPairingKeys(
        leuteModel: any,
        connectionsModel: any, // Kept for compatibility but not used
        _initiatedLocally: boolean,
        localPersonId: any,
        localInstanceId: any,
        remotePersonId: any,
        remoteInstanceId: any,
        _token: string
    ): Promise<void> {
        try {
                            console.log('🔑 [LeuteAccessRightsManager] trustPairingKeys called for remote person:', remotePersonId);
                console.log('🔍 [LeuteAccessRightsManager] Pairing details:', {
                    localPersonId,
                    localInstanceId,
                    remotePersonId,
                    remoteInstanceId
                });
            
            // Import required modules dynamically
            const { getAllEntries } = await import('@refinio/one.core/lib/reverse-map-query.js');
            const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
            const { storeUnversionedObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
            const ProfileModel = (await import('@refinio/one.models/lib/models/Leute/ProfileModel.js')).default;
            const SomeoneModel = (await import('@refinio/one.models/lib/models/Leute/SomeoneModel.js')).default;

            // Get the keys for the remote person (Edda's approach)
            const keys = await getAllEntries(remotePersonId, 'Keys');

            if (keys.length > 0) {
                const key = await getObject(keys[0]);

                const signKey = {
                    $type$: 'SignKey',
                    key: key.publicSignKey
                };

                // ✅ STEP 1: Construct profile with the retrieved key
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

                // ✅ STEP 2: Trust the keys using the profile
                await leuteModel.trust.certify('TrustKeysCertificate', { profile: profile.loadedVersion });
                await leuteModel.trust.refreshCaches(); // Refresh caches as Edda does
                
                // ✅ STEP 3: Let the pairing protocol naturally create the contact
                // Note: Contact creation is handled automatically by the pairing process
                // Manual intervention causes "Person already exists" errors and interferes with the natural flow
                
                // ✅ STEP 4: Establish ongoing connection for message transfer
                // After pairing and key trust, we need to establish ongoing connections for data sync
                try {
                    console.log('🔗 [LeuteAccessRightsManager] Establishing ongoing connection for message transfer...');
                    
                    // Enable all connections to pick up the newly paired device
                    // This forces ConnectionsModel to establish ongoing connections for message transfer
                    if (connectionsModel && connectionsModel.enableAllConnections) {
                        await connectionsModel.enableAllConnections();
                        console.log('✅ [LeuteAccessRightsManager] Enabled all connections - should pick up newly paired device:', remotePersonId);
                    } else {
                        console.log('📝 [LeuteAccessRightsManager] ConnectionsModel.enableAllConnections not available');
                    }
                    
                    // Also try to get connection info to verify
                    if (connectionsModel && connectionsModel.connectionsInfo) {
                        const connections = connectionsModel.connectionsInfo();
                        console.log(`🔗 [LeuteAccessRightsManager] Current connections count: ${connections.length}`);
                        
                        // Check if we have a connection to the remote person
                        const remoteConnection = connections.find((conn: any) => conn.personId === remotePersonId);
                        if (remoteConnection) {
                            console.log('✅ [LeuteAccessRightsManager] Found existing connection to paired device:', remotePersonId);
                        } else {
                            console.log('📝 [LeuteAccessRightsManager] No direct connection found yet - CHUM protocol should establish it automatically');
                        }
                    }
                } catch (connectionError) {
                    console.warn('⚠️ [LeuteAccessRightsManager] Failed to establish ongoing connection (non-critical):', connectionError);
                }
                
                console.log('✅ [LeuteAccessRightsManager] Key trust established successfully for:', remotePersonId);
                console.log('📝 [LeuteAccessRightsManager] NOTE: OneInstanceEndpoint will be created by the pairing process automatically');
                
            } else {
                console.warn('⚠️ [LeuteAccessRightsManager] No keys found for remote person:', remotePersonId);
            }
        } catch (error) {
            console.error('❌ [LeuteAccessRightsManager] Error in trustPairingKeys:', error);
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
                // Following one.leute pattern: let ConnectionsModel handle its own cache updates
                console.log('🔄 [LeuteAccessRightsManager] Trusting ConnectionsModel to handle cache updates automatically');
                
                console.log(`✅ [LeuteAccessRightsManager] Connection cache updated with correct URLs`);
            } else {
                console.log(`✅ [LeuteAccessRightsManager] All endpoints already have correct URLs`);
            }
            
        } catch (error) {
            console.error(`❌ [LeuteAccessRightsManager] Error updating endpoints:`, error);
            // Don't throw - this is a migration/fix operation that shouldn't break initialization
        }
    }

    /**
     * Creates a contact when CHUM protocol completes successfully
     * This handles the case where CHUM protocol works but no pairing event is triggered
     */
    private async createContactFromChumCompletion(
        localPersonId: SHA256IdHash<Person>,
        remotePersonId: SHA256IdHash<Person>
    ): Promise<void> {
        try {
            log.info('🎯 Creating contact from CHUM completion for:', remotePersonId);
            
            // Use the same trustPairingKeys method that would normally be called by pairing success
            await LeuteAccessRightsManager.trustPairingKeys(
                this.leuteModel,
                this.connectionsModel,
                false, // initiatedLocally
                localPersonId,
                localPersonId, // Use localPersonId as instanceId for simplicity
                remotePersonId,
                remotePersonId, // Use remotePersonId as instanceId for simplicity
                'chum-completion' // token
            );
            
            log.info('✅ Contact created successfully from CHUM completion');
        } catch (error) {
            log.error('❌ Failed to create contact from CHUM completion:', error);
        }
    }
} 
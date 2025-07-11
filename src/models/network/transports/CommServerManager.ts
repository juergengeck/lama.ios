/**
 * CommServer Transport Manager - Manages ConnectionsModel for CommServer protocol
 * 
 * This class creates and manages its own ConnectionsModel configured for CommServer protocol.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import type Connection from '@refinio/one.models/lib/misc/Connection/Connection';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import type ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import GroupModel from '@refinio/one.models/lib/models/Leute/GroupModel';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { createAccess } from '@refinio/one.core/lib/access.js';
import { SET_ACCESS_MODE } from '@refinio/one.core/lib/storage-base-common.js';
import { TransportType, TransportStatus, type ITransport, type ConnectionTarget, type CommServerTransportConfig } from '../../../types/transport';
import BlacklistModel from '../../BlacklistModel';
import { getLogger } from '../../../utils/logger';
import { createLamaConnectionsModel } from '../connections';
import { ChumPlugin } from '../plugins/ChumPlugin';
import { installConnectionFactory } from '../connections/ConnectionFactory';

const log = getLogger('CommServerManager');

export default class CommServerManager implements ITransport {
  public readonly type = TransportType.COMM_SERVER;
  public status: TransportStatus = TransportStatus.UNINITIALIZED;
  public readonly config: CommServerTransportConfig;

  public onConnectionEstablished: OEvent<(connection: Connection) => void> = new OEvent();
  public onConnectionClosed: OEvent<(connectionId: string, reason?: string) => void> = new OEvent();
  public onMessageReceived: OEvent<(connectionId: string, message: any) => void> = new OEvent();
  public onError: OEvent<(error: any) => void> = new OEvent();
  public onStatusChanged: OEvent<(status: TransportStatus) => void> = new OEvent();
  
  private leuteModel: InstanceType<typeof LeuteModel>;
  private channelManager: InstanceType<typeof ChannelManager>;
  private connectionsModel!: ConnectionsModel;

  constructor(
    leuteModel: InstanceType<typeof LeuteModel>, 
    config: CommServerTransportConfig,
    channelManager: InstanceType<typeof ChannelManager>
  ) {
    this.leuteModel = leuteModel;
    this.config = config;
    this.channelManager = channelManager;
  }

  async init(): Promise<void> {
    if (this.status !== TransportStatus.UNINITIALIZED) {
      log.warn(`Already initialized. Status: ${this.status}`);
      return;
    }

    log.info('🚀 Initializing...');
    this.setStatus(TransportStatus.INITIALIZING);

    try {
      // CRITICAL: Install ConnectionFactory FIRST to ensure ChumPlugin is added to all connections
      installConnectionFactory();
      const blacklistModel = new BlacklistModel();
      const blacklistGroup = await this.leuteModel.createGroup('blacklist');
      const everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName('everyone');
      await blacklistModel.init(blacklistGroup, everyoneGroup);
      
      // Use the factory to create a configured ConnectionsModel
      this.connectionsModel = createLamaConnectionsModel(
        this.leuteModel,
        'FULL_NETWORKING',
        this.config.options.commServerUrl
      );

      if (!this.connectionsModel) {
        throw new Error('ConnectionsModel could not be created.');
      }

      // Initialize the created ConnectionsModel
      await this.connectionsModel.init(blacklistModel.blacklistGroupModel);
      
      this.setupEventListeners();

      this.setStatus(TransportStatus.READY);
      log.info('✅ Initialized successfully.');
    } catch (error) {
      log.error('❌ Initialization failed', error);
      this.setStatus(TransportStatus.ERROR);
      this.onError.emit(error);
      throw error;
    }
  }

  private setupEventListeners(): void {
    this.connectionsModel.onConnectionsChange.listen(() => {
      // Logic to handle connection changes and emit onConnectionEstablished/onConnectionClosed
    });

    this.connectionsModel.onOnlineStateChange.listen((isOnline) => {
      this.setStatus(isOnline ? TransportStatus.CONNECTED : TransportStatus.DISCONNECTED);
    });

    // Note: ChumPlugin should be configured in the connections factory

    // Listen for local channel updates and propagate them to the network by creating access grants.
    // This is the "glue" that connects the local ChannelManager to the network layer.
    this.channelManager.onUpdated.listen(
      async (
        channelInfoIdHash: any,
        channelId: string,
        channelOwner: any,
        _timeOfEarliestChange: Date,
        data: any[]
      ) => {
        try {
          log.info('📢 [CommServerManager] Channel updated locally, creating access grants...');
          log.info(`  - Channel ID: ${channelId}`);
          log.info(`  - Channel Info Hash: ${channelInfoIdHash}`);
          log.info(`  - Channel Owner: ${channelOwner}`);
          log.info(`  - New Entries: ${data.length}`);

          // The 'everyone' group is used for public channels, like chat
          const everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName(
            'everyone'
          );

          // Grant access to the channel itself
          await createAccess([
            {
              id: channelInfoIdHash,
              person: [],
              group: [everyoneGroup.groupIdHash],
              mode: SET_ACCESS_MODE.ADD,
            },
          ]);

          // Grant access to each new object in the channel
          for (const entry of data) {
            await createAccess([
              {
                id: entry.hash, // The hash of the object in the channel
                person: [],
                group: [everyoneGroup.groupIdHash],
                mode: SET_ACCESS_MODE.ADD,
              },
            ]);
          }

          log.info('✅ [CommServerManager] Access grants created successfully.');
        } catch (error) {
          log.error('💥 [CommServerManager] Error creating access grants:', error);
        }
      }
    );
  }

  public async connect(target: ConnectionTarget): Promise<Connection> {
    throw new Error('CommServerManager uses invitation-based pairing, not direct connect.');
  }

  public async disconnect(connectionId: string): Promise<void> {
    // ConnectionsModel handles this internally.
  }

  public async shutdown(): Promise<void> {
    this.setStatus(TransportStatus.DISCONNECTING);
    await this.connectionsModel?.shutdown();
    this.setStatus(TransportStatus.DISCONNECTED);
    log.info('🛑 Shut down.');
  }

  private setStatus(status: TransportStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.onStatusChanged.emit(status);
  }

  public getConnectionsModel(): ConnectionsModel {
    return this.connectionsModel;
  }

  public getPairingManager(): any {
    return this.connectionsModel?.pairing;
  }

  /**
   * Create an invitation for pairing with another device
   * Delegates to the underlying ConnectionsModel pairing manager
   */
  public async createInvitation(): Promise<Invitation> {
    if (!this.connectionsModel?.pairing) {
      throw new Error('Pairing manager not available - CommServerManager not properly initialized');
    }
    
    log.info('🔗 Creating invitation through ConnectionsModel pairing manager');
    return await this.connectionsModel.pairing.createInvitation();
  }

  /**
   * Return this CommServerManager instance
   * This method exists for compatibility with InviteManager expectations
   */
  public getCommServerManager(): CommServerManager {
    return this;
  }
}
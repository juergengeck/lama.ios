/**
 * CommServer Transport Manager - Manages ConnectionsModel for CommServer protocol
 * 
 * This class creates and manages its own ConnectionsModel configured for CommServer protocol.
 */

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import GroupModel from '@refinio/one.models/lib/models/Leute/GroupModel';
import BlacklistModel from '../../BlacklistModel';
import LeuteAccessRightsManager from '../../LeuteAccessRightsManager';
import { ITransport, TransportType, TransportStatus, CommServerTransportConfig, ConnectionTarget } from '../../../types/transport';
import type Connection from '@refinio/one.models/lib/misc/Connection/Connection';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import { getLogger } from '../../../utils/logger';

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
  private leuteAccessRightsManager!: LeuteAccessRightsManager;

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
      const blacklistModel = new BlacklistModel();
      const blacklistGroup = await this.leuteModel.createGroup('blacklist');
      const everyoneGroup = await GroupModel.constructFromLatestProfileVersionByGroupName('everyone');
      await blacklistModel.init(blacklistGroup, everyoneGroup);

      // Import ConnectionsModel dynamically to create instance
      const { default: ConnectionsModel } = await import('@refinio/one.models/lib/models/ConnectionsModel.js');
    this.connectionsModel = new ConnectionsModel(this.leuteModel, {
        commServerUrl: this.config.options.commServerUrl,
        acceptIncomingConnections: true,   // ✅ ENABLED: Required for CHUM service functions
        establishOutgoingConnections: true, // ✅ ENABLED: Required for full CHUM protocol support
        allowPairing: true,                // ✅ ENABLED: Keep pairing API available
        acceptUnknownInstances: false,     // ✅ MATCHES one.leute: Only accept known instances
        acceptUnknownPersons: true,        // ✅ CHANGED: Allow CHUM protocol to handle unknown persons
        allowDebugRequests: true,          // ✅ ENABLED: Allow debug requests
        pairingTokenExpirationDuration: 2147483647 // ✅ MATCHES one.leute: Very long expiration
      });
      
    this.leuteAccessRightsManager = new LeuteAccessRightsManager(
      this.channelManager,
      this.connectionsModel,
      this.leuteModel
    );
    
    const iomGroup = await this.leuteModel.createGroup('iom');
    const leuteReplicantGroup = await this.leuteModel.createGroup('leuteReplicant');
    const glueReplicantGroup = await this.leuteModel.createGroup('glueReplicant');
    
      await this.leuteAccessRightsManager.init({
      iom: iomGroup.groupIdHash,
      leuteReplicant: leuteReplicantGroup.groupIdHash,
      glueReplicant: glueReplicantGroup.groupIdHash,
        everyone: everyoneGroup.groupIdHash,
      });

      this.setupPairingCallback();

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
  }

  private setupPairingCallback(): void {
    if (!this.connectionsModel.pairing) return;
    
    // Create a properly bound callback that provides the required parameters
    const pairingCallback = (
        initiatedLocally: boolean,
        localPersonId: any,
        localInstanceId: any,
        remotePersonId: any,
        remoteInstanceId: any,
      token: string
    ) => {
      return LeuteAccessRightsManager.trustPairingKeys(
        this.leuteModel,           // ✅ CORRECT: Pass the full leuteModel
        this.connectionsModel,     // ✅ CORRECT: Pass the connectionsModel
        initiatedLocally,
        localPersonId,
        localInstanceId,
        remotePersonId,
        remoteInstanceId,
        token
      );
    };

    this.connectionsModel.pairing.onPairingSuccess(pairingCallback);
  }

  public async connect(target: ConnectionTarget): Promise<Connection> {
    throw new Error('CommServerManager uses invitation-based pairing, not direct connect.');
  }

  public async disconnect(connectionId: string): Promise<void> {
    // ConnectionsModel handles this internally.
  }

  public async shutdown(): Promise<void> {
    this.setStatus(TransportStatus.DISCONNECTING);
    await this.leuteAccessRightsManager?.shutdown();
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
/**
 * InviteManager
 * 
 * Manages sharing contact information through QR codes and invitation links
 * using the proper one.leute pattern for peer-to-peer connections.
 */

import { AppModel } from '../AppModel';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import { TransportType } from '../../types/transport';

export class InviteManager extends StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init"> {
  public onUpdated: OEvent<() => void>;

  private leuteModel: LeuteModel;
  private appModel: AppModel;

  constructor(leuteModel: LeuteModel, appModel: AppModel) {
    super();
    
    this.leuteModel = leuteModel;
    this.appModel = appModel;

    // Set up state machine
    this.addState('Uninitialised');
    this.addState('Initialised');
    this.setInitialState('Uninitialised');
    this.addEvent('init');
    this.addEvent('shutdown');
    this.addTransition('init', 'Uninitialised', 'Initialised');
    this.addTransition('shutdown', 'Initialised', 'Uninitialised');

    this.onUpdated = new OEvent<() => void>();
  }

  async init(): Promise<void> {
    this.triggerEvent("init");
  }

  async shutdown(): Promise<void> {
    this.triggerEvent("shutdown");
  }

  /**
   * Generate invitation URL with clean, isolated flow
   * This method creates the invitation URL directly without any intermediate steps
   * that could interfere with clipboard operations.
   */
  async generateCleanInvitationUrl(domainName?: string): Promise<string> {
    console.log('[InviteManager] 🔧 CLEAN GENERATION: Starting isolated invitation URL generation...');
    
    const transportManager = this.appModel.getTransportManager();
    if (!transportManager) {
      throw new Error('TransportManager not available');
    }
    
    // Get CommServerManager from TransportManager
    const commServerTransport = transportManager.getTransport(TransportType.COMM_SERVER);
    if (!commServerTransport) {
        throw new Error('CommServer transport not available');
    }
    
    console.log('[InviteManager] 🔧 CLEAN GENERATION: Creating raw invitation...');
    const rawInvitation = await commServerTransport.createInvitation();
    
    // 🔍 CRITICAL: Log the actual object structure to see what we're dealing with
    console.log('[InviteManager] 🔍 RAW INVITATION OBJECT ANALYSIS:');
    console.log('  - Type:', typeof rawInvitation);
    console.log('  - Constructor:', rawInvitation?.constructor?.name);
    console.log('  - Keys:', Object.keys(rawInvitation));
    console.log('  - Own property names:', Object.getOwnPropertyNames(rawInvitation));
    console.log('  - Prototype:', Object.getPrototypeOf(rawInvitation));
    console.log('  - JSON stringifiable:', JSON.stringify(rawInvitation));
    
    // 🔧 FORCE PLAIN OBJECT EXTRACTION: Extract values explicitly as strings
    const token = String(rawInvitation.token || '');
    const publicKey = String(rawInvitation.publicKey || '');
    const url = String(rawInvitation.url || '');
    
    console.log('[InviteManager] 🔧 EXTRACTED VALUES:');
    console.log('  - Token type:', typeof token, 'length:', token.length);
    console.log('  - PublicKey type:', typeof publicKey, 'length:', publicKey.length);
    console.log('  - URL type:', typeof url, 'length:', url.length);
    
    // Validate required fields
    if (!token || !publicKey || !url) {
      throw new Error(`Invalid invitation data: missing required fields - token:${!!token} publicKey:${!!publicKey} url:${!!url}`);
    }
    
    console.log('[InviteManager] 🔧 CLEAN GENERATION: Building invitation URL...');
    
    // Create invitation data object as PLAIN object (not from one.models)
    const invitationData = {
      token: token,
      publicKey: publicKey,
      url: url
    };
    
    // 🔍 VERIFY PLAIN OBJECT: Log the plain object we created
    console.log('[InviteManager] 🔍 PLAIN INVITATION DATA:');
    console.log('  - Type:', typeof invitationData);
    console.log('  - Constructor:', invitationData?.constructor?.name);
    console.log('  - Keys:', Object.keys(invitationData));
    console.log('  - JSON:', JSON.stringify(invitationData));
    
    // Serialize and encode the data
    const serializedData = JSON.stringify(invitationData);
    const encodedData = encodeURIComponent(serializedData);
    
    console.log('[InviteManager] 🔍 SERIALIZATION:');
    console.log('  - Serialized length:', serializedData.length);
    console.log('  - Encoded length:', encodedData.length);
    console.log('  - Serialized preview:', serializedData.substring(0, 100));
    
    // Get domain
    const finalDomain = domainName || this.getEddaDomainFromSettings();
    
    // Construct the complete URL as a plain string
    const completeUrl = `https://${finalDomain}/invites/invitePartner/?invited=true/#${encodedData}`;
    
    // 🔍 FINAL URL VERIFICATION: Ensure it's a plain string
    console.log('[InviteManager] 🔧 FINAL URL VERIFICATION:');
    console.log('  - URL type:', typeof completeUrl);
    console.log('  - URL constructor:', completeUrl?.constructor?.name);
    console.log('  - URL length:', completeUrl.length);
    console.log('  - URL preview:', completeUrl.substring(0, 100) + '...');
    
    // Return a guaranteed plain string
    return String(completeUrl);
  }

  /**
   * Generate invitation URL
   */
  async generateInvitationUrl(domainName?: string): Promise<string> {
    const transportManager = this.appModel.getTransportManager();
    if (!transportManager) {
      throw new Error('TransportManager not available');
    }
    
    console.log('[TransportManager] Creating invitation via ConnectionsModel...');
    
    // Get CommServerManager from TransportManager
    const commServerTransport = transportManager.getTransport(TransportType.COMM_SERVER);
    if (!commServerTransport) {
        throw new Error('CommServer transport not available');
    }
    
    const invitation = await commServerTransport.createInvitation();
    
    // Use edda.one format with 'url' field (NOT 'commServerUrl')
    const invitationData = {
      token: invitation.token,
      publicKey: invitation.publicKey,
      url: invitation.url  // Use 'url' to match edda.one format exactly
    };
    
    const serializedData = JSON.stringify(invitationData);
    // Use URL encoding to match edda.one format, not base64
    const encodedData = encodeURIComponent(serializedData);
    
    // Get domain from settings or use provided/default value
    const finalDomain = domainName || this.getEddaDomainFromSettings();
    
    // Construct the full URL with the correct path and URL-encoded fragment
    return `https://${finalDomain}/invites/invitePartner/?invited=true/#${encodedData}`;
  }

  /**
   * Get edda domain from settings with fallback
   */
  private getEddaDomainFromSettings(): string {
    try {
      // Try to get from NetworkSettingsService
      const { getNetworkSettingsService } = require('@src/services/NetworkSettingsService');
      const networkService = getNetworkSettingsService();
      return networkService.getEddaDomain();
    } catch (error) {
      console.warn('[InviteManager] Could not get edda domain from settings, using default:', error);
      return 'edda.dev.refinio.one';
    }
  }

  /**
   * Create CommServer invitation through TransportManager
   */
  async createCommServerInvitation(): Promise<Invitation> {
    const transportManager = this.appModel.getTransportManager();
    if (!transportManager) {
      throw new Error('TransportManager not available');
    }
    
    console.log('[InviteManager] Creating invitation via CommServerManager...');
    
    // Get CommServerManager from TransportManager
    const commServerTransport = transportManager.getTransport(TransportType.COMM_SERVER);
    if (!commServerTransport) {
        throw new Error('CommServer transport not available');
    }
    
    return await commServerTransport.createInvitation();
  }

  /**
   * Accept invitation from URL
   */
  async acceptInvitationFromUrl(inviteUrl: string): Promise<void> {
    const invitationData = await this.extractInvitationFromHash(inviteUrl);
    if (!invitationData) {
      throw new Error('Invalid invitation data in URL');
    }
    
    await this.connectUsingInvitation(invitationData);
  }

  /**
   * Extract invitation data from URL hash fragment
   * Maps edda.one format to ConnectionsModel format
   */
  private async extractInvitationFromHash(url: string): Promise<any | null> {
    try {
      const hashIndex = url.indexOf('#');
      if (hashIndex === -1) {
        return null;
      }
      
      const hashData = url.substring(hashIndex + 1);
      // Use URL decoding to parse the fragment
      const decodedData = decodeURIComponent(hashData);
      const rawData = JSON.parse(decodedData);
      
      // Map edda.one format to ConnectionsModel format
      // edda.one uses 'url', but support 'commServerUrl' as fallback
      return {
        token: rawData.token,
        publicKey: rawData.publicKey,
        url: rawData.url || rawData.commServerUrl  // Prioritize 'url' over 'commServerUrl'
      };
    } catch (error) {
      return null;
    }
  }

  /**
   * Connect using invitation data
   */
  async connectUsingInvitation(invitation: any): Promise<void> {
    const transportManager = this.appModel.getTransportManager();
    if (!transportManager) {
      throw new Error('TransportManager not available');
    }

    const commServerTransport = transportManager.getTransport(TransportType.COMM_SERVER);
    if (!commServerTransport) {
        throw new Error('CommServer transport not available');
    }

    const pairingManager = commServerTransport.getPairingManager();
    if (!pairingManager) {
      throw new Error('PairingManager not available');
    }

    // First, we need to establish a connection to the other party.
    // The `connectUsingInvitation` method on the `PairingManager` is for the initiator.
    // Since we are the recipient, we need to wait for the initiator to connect to us.
    // The `PairingManager` will emit an `onConnection` event when a new connection is established.
    // We can listen for this event and then call `acceptInvitation` on the `PairingManager`.

    console.log('[InviteManager] Waiting for incoming connection to accept invitation...');

    pairingManager.onConnection.listen(async (connection: any) => {
      console.log(`[InviteManager] New connection received: ${connection.id}`);
      // Now that we have a connection, we can accept the invitation.
      // The `acceptInvitation` method will handle the rest of the pairing protocol.
      try {
        await pairingManager.acceptInvitation(connection, invitation);
        console.log('[InviteManager] Invitation accepted successfully.');
      } catch (error) {
        console.error('[InviteManager] Error accepting invitation:', error);
      }
    });

    // To trigger the connection, the initiator (edda.one) needs to connect to our CommServer.
    // The invitation contains our CommServer URL.
    // We don't need to do anything here to initiate the connection, we just need to be listening.
    // The `TransportManager` and `CommServerManager` are already listening for incoming connections.
  }

  /**
   * Generate QR code data
   */
  async generateQrCodeData(): Promise<string> {
    return await this.generateInvitationUrl();
  }

  /**
   * Generate deep link for invitations
   */
  async generateDeepLink(): Promise<string> {
    return await this.generateInvitationUrl();
  }

  /**
   * Generate text invitation
   */
  async generateTextInvite(): Promise<string> {
    const inviteUrl = await this.generateInvitationUrl();
    return `Join me on Lama! Use this link to connect: ${inviteUrl}`;
  }

  /**
   * Generate invite data for QR code
   */
  async generateInviteData(): Promise<string> {
    return await this.generateInvitationUrl();
  }
} 
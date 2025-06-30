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
    
    console.log('[InviteManager] Connecting using invitation via CommServerManager...');
    
    // Get CommServerManager from TransportManager
    const commServerTransport = transportManager.getTransport(TransportType.COMM_SERVER);
    if (!commServerTransport) {
        throw new Error('CommServer transport not available');
    }
    
    await commServerTransport.connectUsingInvitation(invitation);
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
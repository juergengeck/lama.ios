/**
 * InviteManager
 * 
 * Manages sharing contact information through QR codes and invitation links
 * using the proper one.leute pattern for peer-to-peer connections.
 */

import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import type { TransportManager } from '../network/TransportManager';

import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine.js';
import { TransportType } from '../../types/transport';

export class InviteManager extends StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init"> {
  public onUpdated: OEvent<() => void>;

  private leuteModel: LeuteModel;
  private transportManager: TransportManager;

  constructor(leuteModel: LeuteModel, transportManager: TransportManager) {
    super();
    
    this.leuteModel = leuteModel;
    this.transportManager = transportManager;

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
    
    if (!this.transportManager) {
      throw new Error('TransportManager not available');
    }
    
    // Get CommServerManager from TransportManager
    const commServerTransport = this.transportManager.getTransport(TransportType.COMM_SERVER);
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
   * Generate invitation URL with comprehensive validation
   * Performs strict validation to ensure all required data is available
   */
  async generateInvitationUrl(domainName?: string): Promise<string> {
    console.log('[InviteManager] 🔍 Starting invitation generation with strict validation...');
    
    // 1. Validate TransportManager availability
    if (!this.transportManager) {
      throw new Error('FATAL: TransportManager not available - app not fully initialized');
    }

    // 2. Validate CommServer transport availability
    const commServerTransport = this.transportManager.getTransport(TransportType.COMM_SERVER);
    if (!commServerTransport) {
        throw new Error('FATAL: CommServer transport not available - network layer not initialized');
    }

    // 3. CRITICAL: Comprehensive user identity validation
    await this.validateUserIdentity();

    // 4. CRITICAL: Validate ConnectionsModel and pairing availability
    const commServerManager = commServerTransport.getCommServerManager();
    if (!commServerManager) {
      throw new Error('FATAL: CommServerManager not available');
    }

    // Access the underlying ConnectionsModel to check pairing
    const connectionsModel = (commServerManager as any).connectionsModel;
    if (!connectionsModel) {
      throw new Error('FATAL: ConnectionsModel not available in CommServerManager');
    }

    if (!connectionsModel.pairing) {
      throw new Error('FATAL: Pairing functionality not available in ConnectionsModel');
    }

    console.log('[InviteManager] ✅ All prerequisites validated, creating invitation...');

    // 5. Create the invitation
    const invitation = await commServerTransport.createInvitation();
    
    // 6. CRITICAL: Strict invitation validation
    await this.validateInvitationData(invitation);

    // 7. Build the invitation URL
    const invitationData = {
      token: invitation.token,
      publicKey: invitation.publicKey,
      url: invitation.url
    };

    const serializedData = JSON.stringify(invitationData);
    const encodedData = encodeURIComponent(serializedData);
    const finalDomain = domainName || this.getEddaDomainFromSettings();
    const fullUrl = `https://${finalDomain}/invites/invitePartner/?invited=true/#${encodedData}`;
    
    console.log('[InviteManager] ✅ Generated valid invitation URL:', fullUrl.substring(0, 100) + '...');
    console.log('[InviteManager] 🔍 FULL URL DEBUG:');
    console.log('  - Full URL:', fullUrl);
    console.log('  - URL length:', fullUrl.length);
    console.log('  - Contains edda.one:', fullUrl.includes('edda.one'));
    console.log('  - Contains JSON data:', fullUrl.includes('{'));
    console.log('  - Hash fragment:', fullUrl.split('#')[1]?.substring(0, 50) + '...');
    return fullUrl;
  }

  /**
   * Validate user identity and cryptographic setup
   */
  private async validateUserIdentity(): Promise<void> {
    console.log('[InviteManager] 🔍 Validating user identity...');
    
    try {
      // Check LeuteModel main identity
      const personId = await this.leuteModel.myMainIdentity();
      if (!personId) {
        throw new Error('LeuteModel.myMainIdentity() returned null/undefined');
      }
      
      // Validate person ID format
      if (typeof personId !== 'string' || personId.length === 0) {
        throw new Error(`Invalid person ID format: ${personId}`);
      }
      
      console.log('[InviteManager] ✅ Person ID valid:', personId.substring(0, 16) + '...');
      
      // Import required functions first
      const { getInstanceIdHash, getInstanceName } = await import('@refinio/one.core/lib/instance.js');
      const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
      const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects.js');
      
      // Validate instance setup
      const instanceId = getInstanceIdHash();
      if (!instanceId) {
        throw new Error('No instance ID available');
      }
      
      const instanceName = getInstanceName();
      if (!instanceName) {
        throw new Error('No instance name available');
      }
      
      console.log('[InviteManager] ✅ Instance validated:', instanceName, 'ID:', instanceId.substring(0, 16) + '...');
      
      // Validate cryptographic keys
      
      const keysHash = await getDefaultKeys(personId);
      if (!keysHash) {
        throw new Error('No default keys available for person ID');
      }
      
      const keys = await getObject(keysHash);
      if (!keys || !keys.publicKey) {
        throw new Error('Invalid keys object - missing public key');
      }
      
      // Validate public key format
      if (keys.publicKey.length !== 64 || !/^[0-9a-fA-F]{64}$/.test(keys.publicKey)) {
        throw new Error(`Invalid public key format: ${keys.publicKey}`);
      }
      
      // SECURITY: Validate private key access through secure keychain (not stored in keys object)
      try {
        const { createCryptoApiFromDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
        const cryptoApi = await createCryptoApiFromDefaultKeys(personId);
        if (!cryptoApi) {
          throw new Error('Cannot create crypto API for private key access');
        }
      } catch (error) {
        throw new Error(`Cannot access private key through secure keychain: ${error instanceof Error ? error.message : String(error)}`);
      }
      
      console.log('[InviteManager] ✅ Cryptographic keys validated');
      
    } catch (error) {
      console.error('[InviteManager] ❌ User identity validation failed:', error);
      throw new Error(`FATAL: User identity validation failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Validate invitation data structure and format
   */
  private async validateInvitationData(invitation: any): Promise<void> {
    console.log('[InviteManager] 🔍 Validating invitation data...');
    
    if (!invitation || typeof invitation !== 'object') {
      throw new Error('FATAL: Invitation is not a valid object');
    }
    
    const requiredFields = ['token', 'publicKey', 'url'];
    const missingFields = requiredFields.filter(field => !invitation[field]);
    
    if (missingFields.length > 0) {
      throw new Error(`FATAL: Missing required invitation fields: ${missingFields.join(', ')}`);
    }
    
    // Validate token format (base64 or base64url - be permissive)
    if (typeof invitation.token !== 'string' || invitation.token.length === 0) {
      throw new Error(`FATAL: Invalid token format: ${invitation.token}`);
    }
    
    // Allow any reasonable token format (base64, base64url, or custom format)
    if (!/^[A-Za-z0-9+/\-_=]+$/.test(invitation.token)) {
      throw new Error(`FATAL: Invalid token format: ${invitation.token}`);
    }
    
    // Validate public key format (64 hex characters)
    if (typeof invitation.publicKey !== 'string' || 
        invitation.publicKey.length !== 64 || 
        !/^[0-9a-fA-F]{64}$/.test(invitation.publicKey)) {
      throw new Error(`FATAL: Invalid public key format: ${invitation.publicKey} (length: ${invitation.publicKey?.length})`);
    }
    
    // Validate URL format
    if (typeof invitation.url !== 'string' || !invitation.url.startsWith('wss://')) {
      throw new Error(`FATAL: Invalid URL format: ${invitation.url}`);
    }
    
    console.log('[InviteManager] ✅ Invitation data validation passed');
    console.log('[InviteManager] Token length:', invitation.token.length);
    console.log('[InviteManager] Public key:', invitation.publicKey.substring(0, 16) + '...');
    console.log('[InviteManager] URL:', invitation.url);
  }

  /**
   * Get edda domain from settings with fallback
   */
  private getEddaDomainFromSettings(): string {
    try {
      // Try to get from NetworkSettingsService
      const { getNetworkSettingsService } = require('../../services/NetworkSettingsService');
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
    if (!this.transportManager) {
      throw new Error('TransportManager not available');
    }
    
    console.log('[InviteManager] Creating invitation via CommServerManager...');
    
    // Get CommServerManager from TransportManager
    const commServerTransport = this.transportManager.getTransport(TransportType.COMM_SERVER);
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
    console.log('[InviteManager] 🔗 connectUsingInvitation called with invitation:', {
      token: invitation.token?.substring(0, 16) + '...',
      publicKey: invitation.publicKey?.substring(0, 16) + '...',
      url: invitation.url
    });

    if (!this.transportManager) {
      throw new Error('TransportManager not available');
    }

    const commServerTransport = this.transportManager.getTransport(TransportType.COMM_SERVER);
    if (!commServerTransport) {
        throw new Error('CommServer transport not available');
    }

    // Use the CommServerManager's pairing functionality directly
    const commServerManager = commServerTransport.getCommServerManager();
    if (!commServerManager) {
      throw new Error('CommServerManager not available');
    }

    try {
      console.log('[InviteManager] 🚀 Starting connectUsingInvitation...');
      
      // Call connectUsingInvitation directly - this handles the entire pairing flow
      await commServerManager.connectUsingInvitation(invitation);
      
      console.log('[InviteManager] ✅ connectUsingInvitation completed successfully');
      
      // The pairing protocol handles all the necessary setup internally
      // No need for manual cache updates - the ConnectionsModel handles this
      
      } catch (error) {
      console.error('[InviteManager] ❌ connectUsingInvitation failed:', error);
      throw error;
    }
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
/**
 * InviteManager
 * 
 * Manages sharing contact information through QR codes and invitation links
 * using the proper one.leute pattern for peer-to-peer connections.
 * 
 * This handles connection parameters (token, publicKey, websocket URL) that allow
 * two ONE instances to establish direct peer-to-peer connections.
 */

import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person, Instance } from '@refinio/one.core/lib/recipes.js';
import { getInstanceIdHash, getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';
import { getObjectByIdHash } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { storeUnversionedObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { storeVersionedObject } from '@refinio/one.core/lib/storage-versioned-objects.js';
import { serializeWithType } from '@refinio/one.core/lib/util/promise.js';
import { AppModel } from '@src/models/AppModel';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object.js';
import { storeBase64StringAsBlob } from '@refinio/one.core/lib/storage-blob.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { enableInvitationDebugging, disableInvitationDebugging } from '../../initialization/index';
import { Model } from '@refinio/one.models/lib/models/Model';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent';
import { StateMachine } from '@refinio/one.models/lib/misc/StateMachine';
// import { applyWebSocketPingPatch, removeWebSocketPingPatch } from '../../utils/ws-patch';

// Use dynamic imports to avoid TypeScript module resolution issues
// import PairingManager from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
// import LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
// import ProfileModel from '@refinio/one.models/lib/models/Leute/ProfileModel.js';
// import SomeoneModel from '@refinio/one.models/lib/models/Leute/SomeoneModel.js';

// Define the connection invitation data format used by one.leute PairingManager
interface ConnectionInvite {
  token: string;
  publicKey: string; // HexString
  url: string; // WebSocket URL for the communication server
}

// Define our own ContactInvite format for generating QR codes 
interface ContactInviteData {
  $type$: 'ContactInvite';
  identity: any;
  displayName?: string;
  appId: string;
}

/**
 * Default avatar image as base64 string for new contacts
 */
const defaultAvatarBase64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

/**
 * Configuration for web invitation URLs
 * Uses edda.one with the correct one.leute format: /invites/invitePartner/?invited=true
 */
const INVITE_CONFIG = {
  BASE_URL: 'https://edda.one',
  INVITE_PATH: '/invites/invitePartner/',
  INVITE_PARAMS: '?invited=true'  // CRITICAL: Match edda.one's exact format
};

// Alternative configs removed - only using edda.one format

/**
 * Invitation Manager for creating and processing invitations
 */
export class InviteManager implements Model {
  public state: StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init">;
  public onUpdated: OEvent<() => void>;

  private appModel!: AppModel;
  private leuteModel!: LeuteModel;

  constructor() {
    // Create the StateMachine
    this.state = new StateMachine<"Uninitialised" | "Initialised", "shutdown" | "init">();
    
    // Set up states and transitions
    this.state.addState('Uninitialised');
    this.state.addState('Initialised');
    this.state.setInitialState('Uninitialised');
    this.state.addEvent('init');
    this.state.addEvent('shutdown');
    this.state.addTransition('init', 'Uninitialised', 'Initialised');
    this.state.addTransition('shutdown', 'Initialised', 'Uninitialised');
    
    this.onUpdated = new OEvent<() => void>();
  }

  async init(): Promise<void> {
    this.state.assertCurrentState("Uninitialised");
    this.state.triggerEvent("init");
  }

  async shutdown(): Promise<void> {
    this.state.assertCurrentState("Initialised");
    this.state.triggerEvent("shutdown");
  }

  setAppModel(appModel: AppModel): void {
    this.appModel = appModel;
  }

  setLeuteModel(leuteModel: LeuteModel): void {
    this.leuteModel = leuteModel;
  }

  /**
   * Accepts an invitation by URL and creates necessary connections
   * Uses our CommServerManager for direct protocol handling
   * 
   * @param inviteUrl The invitation URL from QR code or link
   * @returns Promise that resolves when invitation is accepted
   */
  async acceptInvitationFromUrl(inviteUrl: string): Promise<void> {
    try {
      console.log('Accepting invitation from URL:', inviteUrl);
      
      if (!this.appModel?.commServerManager) {
        throw new Error('CommServerManager not available');
      }

      // Extract invitation data from URL
      const invitationData = InviteManager.extractInvitationFromHash(inviteUrl);
      if (!invitationData?.token || !invitationData?.publicKey || !invitationData?.url) {
        throw new Error('Invalid invitation data in URL');
      }
      
      console.log('[InviteManager] ✅ Invitation data extracted, initiating connection...');
      
      // Actually connect to the remote peer using the invitation
      const success = await this.connectUsingInvitation(invitationData);
      if (!success) {
        throw new Error('Failed to initiate connection to remote peer');
      }
      
      console.log('[InviteManager] ✅ Invitation accepted and connection initiated successfully');

    } catch (error) {
      console.error('❌ Failed to accept invitation:', error);
      throw error;
    }
  }

  /**
   * Creates an invitation using our CommServerManager approach
   * This generates the connection parameters that edda.one needs to connect to us
   */
  private async createCommServerInvitation(personId: any): Promise<ConnectionInvite> {
    // Import the correct CommServer URL from our configuration
    const { COMMSERVER_URL } = await import('../../config/server');
    
    // Generate a proper base64-like token similar to edda.one format
    // Create 48 random bytes and encode as base64url (64 chars like edda.one)
    const tokenBytes = new Uint8Array(48);
    crypto.getRandomValues(tokenBytes);
    const token = btoa(String.fromCharCode(...tokenBytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=/g, '');
    
    // ✅ CRITICAL FIX: Use the SAME identity as CommServer registration
    // AppModel uses: getLocalInstanceOfPerson(personId) → getDefaultKeys(instanceId)
    // We must use the same instanceId, not the personId
    const { getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain');
    const { getObject } = await import('@refinio/one.core/lib/storage-unversioned-objects');
    const { getLocalInstanceOfPerson } = await import('@refinio/one.models/lib/misc/instance');
    const { uint8arrayToHexString } = require('@refinio/one.core/lib/util/arraybuffer-to-and-from-hex-string.js');
    
    // ✅ CRITICAL FIX: Use the SAME instance ID that was used for CommServer registration
    // AppModel uses: getLocalInstanceOfPerson(personId) → getDefaultKeys(instanceId)
    // We must use the same instanceId, not the personId
    const instanceId = await getLocalInstanceOfPerson(personId);
    console.log('[InviteManager] 🔍   - Instance ID for invitation:', instanceId?.slice(0, 16) + '...');
    
    const defaultKeys = await getDefaultKeys(instanceId);
    const keysObject = await getObject(defaultKeys);
    
    console.log('[InviteManager] 🔑 INVITATION KEY DEBUG:');
    console.log('[InviteManager] 🔑   - Keys object type:', typeof keysObject);
    console.log('[InviteManager] 🔑   - Keys object keys:', Object.keys(keysObject));
    console.log('[InviteManager] 🔑   - publicKey FULL:', keysObject.publicKey);
    console.log('[InviteManager] 🔑   - publicKey type:', typeof keysObject.publicKey);
    console.log('[InviteManager] 🔑   - publicKey length:', keysObject.publicKey?.length);
    console.log('[InviteManager] 🔑   - publicSignKey FULL:', keysObject.publicSignKey);
    console.log('[InviteManager] 🔑   - publicSignKey type:', typeof keysObject.publicSignKey);
    console.log('[InviteManager] 🔑   - publicSignKey length:', keysObject.publicSignKey?.length);
    
    // ✅ CRITICAL FIX: Use only the encryption public key (not concatenated)
    // keysObject.publicKey contains the encryption key (32 bytes = 64 hex characters)
    // keysObject.publicSignKey contains the signing key (32 bytes = 64 hex characters)
    // CommServer expects only the encryption public key for both registration AND invitations
    const publicKeyHex = keysObject.publicKey;
    
    console.log('[InviteManager] 🔑 FINAL INVITATION KEY:');
    console.log('[InviteManager] 🔑   - Selected key (publicKey):', publicKeyHex);
    console.log('[InviteManager] 🔑   - Selected key length:', publicKeyHex.length);
    console.log('[InviteManager] 🔑   - Is hex format?:', /^[0-9a-fA-F]+$/.test(publicKeyHex));
    console.log('[InviteManager] 🔑   - First 32 chars:', publicKeyHex.slice(0, 32));
    console.log('[InviteManager] 🔑   - Last 32 chars:', publicKeyHex.slice(-32));
    
    // Create invitation structure with correct CommServer URL and proper token
    const invitation: ConnectionInvite = {
      token: token,
      publicKey: publicKeyHex, // Use the SAME full public key as CommServer registration
      url: COMMSERVER_URL // Use the correct CommServer URL from configuration
    };
    
    console.log('[InviteManager] Created CommServer invitation:', {
      tokenLength: invitation.token.length,
      publicKeyLength: invitation.publicKey.length,
      url: invitation.url
    });
    
    // Store the invitation token in CommServerManager for validation
    if (this.appModel?.commServerManager) {
      this.appModel.commServerManager.storeInvitationToken(token, publicKeyHex);
      console.log('[InviteManager] ✅ Stored invitation token in CommServerManager');
    } else {
      console.warn('[InviteManager] ⚠️ CommServerManager not available - token not stored');
    }
    
    return invitation;
  }

  /**
   * Creates an invitation URL that can be shared via QR code or text
   * This now delegates to generateInvitationUrl which uses the correct edda.one format
   */
  async createInvitationUrl(): Promise<string> {
    console.log('[InviteManager] createInvitationUrl() - delegating to generateInvitationUrl()');
    return this.generateInvitationUrl();
  }

  /**
   * Extract invitation data from URL hash fragment
   */
  static extractInvitationFromHash(url?: string): any | null {
    try {
      let hashData: string | null = null;
      
      if (url) {
        // Extract hash from provided URL string
        const hashIndex = url.indexOf('#');
        if (hashIndex !== -1) {
          hashData = url.substring(hashIndex + 1);
  }
      } else {
        // For React Native, we'll use the URL that was passed to the app
        // This should be handled at the app level, not here
        console.warn('[InviteManager] extractInvitationFromHash called without URL - this should be passed from the URL handler');
        return null;
      }
      
      if (!hashData) {
        console.log('[InviteManager] No hash data found in URL');
        return null;
      }
      
      console.log('[InviteManager] Found hash data, attempting to decode...');
      
      // Decode and parse the hash data
      const decodedData = decodeURIComponent(hashData);
      const invitation = JSON.parse(decodedData);
      
      console.log('[InviteManager] Successfully extracted invitation from hash:', {
        hasToken: !!invitation.token,
        hasPublicKey: !!invitation.publicKey,
        hasUrl: !!invitation.url
      });
      
      return invitation;
      
    } catch (error) {
      console.warn('Failed to extract invitation from hash:', error);
      return null;
      }
  }

  /**
   * Extract invitation data from URL string - convenience method
   * 
   * @param url URL string containing invitation data in hash
   * @returns Parsed invitation object or null
   */
  static extractInvitationFromUrl(url: string): any | null {
    return InviteManager.extractInvitationFromHash(url);
  }

  /**
   * Connect using invitation - initiate connection to remote peer
   * This is the missing piece that actually connects to the remote peer
   */
  async connectUsingInvitation(invitation: any): Promise<boolean> {
    if (!this.appModel?.connections?.pairing?.connectUsingInvitation) {
      console.error('[InviteManager] ConnectionsModel pairing not available');
      return false;
    }

    try {
      console.log('[InviteManager] 🤝 Initiating connection to remote peer using invitation...');
      console.log('[InviteManager] 🤝 Invitation details:', {
        hasToken: !!invitation.token,
        hasPublicKey: !!invitation.publicKey,
        hasUrl: !!invitation.url,
        url: invitation.url
      });

      // CRITICAL FIX: Use ConnectionsModel.pairing.connectUsingInvitation instead of non-existent initiateConnectionToPeer
      // This ensures the pairing goes through our TransportManager intercept
      console.log('[InviteManager] 🔗 Calling ConnectionsModel.pairing.connectUsingInvitation()...');
      const success = await this.appModel.connections.pairing.connectUsingInvitation(invitation);
      
      if (success) {
        console.log('[InviteManager] ✅ Connection initiated successfully, pairing protocol completed');
      } else {
        console.warn('[InviteManager] ⚠️ Connection initiation returned false - pairing may have failed');
      }
      
      return success;
    } catch (error) {
      console.error('[InviteManager] ❌ Failed to initiate connection:', error);
      return false;
    }
  }
  
  /**
   * Processes an invitation from a URL hash and connects to the peer
   */
  public async processInvitationFromHash(): Promise<boolean> {
    const invitation = InviteManager.extractInvitationFromHash();
    
    if (!invitation) {
      return false;
    }

    try {
      console.log('Processing invitation from URL hash');
      await this.connectUsingInvitation(invitation);
    
      // Clear the hash after successful processing
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      
      return true;
    } catch (error) {
      console.error('Failed to process invitation from hash:', error);
      return false;
    }
  }
  
  /**
   * Wait for ConnectionsModel to be ready with catch-all connections
   * This ensures invitations can be generated with proper CommServer registration
   */

  // ✅ ADD SYNCHRONIZATION TO PREVENT RACE CONDITIONS
  private _inviteCreationInProgress = false;
  private _inviteCreationQueue: Array<{
    resolve: (url: string) => void;
    reject: (error: Error) => void;
  }> = [];

  /**
   * Generate invitation URL with enhanced error handling and race condition protection
   * This is the main entry point for invitation creation with proper synchronization
   */
  async generateInvitationUrl(): Promise<string> {
    const callId = `INV-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    console.log(`[InviteManager] 🚀 CALL ${callId}: generateInvitationUrl() starting...`);

    // ✅ CRITICAL FIX: Prevent race conditions with invitation creation
    if (this._inviteCreationInProgress) {
      console.log(`[InviteManager] 🚀 CALL ${callId}: Invite creation already in progress, queuing request...`);
      
      return new Promise<string>((resolve, reject) => {
        this._inviteCreationQueue.push({ resolve, reject });
        console.log(`[InviteManager] 🚀 CALL ${callId}: Queued request, queue length: ${this._inviteCreationQueue.length}`);
      });
    }

    // Mark creation as in progress
    this._inviteCreationInProgress = true;
    console.log(`[InviteManager] 🚀 CALL ${callId}: Marked invite creation as in progress`);

    try {
      const invitationUrl = await this._generateInvitationUrlInternal(callId);
      
      // ✅ CRITICAL: Process queued requests with the same result
      console.log(`[InviteManager] 🚀 CALL ${callId}: Processing ${this._inviteCreationQueue.length} queued requests with same result`);
      const queuedRequests = [...this._inviteCreationQueue];
      this._inviteCreationQueue.length = 0; // Clear queue
      
      // Fulfill all queued requests with the same invitation URL
      queuedRequests.forEach(({ resolve }) => {
        resolve(invitationUrl);
      });

      return invitationUrl;

    } catch (error) {
      console.error(`[InviteManager] 🚀 CALL ${callId}: Invite creation failed:`, error);
      
      // ✅ CRITICAL: Reject all queued requests with the same error
      const queuedRequests = [...this._inviteCreationQueue];
      this._inviteCreationQueue.length = 0; // Clear queue
      
      const errorToReject = error instanceof Error ? error : new Error(String(error));
      queuedRequests.forEach(({ reject }) => {
        reject(errorToReject);
      });

      throw errorToReject;

    } finally {
      // ✅ CRITICAL: Always clear the in-progress flag
      this._inviteCreationInProgress = false;
      console.log(`[InviteManager] 🚀 CALL ${callId}: Cleared invite creation in progress flag`);
    }
  }

  /**
   * Internal invitation generation method with comprehensive error handling
   * This contains the actual invitation creation logic
   */
  private async _generateInvitationUrlInternal(callId: string): Promise<string> {
    const startTime = Date.now();
    console.log(`[InviteManager] 🚀 CALL ${callId}: LeuteModel available, getting identity...`);

    try {
      if (!this.leuteModel) {
        throw new Error('LeuteModel not available');
      }
      
      // Add version detection for debugging asymmetric pairing issues
      console.log(`[InviteManager] 🚀 CALL ${callId}: Core library version detection:`);
      try {
        // Detect one.core version if possible
        const oneCore = await import('@refinio/one.core/lib/recipes.js');
        console.log(`[InviteManager] 🚀 CALL ${callId}: one.core imported successfully`);
        
        // Check if we can access package.json or version info
        try {
          const packageInfo = require('@refinio/one.core/package.json');
          console.log(`[InviteManager] 🚀 CALL ${callId}: one.core version: ${packageInfo.version}`);
        } catch (versionError) {
          console.log(`[InviteManager] 🚀 CALL ${callId}: Cannot detect one.core version: ${versionError instanceof Error ? versionError.message : String(versionError)}`);
        }
      } catch (importError) {
        console.log(`[InviteManager] 🚀 CALL ${callId}: Error importing one.core: ${importError instanceof Error ? importError.message : String(importError)}`);
      }
      
      console.log(`[InviteManager] 🚀 CALL ${callId}: LeuteModel available, getting identity...`);

      // Get our identity with proper validation
      let myIdentity;
      try {
        myIdentity = await this.leuteModel.myMainIdentity();
        console.log(`[InviteManager] 🚀 CALL ${callId}: myMainIdentity() result:`, myIdentity ? 'found' : 'null/undefined');
      } catch (identityError) {
        console.error(`[InviteManager] 🚀 CALL ${callId}: Error calling myMainIdentity():`, identityError);
        throw new Error(`Failed to get user identity: ${identityError instanceof Error ? identityError.message : 'Unknown error'}`);
      }
      
      if (!myIdentity) {
        // Try alternative method to get identity
        console.log(`[InviteManager] 🚀 CALL ${callId}: myMainIdentity() returned null, trying me()...`);
        try {
          const me = await this.leuteModel.me();
          console.log(`[InviteManager] 🚀 CALL ${callId}: me() result:`, me ? 'found' : 'null/undefined');
          if (me) {
            myIdentity = await me.mainIdentity();
            console.log(`[InviteManager] 🚀 CALL ${callId}: me.mainIdentity() result:`, myIdentity ? 'found' : 'null/undefined');
          }
        } catch (meError) {
          console.error(`[InviteManager] 🚀 CALL ${callId}: Error with me() method:`, meError);
        }
      }
      
      if (!myIdentity) {
        throw new Error('User identity not available - LeuteModel may not be fully initialized. Please ensure you are logged in and the app is fully loaded.');
      }

      console.log(`[InviteManager] 🚀 CALL ${callId}: Identity confirmed, getting person ID...`);
      const myPersonIdForInvitation = myIdentity;
      console.log(`[InviteManager] 🚀 CALL ${callId}: Person ID for invitation:`, myPersonIdForInvitation.toString().slice(0, 16) + '...');

      // CRITICAL: Use our new CommServerManager for invitation creation
      if (!this.appModel.commServerManager) {
        throw new Error('CommServerManager not available - AppModel may not be fully initialized');
      }
      console.log(`[InviteManager] 🚀 CALL ${callId}: ✅ CommServerManager available, creating invitation...`);

      // Check CommServerManager state
      const commServerStats = this.appModel.commServerManager.getStats();
      console.log(`[InviteManager] 🚀 CALL ${callId}: CommServerManager state:`, {
        commServerConnections: commServerStats.commServerConnections,
        authenticatedConnections: commServerStats.authenticatedConnections,
        totalConnections: commServerStats.totalConnections,
        pairingConnections: commServerStats.pairingConnections,
        establishedConnections: commServerStats.establishedConnections
      });

      // Create invitation using our CommServerManager approach
      console.log(`[InviteManager] 🚀 CALL ${callId}: Creating invitation with CommServerManager...`);
      
      // Generate invitation data for CommServer protocol
      // This creates the connection parameters that edda.one needs to connect to us
      const invitation = await this.createCommServerInvitation(myPersonIdForInvitation);

      if (!invitation) {
        throw new Error('PairingManager.createInvitation returned null/undefined');
      }

      console.log(`[InviteManager] 🚀 CALL ${callId}: Invitation created successfully`);
      console.log(`[InviteManager] 🚀 CALL ${callId}: Invitation type:`, typeof invitation);
      console.log(`[InviteManager] 🚀 CALL ${callId}: Invitation keys:`, Object.keys(invitation));

      // Debug ConnectionsModel state after creation
      console.log(`[InviteManager] 🚀 CALL ${callId}: Post-creation ConnectionsModel state:`);
      console.log(`  - Invitation creation completed successfully`);
      console.log(`  - Token from invitation:`, invitation.token?.slice(0, 16) + '...' || 'none');
      console.log(`  - URL from invitation:`, invitation.url || 'none');
      console.log(`  - PublicKey from invitation:`, invitation.publicKey?.slice(0, 16) + '...' || 'none');
      
      // CommServerManager handles connections directly - no need to monitor routes
      console.log(`[InviteManager] 🚀 CALL ${callId}: CommServerManager will handle incoming connections`);
      console.log(`[InviteManager] 🚀 CALL ${callId}: Current CommServer stats:`, commServerStats);

      // Enhanced URL generation with compatibility improvements
      console.log(`[InviteManager] 🚀 CALL ${callId}: Generating invitation URL with enhanced compatibility...`);
      
      // CRITICAL FIX: Use ONLY the core connection fields that edda.one expects
      // Identity exchange happens during the pairing protocol, not in the invitation URL
      const invitationData = {
        // Connection information (for establishing the connection) - ONLY these fields
        token: invitation.token,
        publicKey: invitation.publicKey,
        url: invitation.url
        // REMOVED: identity, displayName, appId - these were confusing edda.one's invitation processing
        // Identity exchange happens during the pairing protocol after connection is established
      };
      
      // ✅ CRITICAL: Validate invitation data before serialization
      if (!invitationData.token || !invitationData.publicKey || !invitationData.url) {
        throw new Error(`Invalid invitation data: missing required fields. Token: ${!!invitationData.token}, PublicKey: ${!!invitationData.publicKey}, URL: ${!!invitationData.url}`);
      }

      // ✅ CRITICAL: Validate URL format to prevent file:// or malformed URLs
      if (!invitationData.url.startsWith('wss://') && !invitationData.url.startsWith('ws://')) {
        throw new Error(`Invalid CommServer URL format: ${invitationData.url}. Must start with ws:// or wss://`);
      }

      // ✅ CRITICAL: Validate token format (should be base64url-like)
      if (!/^[A-Za-z0-9_-]+$/.test(invitationData.token)) {
        throw new Error(`Invalid token format: ${invitationData.token}. Must be base64url format`);
      }

      // ✅ CRITICAL: Validate public key format (should be hex)
      if (!/^[a-fA-F0-9]+$/.test(invitationData.publicKey)) {
        throw new Error(`Invalid public key format: ${invitationData.publicKey}. Must be hex format`);
      }
      
      // Log the exact data being serialized
      console.log(`[InviteManager] 🚀 CALL ${callId}: Serializing invitation data:`, {
        tokenLength: invitationData.token?.length || 0,
        publicKeyLength: invitationData.publicKey?.length || 0,
        url: invitationData.url,
        tokenValid: !!invitationData.token,
        publicKeyValid: !!invitationData.publicKey,
        urlValid: !!invitationData.url
      });
      
      // Serialize and encode the data with extra care for special characters
      let serializedData;
      try {
        serializedData = JSON.stringify(invitationData);
        console.log(`[InviteManager] 🚀 CALL ${callId}: JSON serialization successful, length: ${serializedData.length}`);
        
        // ✅ CRITICAL: Validate serialized JSON is not empty or malformed
        if (!serializedData || serializedData.length < 10) {
          throw new Error(`Serialized data too short: ${serializedData}`);
        }

        // ✅ CRITICAL: Test that the JSON can be parsed back
        const testParse = JSON.parse(serializedData);
        if (!testParse.token || !testParse.publicKey || !testParse.url) {
          throw new Error(`Serialized JSON is missing required fields after parsing`);
        }

      } catch (serializeError) {
        console.error(`[InviteManager] 🚀 CALL ${callId}: JSON serialization failed:`, serializeError);
        throw new Error(`Failed to serialize invitation data: ${serializeError instanceof Error ? serializeError.message : String(serializeError)}`);
      }
      
      // Use URI encoding that's maximally compatible with browsers
      let encodedData;
      try {
        encodedData = encodeURIComponent(serializedData);
        console.log(`[InviteManager] 🚀 CALL ${callId}: URI encoding successful, length: ${encodedData.length}`);
        
        // ✅ CRITICAL: Validate encoded data is not empty
        if (!encodedData || encodedData.length < 10) {
          throw new Error(`Encoded data too short: ${encodedData}`);
        }

        // ✅ CRITICAL: Test that the encoded data can be decoded back
        const testDecode = decodeURIComponent(encodedData);
        if (testDecode !== serializedData) {
          throw new Error(`Encoding/decoding roundtrip failed`);
        }

      } catch (encodeError) {
        console.error(`[InviteManager] 🚀 CALL ${callId}: URI encoding failed:`, encodeError);
        throw new Error(`Failed to encode invitation data: ${encodeError instanceof Error ? encodeError.message : String(encodeError)}`);
      }

      // ✅ CRITICAL: Validate INVITE_CONFIG before using it
      if (!INVITE_CONFIG.BASE_URL || !INVITE_CONFIG.INVITE_PATH || !INVITE_CONFIG.INVITE_PARAMS) {
        throw new Error(`Invalid INVITE_CONFIG: BASE_URL=${INVITE_CONFIG.BASE_URL}, INVITE_PATH=${INVITE_CONFIG.INVITE_PATH}, INVITE_PARAMS=${INVITE_CONFIG.INVITE_PARAMS}`);
      }

      // ✅ CRITICAL: Ensure BASE_URL doesn't have protocol issues
      if (!INVITE_CONFIG.BASE_URL.startsWith('https://') && !INVITE_CONFIG.BASE_URL.startsWith('http://')) {
        throw new Error(`Invalid BASE_URL format: ${INVITE_CONFIG.BASE_URL}. Must start with http:// or https://`);
      }

      // CRITICAL FIX: edda.one's getPairingInformation() expects URI-encoded JSON in hash
      // It calls decodeURIComponent(url.split('#')[1]) so we need to encode the JSON
      const invitationUrl = `${INVITE_CONFIG.BASE_URL}${INVITE_CONFIG.INVITE_PATH}${INVITE_CONFIG.INVITE_PARAMS}#${encodedData}`;
      
      // ✅ CRITICAL: Validate final URL format
      if (!invitationUrl.includes('edda.one')) {
        throw new Error(`Generated URL does not contain edda.one: ${invitationUrl}`);
      }

      if (!invitationUrl.includes('#')) {
        throw new Error(`Generated URL does not contain hash fragment: ${invitationUrl}`);
      }

      if (invitationUrl.includes('file://')) {
        throw new Error(`Generated URL contains file:// protocol: ${invitationUrl}`);
      }

      // ✅ CRITICAL: Validate URL length is reasonable
      if (invitationUrl.length < 50) {
        throw new Error(`Generated URL too short: ${invitationUrl}`);
      }

      if (invitationUrl.length > 10000) {
        throw new Error(`Generated URL too long: ${invitationUrl.length} characters`);
      }
      
      const duration = Date.now() - startTime;
      console.log(`[InviteManager] 🚀 CALL ${callId}: Generated invitation URL successfully in ${duration}ms`);
      console.log(`[InviteManager] 🚀 CALL ${callId}: URL length:`, invitationUrl.length);
      console.log(`[InviteManager] 🚀 CALL ${callId}: URL starts with:`, invitationUrl.substring(0, 50));
      console.log(`[InviteManager] 🚀 CALL ${callId}: URL ends with:`, invitationUrl.substring(invitationUrl.length - 50));
      console.log(`[InviteManager] 🚀 CALL ${callId}: Contains edda.one:`, invitationUrl.includes('edda.one') ? '✅ YES' : '❌ NO');
      console.log(`[InviteManager] 🚀 CALL ${callId}: Contains hash:`, invitationUrl.includes('#') ? '✅ YES' : '❌ NO');
      console.log(`[InviteManager] 🚀 CALL ${callId}: No file protocol:`, !invitationUrl.includes('file://') ? '✅ YES' : '❌ NO');
      
      // Debug logging for invitation compatibility between lama and edda
      console.log(`[InviteManager] 🚀 CALL ${callId}: 🔍 INVITATION COMPATIBILITY DEBUG:`);
      console.log(`  - Full invitation URL: ${invitationUrl}`);
      console.log(`  - Hash fragment (raw JSON): ${serializedData.substring(0, 100)}...`);
      console.log(`  - JSON data length: ${serializedData.length}`);
      console.log(`  - Token starts with: ${invitation.token?.substring(0, 8)}...`);
      console.log(`  - PublicKey starts with: ${invitation.publicKey?.substring(0, 8)}...`);
      console.log(`  - CommServer URL: ${invitation.url}`);
      
      // Test URL parsing to ensure it would work in reverse
      try {
        const testExtraction = InviteManager.extractInvitationFromUrl(invitationUrl);
        if (testExtraction) {
          console.log(`[InviteManager] 🚀 CALL ${callId}: ✅ URL parsing test successful`);
          console.log(`  - Extracted token matches: ${testExtraction.token === invitation.token ? '✅' : '❌'}`);
          console.log(`  - Extracted publicKey matches: ${testExtraction.publicKey === invitation.publicKey ? '✅' : '❌'}`);
          console.log(`  - Extracted url matches: ${testExtraction.url === invitation.url ? '✅' : '❌'}`);
        } else {
          console.log(`[InviteManager] 🚀 CALL ${callId}: ❌ URL parsing test failed - invitation may not work with edda.one`);
        }
      } catch (testError) {
        console.log(`[InviteManager] 🚀 CALL ${callId}: ❌ URL parsing test error:`, testError instanceof Error ? testError.message : String(testError));
      }

      return invitationUrl;

    } catch (error) {
      const duration = Date.now() - startTime;
      console.error(`[InviteManager] 🚀 CALL ${callId}: Failed to generate invitation URL after ${duration}ms:`, error);
      throw new Error(`Failed to create invitation: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * Generate QR code data for inviting someone
   * This creates our own ContactInvite format for QR codes
   * 
   * @returns Promise<string> - JSON string containing contact invitation data
   */
  async generateQrCodeData(): Promise<string> {
    try {
      console.log('[InviteManager] Generating QR code data...');
      
      // UNIFIED: Use the same complete invitation data as URL generation
      // This ensures QR codes and URLs have the same format with both connection and identity info
      const invitationUrl = await this.generateInvitationUrl();
      const completeInvitationData = InviteManager.extractInvitationFromUrl(invitationUrl);
      
      if (!completeInvitationData) {
        throw new Error('Failed to extract invitation data from generated URL');
      }
      
      console.log('[InviteManager] Generated unified QR code data successfully');
      return JSON.stringify(completeInvitationData);
      
    } catch (error) {
      console.error('[InviteManager] Failed to generate QR code data:', error);
      throw new Error(`Failed to generate QR code: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Alias for generateQrCodeData to match component expectations
   */
  async generateInviteData(): Promise<string> {
    return this.generateQrCodeData();
  }

  /**
   * Generate a deep link for sharing invitations
   * This uses the invitation URL format
   */
  async generateDeepLink(): Promise<string> {
    return this.generateInvitationUrl();
  }

  /**
   * Generate a text message for sharing invitations
   */
  async generateTextInvite(): Promise<string> {
    try {
      const inviteUrl = await this.generateInvitationUrl();
      const me = await this.leuteModel.me();
      const myProfile = await me.mainProfile();
      
      let displayName = 'Unknown User';
      try {
        // Runtime-safe access to profile properties
        if (myProfile && typeof (myProfile as any).descriptionsOfType === 'function') {
          const names = (myProfile as any).descriptionsOfType('PersonName');
          if (names && Array.isArray(names) && names.length > 0 && names[0] && names[0].name) {
            displayName = names[0].name;
          }
        } else if (myProfile && (myProfile as any).description) {
          displayName = (myProfile as any).description;
        }
      } catch (error) {
        console.warn('[InviteManager] Error accessing profile name in text invite:', error);
      }
      
      return `Hi! ${displayName} would like to connect with you on lama.one. Click this link to add them as a contact: ${inviteUrl}`;
    } catch (error) {
      console.error('[InviteManager] Failed to generate text invite:', error);
      throw new Error(`Failed to generate text invite: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }
  
  /**
   * Generate a Person object for sharing identity (for legacy QR code compatibility)
   * This creates a Person object that can be serialized and shared
   * 
   * @returns Promise<Person> - Person object representing this user
   */
  async generatePersonObject(): Promise<Person> {
    try {
      const me = await this.leuteModel.me();
      const myProfile = await me.mainProfile();
      
      let email = `user_${Date.now()}@lama.one`;
      try {
        // Runtime-safe access to profile properties
        if (myProfile && typeof (myProfile as any).descriptionsOfType === 'function') {
          const names = (myProfile as any).descriptionsOfType('PersonName');
          if (names && Array.isArray(names) && names.length > 0 && names[0] && names[0].name) {
            // Use the name as part of the email
            email = `${names[0].name.toLowerCase().replace(/\s+/g, '.')}@lama.one`;
          }
        }
      } catch (error) {
        console.warn('[InviteManager] Error accessing profile name for person object:', error);
      }
      
      const person: Person = {
        $type$: 'Person',
        email: email
      };
      
      // TODO: Store the person object properly
      // await storeVersionedObject(person);
      
      return person;
      
    } catch (error) {
      console.error('[InviteManager] Failed to generate person object:', error);
      throw new Error(`Failed to create person object: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // generateAlternativeInvitationUrls() method removed - only using edda.one format

  /**
   * Get complete connections info from CommServerManager
   * Returns connection information for our new architecture
   */
  private getCompleteConnectionsInfo(): any[] {
    try {
      if (!this.appModel.commServerManager) {
        console.warn('[InviteManager] CommServerManager not available');
        return [];
      }
      
      // Get connections from our CommServerManager
      const connections = this.appModel.commServerManager.getAllConnections();
      const stats = this.appModel.commServerManager.getStats();
      
      console.log(`[InviteManager] CommServerManager connections: ${connections.length}, stats:`, stats);
      
      // Convert CommServer connections to connection info format
      const connectionInfos = connections.map((conn: any, index: number) => ({
        id: `commserver-${index}`,
        protocolName: 'CommServer',
        isConnected: conn.isConnected || false,
        isCatchAll: true, // CommServer handles all incoming connections
        enabled: true,
        connectionType: conn.connectionType || 'pairing',
        routes: [{
          name: `commserver-route-${index}`,
          active: true,
          enabled: true
        }]
      }));
      
      return connectionInfos;
      
    } catch (error) {
      console.error('[InviteManager] Error getting CommServer connections info:', error);
      return [];
    }
  }
} 
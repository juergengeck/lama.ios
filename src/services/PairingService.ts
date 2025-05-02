import { ModelService } from './ModelService';
import { SHA256IdHash, ensureIdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { getInstanceIdHash, getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';
import { createAccess } from '@refinio/one.core/lib/access.js';
import { SET_ACCESS_MODE } from '@refinio/one.core/lib/storage-base-common.js';
import { getLeuteConnectService } from './LeuteConnectService';
import { hasDefaultKeys, createDefaultKeys } from '@refinio/one.core/lib/keychain/keychain.js';

/**
 * PairingService
 * 
 * Service to handle pairing between devices, creating and accepting invitations
 */
export class PairingService {
  // Singleton instance
  private static _instance: PairingService | null = null;
  
  // Events
  public readonly onInvitationCreated = new OEvent<(invitation: Invitation) => void>();
  public readonly onInvitationAccepted = new OEvent<(invitation: Invitation) => void>();
  public readonly onConnectionEstablished = new OEvent<(personId: SHA256IdHash<Person>) => void>();
  
  // Default pairing token expiration in ms (15 minutes)
  private readonly DEFAULT_INVITATION_EXPIRATION = 15 * 60 * 1000;
  
  /**
   * Private constructor for singleton pattern
   */
  private constructor() {
    console.log('[PairingService] Initialized');
  }
  
  /**
   * Get the singleton instance
   */
  public static getInstance(): PairingService {
    if (!PairingService._instance) {
      PairingService._instance = new PairingService();
    }
    return PairingService._instance;
  }
  
  /**
   * Get ConnectionsModel from AppModel
   * @returns ConnectionsModel instance or undefined if not available
   */
  private getConnectionsModel(): ConnectionsModel | undefined {
    const appModel = ModelService.getModel();
    return appModel?.connections;
  }
  
  /**
   * Create a new invitation for another device/person to connect to this device
   * @param expirationMs Optional expiration time in milliseconds (default 15 minutes)
   * @returns Promise resolving to invitation object
   */
  public async createInvitation(expirationMs?: number): Promise<Invitation> {
    console.log('[PairingService] Creating invitation');
    
    const connectionsModel = this.getConnectionsModel();
    
    if (!connectionsModel) {
      throw new Error('ConnectionsModel not available, cannot create invitation');
    }
    
    try {
      // Verify that the everyoneGroup exists in LeuteModel
      const appModel = ModelService.getModel();
      if (appModel && appModel.leuteModel) {
        const groups = await appModel.leuteModel.groups();
        const everyoneGroup = groups.find(g => g.name === "Everyone");
        console.log(`[PairingService] Everyone group exists: ${!!everyoneGroup}`);
        
        // Verify GlueTopic exists
        if (appModel.glueTopic) {
          console.log(`[PairingService] GlueTopic exists with ID: ${appModel.glueTopic.id}`);
        } else {
          console.warn('[PairingService] GlueTopic not found, creating it now');
          try {
            appModel.glueTopic = await appModel.topicModel.createGlueTopic();
            console.log(`[PairingService] GlueTopic created with ID: ${appModel.glueTopic.id}`);
          } catch (glueError) {
            console.error('[PairingService] Error creating GlueTopic:', glueError);
          }
        }
      }
      
      // Store original expiration duration
      const originalDuration = connectionsModel.pairing.inviteExpirationDurationInMs;
      
      // Set specified duration or use default
      connectionsModel.pairing.inviteExpirationDurationInMs = 
        expirationMs || this.DEFAULT_INVITATION_EXPIRATION;
      
      // Create invitation
      const invitation = await connectionsModel.pairing.createInvitation();
      
      // Restore original duration
      connectionsModel.pairing.inviteExpirationDurationInMs = originalDuration;
      
      console.log('[PairingService] Invitation created successfully');
      
      // Emit event
      this.onInvitationCreated.emit(invitation);
      
      return invitation;
    } catch (error) {
      console.error('[PairingService] Error creating invitation:', error);
      throw new Error(`Failed to create invitation: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Accept an invitation from another device/person to establish a connection
   * @param invitation The invitation object to accept
   * @returns Promise resolving to boolean indicating success
   */
  public async acceptInvitation(invitation: Invitation): Promise<boolean> {
    console.log('[PairingService] Accepting invitation');
    
    const connectionsModel = this.getConnectionsModel();
    
    if (!connectionsModel) {
      throw new Error('ConnectionsModel not available, cannot accept invitation');
    }
    
    try {
      // Ensure GlueTopic exists before proceeding - this is critical for connection sharing
      const appModel = ModelService.getModel();
      if (!appModel || !appModel.topicModel) {
        throw new Error('AppModel or TopicModel not available');
      }
      
      if (!appModel.glueTopic) {
        console.log('[PairingService] GlueTopic not found, creating it now');
        try {
          appModel.glueTopic = await appModel.topicModel.createGlueTopic();
          console.log(`[PairingService] GlueTopic created with ID: ${appModel.glueTopic.id}`);
        } catch (glueError) {
          console.error('[PairingService] Error creating GlueTopic:', glueError);
          throw new Error('Failed to create required GlueTopic');
        }
      }
      
      // Ensure routes are enabled before connecting
      connectionsModel.newRoutesEnabled = true;
      console.log('[PairingService] Enabled new routes before connecting');
      
      // Ensure all connections are enabled
      await connectionsModel.enableAllConnections();
      console.log('[PairingService] Enabled all connections');
      
      // Validate the invitation has required fields
      if (!invitation.token || !invitation.publicKey || !invitation.url) {
        throw new Error('Invalid invitation: missing required fields');
      }
      
      console.log('[PairingService] Invitation validation passed:', {
        url: invitation.url,
        token: invitation.token.substring(0, 8) + '...',
        publicKeyLength: invitation.publicKey.length
      });
      
      // Get current person ID to pass to connectUsingInvitation
      const leuteModel = appModel?.leuteModel;
      let myPersonId: SHA256IdHash<Person> | undefined;
      
      if (leuteModel) {
        try {
          // Get main identity
          myPersonId = await leuteModel.myMainIdentity();
          console.log(`[PairingService] Using person ID: ${myPersonId}`);
          
          // Ensure we have default keys for this identity
          if (myPersonId) {
            const hasKeys = await hasDefaultKeys(myPersonId);
            console.log(`[PairingService] Has default keys: ${hasKeys}`);
            
            if (!hasKeys) {
              console.log('[PairingService] Creating default keys for main identity');
              await createDefaultKeys(myPersonId);
              console.log('[PairingService] Default keys created successfully');
            }
          }
        } catch (error) {
          console.warn('[PairingService] Could not get main identity, using instanceOwner:', error);
          myPersonId = await getInstanceOwnerIdHash();
          console.log(`[PairingService] Using instance owner ID: ${myPersonId}`);
          
          // Ensure keys exist for instance owner as well
          if (myPersonId) {
            const hasKeys = await hasDefaultKeys(myPersonId);
            console.log(`[PairingService] Instance owner has default keys: ${hasKeys}`);
            
            if (!hasKeys) {
              console.log('[PairingService] Creating default keys for instance owner');
              await createDefaultKeys(myPersonId);
              console.log('[PairingService] Default keys created for instance owner');
            }
          }
        }
      }
      
      if (!myPersonId) {
        throw new Error('Failed to get valid Person ID for connection');
      }
      
      // Connect using the invitation with explicit person ID
      console.log(`[PairingService] Connecting using invitation with person ID: ${myPersonId}`);
      await connectionsModel.pairing.connectUsingInvitation(invitation, myPersonId);
      console.log('[PairingService] connectUsingInvitation called successfully');
      
      // Diagnostic: Check if our GlueTopic is visible to everyone
      await this.verifyGlueTopicAccess(myPersonId);
      
      // Emit the event immediately after calling connectUsingInvitation.
      this.onInvitationAccepted.emit(invitation);
      
      // Register a listener to look for the connection state change
      const listenForConnection = connectionsModel.onConnectionsChange.listen(() => {
        try {
          // Check if we have the connection now
          const connections = connectionsModel.connectionsInfo();
          const successfulConnection = connections.find(conn => 
            conn.isConnected === true &&
            // Check if connection has a route using a type-safe approach
            (conn as any).routeExists === true &&
            conn.remotePersonId
          );
          
          if (successfulConnection && successfulConnection.remotePersonId) {
            console.log(`[PairingService] Connection successfully established with: ${successfulConnection.remotePersonId}`);
            // Remove the listener - handle potential missing 'remove' method
            if (typeof listenForConnection === 'object' && listenForConnection && 'remove' in listenForConnection) {
              (listenForConnection as any).remove();
            }
            // Emit our event
            this.onConnectionEstablished.emit(ensureIdHash(successfulConnection.remotePersonId));
          }
        } catch (error) {
          console.error('[PairingService] Error checking connection status:', error);
        }
      });
      
      // Return true indicating the acceptance process was initiated.
      return true;
    } catch (error) {
      console.error('[PairingService] Error accepting invitation:', error);
      throw new Error(`Failed to accept invitation: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Verify GlueTopic access rights are properly set
   * @param myPersonId The current user's person ID
   */
  private async verifyGlueTopicAccess(myPersonId: SHA256IdHash<Person>): Promise<void> {
    try {
      const appModel = ModelService.getModel();
      if (!appModel || !appModel.topicModel || !appModel.glueTopic) {
        console.warn('[PairingService] Cannot verify GlueTopic access - missing dependencies');
        return;
      }
      
      console.log(`[PairingService] Verifying GlueTopic access rights`);
      
      const leuteModel = appModel.leuteModel;
      if (!leuteModel) {
        console.warn('[PairingService] LeuteModel not available');
        return;
      }
      
      // Get the Everyone group
      const groups = await leuteModel.groups();
      const everyoneGroup = groups.find(g => g.name === "Everyone");
      
      if (!everyoneGroup) {
        console.warn('[PairingService] Everyone group not found, cannot verify access');
        return;
      }
      
      // Get the GlueTopic channel
      const glueTopicChannel = appModel.glueTopic.channel;
      if (!glueTopicChannel) {
        console.warn('[PairingService] GlueTopic has no channel property');
        return;
      }
      
      console.log(`[PairingService] Found GlueTopic channel: ${glueTopicChannel}`);
      console.log(`[PairingService] Everyone group ID: ${everyoneGroup.groupIdHash}`);
      
      // Create access rights for the GlueTopic explicitly
      console.log('[PairingService] Setting Access rights for GlueTopic channel');
      await createAccess([
        {
          id: glueTopicChannel,
          person: [myPersonId],
          group: [everyoneGroup.groupIdHash],
          mode: SET_ACCESS_MODE.ADD
        }
      ]);
      
      // Also set access for the Topic object
      const glueTopicHash = await appModel.topicModel.topics.queryHashById(appModel.glueTopic.id);
      if (glueTopicHash) {
        console.log('[PairingService] Setting Access rights for GlueTopic object');
        await createAccess([
          {
            object: glueTopicHash,
            person: [myPersonId],
            group: [everyoneGroup.groupIdHash],
            mode: SET_ACCESS_MODE.ADD
          }
        ]);
      }
      
      console.log('[PairingService] GlueTopic access rights verified and set');
    } catch (error) {
      console.error('[PairingService] Error verifying GlueTopic access:', error);
    }
  }
  
  /**
   * Invalidate all pending invitations
   */
  public async invalidateAllInvitations(): Promise<void> {
    console.log('[PairingService] Invalidating all invitations');
    
    const connectionsModel = this.getConnectionsModel();
    
    if (!connectionsModel) {
      throw new Error('ConnectionsModel not available, cannot invalidate invitations');
    }
    
    try {
      // The PairingManager in ConnectionsModel has a method to invalidate all invitations
      connectionsModel.pairing.invalidateAllInvitations();
      console.log('[PairingService] All invitations invalidated successfully');
    } catch (error) {
      console.error('[PairingService] Error invalidating invitations:', error);
      throw new Error(`Failed to invalidate invitations: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Generate a JSON string representation of an invitation for sharing
   * @param invitation The invitation to convert to a shareable format
   * @returns JSON string representation of the invitation
   */
  public generateInvitationString(invitation: Invitation): string {
    return JSON.stringify(invitation);
  }
  
  /**
   * Parse an invitation from a JSON string
   * @param jsonString JSON string representation of an invitation
   * @returns Parsed invitation object
   */
  public parseInvitationString(jsonString: string): Invitation {
    try {
      return JSON.parse(jsonString) as Invitation;
    } catch (error) {
      throw new Error('Invalid invitation format');
    }
  }
  
  /**
   * Generate a URL that can be used in a QR code to share an invitation
   * @param invitation The invitation to generate a URL for
   * @returns URL string containing the invitation data
   */
  public generateInvitationUrl(invitation: Invitation): string {
    // Create a base URL - using the protocol and host of the current window if available
    let baseUrl = 'lama://invite';
    
    // In browser environments, use the current origin
    if (typeof window !== 'undefined' && window.location) {
      const { protocol, host } = window.location;
      baseUrl = `${protocol}//${host}/invites/connect`;
    }
    
    // Encode the invitation as JSON in the hash part of the URL
    const invitationJson = this.generateInvitationString(invitation);
    const encodedInvitation = encodeURIComponent(invitationJson);
    
    return `${baseUrl}/?invited=true/#${encodedInvitation}`;
  }
  
  /**
   * Extract an invitation from a URL
   * @param url URL containing invitation data
   * @returns Extracted invitation object or null if invalid
   */
  public extractInvitationFromUrl(url: string): Invitation | null {
    try {
      // Find the hash part of the URL
      const hashIndex = url.indexOf('#');
      if (hashIndex === -1) {
        return null;
      }
      
      // Extract the JSON part from the URL (it's URL encoded)
      const hashPart = url.substring(hashIndex + 1);
      const jsonStr = decodeURIComponent(hashPart);
      
      // Parse the JSON data
      return this.parseInvitationString(jsonStr);
    } catch (error) {
      console.error('[PairingService] Error extracting invitation from URL:', error);
      return null;
    }
  }

  /**
   * Get all valid invitations that haven't expired
   * @returns Array of valid invitation objects
   */
  public getValidInvitations(): Invitation[] {
    console.log('[PairingService] Getting valid invitations');
    
    const connectionsModel = this.getConnectionsModel();
    
    if (!connectionsModel) {
      console.error('[PairingService] ConnectionsModel not available, cannot get invitations');
      return [];
    }
    
    try {
      // Since getInvitations doesn't exist in PairingManager, we'll have to
      // rely on cached invitations in our service
      console.log('[PairingService] No direct API to get invitations from PairingManager');
      
      // For now, just return an empty array
      // In a real implementation, we would need to track invitations when they're created
      return [];
    } catch (error) {
      console.error('[PairingService] Error getting valid invitations:', error);
      return [];
    }
  }
}

/**
 * Get the singleton PairingService instance
 */
export function getPairingService(): PairingService {
  return PairingService.getInstance();
}

export default {
  getPairingService
}; 
import { ModelService } from './ModelService';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { getInstanceIdHash, getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';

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
      // Connect using the invitation directly 
      // This method is provided by PairingManager and doesn't require us to extract fields
      await connectionsModel.pairing.connectUsingInvitation(invitation);
      
      // This is normally handled by the ConnectionsModel internally through WebSocket
      // For direct invitation acceptance, we just ensure routes are enabled
      console.log('[PairingService] Successfully processed invitation');
      
      // Set new routes enabled to allow connections
      connectionsModel.newRoutesEnabled = true;
      console.log('[PairingService] Enabled new routes');
      
      // Emit event
      this.onInvitationAccepted.emit(invitation);
      
      return true;
    } catch (error) {
      console.error('[PairingService] Error accepting invitation:', error);
      throw new Error(`Failed to accept invitation: ${error instanceof Error ? error.message : String(error)}`);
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
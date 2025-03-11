/**
 * Invite Utility Functions
 * 
 * This module provides utilities for creating and managing invites
 * based on the patterns used in one.leute.
 */

import { AppModel } from '@src/models/AppModel';
import type { InviteRequest } from '@refinio/one.models/lib/models/InviteManager';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person } from '@refinio/one.core/lib/recipes.js';
import { InviteManager } from '@src/models/contacts/InviteManager';

// Define a type for the invite manager from the service
type ServiceInviteManager = {
  sendInvite(options: {
    title: string;
    message: string;
    invitedPerson: string;
    type: string;
    expiresIn?: number;
    payload?: any;
  }): Promise<InviteRequest>;
  getInvites(): Promise<InviteRequest[]>;
  acceptInvite(id: string): Promise<boolean>;
  rejectInvite(id: string): Promise<boolean>;
  cancelInvite(id: string): Promise<boolean>;
};

/**
 * Creates and sends an invite to a person
 * 
 * @param personId The ID of the person to invite
 * @param message Optional message to include with the invite
 * @param title Optional title for the invite (defaults to "Contact Request")
 * @returns The created invite request
 */
export async function sendInviteToPerson(
  appModel: AppModel,
  personId: SHA256IdHash<Person>,
  message: string = "I'd like to connect with you",
  title: string = "Contact Request"
): Promise<InviteRequest> {
  // Get the InviteManager from the app model
  const inviteManager = appModel.getService<ServiceInviteManager>('inviteManager');
  
  if (!inviteManager) {
    throw new Error('Invite manager not available');
  }
  
  // Create the invite using the standard pattern from one.leute
  const invite = await inviteManager.sendInvite({
    title,
    message,
    invitedPerson: personId.toString(),
    type: 'contact-request',
    // Expires in 7 days (in milliseconds)
    expiresIn: 7 * 24 * 60 * 60 * 1000
  });
  
  return invite;
}

/**
 * Get all pending invites
 * 
 * @returns List of all pending invite requests
 */
export async function getPendingInvites(appModel: AppModel): Promise<InviteRequest[]> {
  const inviteManager = appModel.getService<ServiceInviteManager>('inviteManager');
  
  if (!inviteManager) {
    throw new Error('Invite manager not available');
  }
  
  // Get all invites
  const allInvites = await inviteManager.getInvites();
  
  // Filter to only show pending invites
  return allInvites.filter((invite: InviteRequest) => invite.status === 'pending');
}

/**
 * Accept an invite
 * 
 * @param inviteId The ID of the invite to accept
 * @returns True if successful, false otherwise
 */
export async function acceptInvite(appModel: AppModel, inviteId: string): Promise<boolean> {
  const inviteManager = appModel.getService<ServiceInviteManager>('inviteManager');
  
  if (!inviteManager) {
    throw new Error('Invite manager not available');
  }
  
  return inviteManager.acceptInvite(inviteId);
}

/**
 * Reject an invite
 * 
 * @param inviteId The ID of the invite to reject
 * @returns True if successful, false otherwise
 */
export async function rejectInvite(appModel: AppModel, inviteId: string): Promise<boolean> {
  const inviteManager = appModel.getService<ServiceInviteManager>('inviteManager');
  
  if (!inviteManager) {
    throw new Error('Invite manager not available');
  }
  
  return inviteManager.rejectInvite(inviteId);
}

/**
 * Generate a QR code invite
 * 
 * This creates an invite in QR code format, which can be scanned by another user
 * to add you as a contact.
 * 
 * @returns The data for generating a QR code
 */
export async function generateQRInvite(appModel: AppModel): Promise<string> {
  // Access the InviteManager from the app model's services
  const localInviteManager = appModel.getService<InviteManager>('localInviteManager');
  
  if (!localInviteManager) {
    throw new Error('Local invite manager not available');
  }
  
  // Generate the invite data suitable for QR code
  return localInviteManager.generateInviteData();
}

/**
 * Process a received invite from QR code or deep link
 * 
 * @param inviteData The raw invite data string
 * @returns True if the invite was processed successfully
 */
export async function processReceivedInvite(appModel: AppModel, inviteData: string): Promise<boolean> {
  // Access the InviteManager from the app model's services
  const localInviteManager = appModel.getService<InviteManager>('localInviteManager');
  
  if (!localInviteManager) {
    throw new Error('Local invite manager not available');
  }
  
  // Process the invite data
  return localInviteManager.processInvite(inviteData);
} 
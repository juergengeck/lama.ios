import { useState, useEffect, useCallback } from 'react';
import { getPairingService } from '../services/PairingService';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';

/**
 * Hook for pairing management
 * Provides access to pairing functionality like creating and accepting invitations
 */
export const usePairing = () => {
  const pairingService = getPairingService();
  
  // State
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [invitationUrl, setInvitationUrl] = useState<string | null>(null);
  const [isCreatingInvitation, setIsCreatingInvitation] = useState<boolean>(false);
  const [isAcceptingInvitation, setIsAcceptingInvitation] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  
  // Effect to clean up when component unmounts
  useEffect(() => {
    // Clean up invitation when unmounting
    return () => {
      if (invitation) {
        try {
          // No need to await this since we're cleaning up
          pairingService.invalidateAllInvitations();
        } catch (err) {
          console.error('Error invalidating invitations during cleanup:', err);
        }
      }
    };
  }, [invitation]);
  
  // Create an invitation
  const createInvitation = useCallback(async (expirationMs?: number) => {
    setIsCreatingInvitation(true);
    setError(null);
    
    try {
      // If we already have an invitation, invalidate it first
      if (invitation) {
        await pairingService.invalidateAllInvitations();
      }
      
      // Create a new invitation
      const newInvitation = await pairingService.createInvitation(expirationMs);
      setInvitation(newInvitation);
      
      // Generate URL for QR code
      const url = pairingService.generateInvitationUrl(newInvitation);
      setInvitationUrl(url);
      
      return newInvitation;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error creating invitation: ${errorMessage}`);
      return null;
    } finally {
      setIsCreatingInvitation(false);
    }
  }, [invitation, pairingService]);
  
  // Accept an invitation
  const acceptInvitation = useCallback(async (invitationToAccept: Invitation) => {
    setIsAcceptingInvitation(true);
    setError(null);
    
    try {
      const success = await pairingService.acceptInvitation(invitationToAccept);
      return success;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error accepting invitation: ${errorMessage}`);
      return false;
    } finally {
      setIsAcceptingInvitation(false);
    }
  }, [pairingService]);
  
  // Accept an invitation from a URL
  const acceptInvitationFromUrl = useCallback(async (url: string) => {
    setIsAcceptingInvitation(true);
    setError(null);
    
    try {
      const extractedInvitation = pairingService.extractInvitationFromUrl(url);
      
      if (!extractedInvitation) {
        throw new Error('Invalid invitation URL format');
      }
      
      const success = await pairingService.acceptInvitation(extractedInvitation);
      return success;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error accepting invitation from URL: ${errorMessage}`);
      return false;
    } finally {
      setIsAcceptingInvitation(false);
    }
  }, [pairingService]);
  
  // Invalidate the current invitation
  const invalidateInvitation = useCallback(async () => {
    if (!invitation) return;
    
    try {
      await pairingService.invalidateAllInvitations();
      setInvitation(null);
      setInvitationUrl(null);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      setError(`Error invalidating invitation: ${errorMessage}`);
    }
  }, [invitation, pairingService]);
  
  return {
    // State
    invitation,
    invitationUrl,
    isCreatingInvitation,
    isAcceptingInvitation,
    error,
    
    // Actions
    createInvitation,
    acceptInvitation,
    acceptInvitationFromUrl,
    invalidateInvitation
  };
};

export default usePairing; 
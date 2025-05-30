/**
 * Someone Management Service
 * 
 * Implements Someone-based contact management following flexibel.one/leute.one architecture:
 * - Someone objects are the display units for contacts
 * - Person IDs are technical content-addressed identifiers
 * - Uses ONE core object management to prevent duplicate Someone objects
 * - Follows content-addressed database principles for object relationships
 * 
 * CRITICAL: Uses getOnlyLatestReferencingObjsHashAndId() to find existing Someone objects
 * for Person IDs to prevent violations of content-addressed database principles.
 */

// Note: LeuteModel import path issues with TypeScript, using any type for now
// import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { Person } from '@refinio/one.core/lib/recipes.js';
import { getOnlyLatestReferencingObjsHashAndId } from '@refinio/one.core/lib/reverse-map-query.js';
import {
  SomeoneDisplayInfo,
  SomeoneConnectionSummary,
  ProfileTransferRequest,
  SomeoneMergeRequest,
  SomeoneSplitRequest,
  SomeoneEditingCapabilities,
  PrivacyContext
} from '../types/someone.js';

export class SomeoneManagementService {
  private leuteModel: any; // LeuteModel type issues, using any for now

  constructor(leuteModel: any) {
    this.leuteModel = leuteModel;
  }

  /**
   * Get all Someone objects for display in contacts/connections views
   * Uses proper ONE core APIs to prevent duplicate Someone object creation
   */
  async getAllSomeoneDisplayInfo(): Promise<SomeoneDisplayInfo[]> {
    console.log('[SomeoneService] Getting all Someone objects for display using ONE core APIs');
    
    try {
      // Get all Someone objects from LeuteModel using the correct API
      const someoneModels = await this.leuteModel.others();
      console.log(`[SomeoneService] Found ${someoneModels.length} Someone objects from others()`);
      
      // DEBUG: Enhanced duplicate detection using ONE core principles
      console.log('[SomeoneService] === CONTENT-ADDRESSED INTEGRITY CHECK START ===');
      const personIdMap = new Map<string, any[]>();
      
      for (let i = 0; i < someoneModels.length; i++) {
        const someone = someoneModels[i];
        const someoneId = (someone as any)?.idHash;
        console.log(`[SomeoneService] Someone ${i}: ${someoneId}`);
        
        try {
          if (typeof someone.mainIdentity === 'function') {
            const personId = await someone.mainIdentity();
            console.log(`[SomeoneService] Someone ${i} Person ID: ${personId}`);
            
            // Use ONE core to verify this relationship
            const referencingSomeones = await getOnlyLatestReferencingObjsHashAndId(personId, 'Someone');
            console.log(`[SomeoneService] ONE core reports ${referencingSomeones.length} Someone objects for Person ${personId.toString().substring(0, 16)}...`);
            
            const personIdStr = personId.toString();
            if (!personIdMap.has(personIdStr)) {
              personIdMap.set(personIdStr, []);
            }
            personIdMap.get(personIdStr)!.push({ 
              someoneId, 
              index: i, 
              oneCoreSomeoneCount: referencingSomeones.length,
              oneCoreReferences: referencingSomeones.map(ref => ref.idHash)
            });
          }
        } catch (error) {
          console.warn(`[SomeoneService] Failed to get Person ID for Someone ${i}:`, error);
        }
      }
      
      // Report content-addressed database violations
      for (const [personId, someones] of personIdMap) {
        if (someones.length > 1) {
          console.error(`[SomeoneService] 🚨 CONTENT-ADDRESSED DATABASE VIOLATION: Person ID ${personId.substring(0, 16)}... has ${someones.length} Someone objects:`);
          someones.forEach((s, idx) => {
            console.error(`[SomeoneService]   - Someone ${idx + 1}: ${s.someoneId} (index ${s.index})`);
            console.error(`[SomeoneService]     ONE core reports ${s.oneCoreSomeoneCount} Someone objects for this Person`);
            console.error(`[SomeoneService]     ONE core references: ${s.oneCoreReferences.join(', ')}`);
          });
          
          // This indicates either:
          // 1. Someone objects were created outside of LeuteModel.addProfileFromResult()
          // 2. The reverse map is corrupted
          // 3. There's a bug in our object creation logic
          console.error(`[SomeoneService] ⚠️ RECOMMENDED ACTION: Use LeuteModel.getSomeone(personId) to get the proper Someone object for Person ID ${personId.substring(0, 16)}...`);
        }
      }
      console.log('[SomeoneService] === CONTENT-ADDRESSED INTEGRITY CHECK END ===');
      
      const someoneList: SomeoneDisplayInfo[] = [];
      
      // Also include the current user
      try {
        const currentUserSomeone = await this.leuteModel.me();
        if (currentUserSomeone) {
          console.log('[SomeoneService] Including current user in Someone list');
          someoneModels.push(currentUserSomeone);
        }
      } catch (error) {
        console.warn('[SomeoneService] Could not get current user Someone:', error);
      }
      
      for (const someoneModel of someoneModels) {
        try {
          const someoneInfo = await this.buildSomeoneDisplayInfoFromModel(someoneModel);
          if (someoneInfo) {
            someoneList.push(someoneInfo);
          }
        } catch (error) {
          console.warn(`[SomeoneService] Failed to get info for Someone ${(someoneModel as any)?.idHash}:`, error);
        }
      }
      
      // Sort by display name for consistent ordering
      someoneList.sort((a, b) => a.displayName.localeCompare(b.displayName));
      
      console.log(`[SomeoneService] Returning ${someoneList.length} Someone display infos`);
      return someoneList;
      
    } catch (error) {
      console.error('[SomeoneService] Failed to get Someone display info:', error);
      return [];
    }
  }

  /**
   * Get Someone object for a Person ID using proper ONE core lookup
   * This is the correct way to find Someone objects and prevents duplicates
   */
  async getSomeoneForPersonId(personId: SHA256IdHash<Person>): Promise<any | null> {
    try {
      console.log(`[SomeoneService] Looking up Someone for Person ID: ${personId}`);
      
      // Use ONE core reverse map to find Someone objects that reference this Person ID
      const referencingSomeones = await getOnlyLatestReferencingObjsHashAndId(personId, 'Someone');
      console.log(`[SomeoneService] Found ${referencingSomeones.length} Someone objects referencing Person ${personId}`);
      
      if (referencingSomeones.length === 0) {
        console.log(`[SomeoneService] No Someone objects found for Person ${personId}`);
        return null;
      }
      
      if (referencingSomeones.length > 1) {
        console.warn(`[SomeoneService] Found ${referencingSomeones.length} Someone objects for Person ${personId} - this may indicate a data integrity issue`);
        referencingSomeones.forEach((ref, idx) => {
          console.warn(`[SomeoneService]   Someone ${idx + 1}: ${ref.idHash}`);
        });
      }
      
      // Use LeuteModel.getSomeone() which has the proper filtering logic
      return await this.leuteModel.getSomeone(personId);
      
    } catch (error) {
      console.error(`[SomeoneService] Failed to get Someone for Person ID ${personId}:`, error);
      return null;
    }
  }

  /**
   * Build display information from a SomeoneModel object
   * This works with the objects returned by leuteModel.others() and leuteModel.me()
   */
  async buildSomeoneDisplayInfoFromModel(someoneModel: any): Promise<SomeoneDisplayInfo | null> {
    try {
      console.log(`[SomeoneService] Building display info from SomeoneModel: ${(someoneModel as any)?.idHash}`);
      
      if (!someoneModel || !(someoneModel as any).idHash) {
        console.warn('[SomeoneService] Invalid SomeoneModel provided');
        return null;
      }

      const someoneId = (someoneModel as any).idHash;
      
      // Get main identity (Person ID)
      let personId: SHA256IdHash<Person>;
      try {
        if (typeof someoneModel.mainIdentity === 'function') {
          personId = await someoneModel.mainIdentity();
        } else {
          console.warn(`[SomeoneService] SomeoneModel ${someoneId} has no mainIdentity method`);
          return null;
        }
      } catch (error) {
        console.warn(`[SomeoneService] Failed to get mainIdentity for Someone ${someoneId}:`, error);
        return null;
      }

      console.log(`[SomeoneService] Someone ${someoneId} main identity Person ID: ${personId}`);
      
      // Get main profile
      let mainProfile: any;
      try {
        if (typeof someoneModel.mainProfile === 'function') {
          mainProfile = await someoneModel.mainProfile();
        } else {
          console.warn(`[SomeoneService] SomeoneModel ${someoneId} has no mainProfile method`);
          return null;
        }
      } catch (error) {
        console.warn(`[SomeoneService] Failed to get mainProfile for Someone ${someoneId}:`, error);
        return null;
      }

      // Extract display name from profile descriptions with improved fallback logic
      let displayName = 'Unknown Contact';
      let description = '';
      
      if (mainProfile && mainProfile.personDescriptions && mainProfile.personDescriptions.length > 0) {
        // Look for PersonName description first
        const personNameDesc = mainProfile.personDescriptions.find(
          (desc: any) => desc.$type$ === 'PersonName' && desc.name
        );
        
        if (personNameDesc) {
          displayName = personNameDesc.name;
        } else {
          // Fallback: check first description for any name field
          const firstDesc = mainProfile.personDescriptions[0];
          if (firstDesc && firstDesc.name) {
            displayName = firstDesc.name;
          }
        }
        
        // Look for description in any description object
        const descWithText = mainProfile.personDescriptions.find(
          (desc: any) => desc.description || desc.text
        );
        if (descWithText) {
          description = descWithText.description || descWithText.text;
        }
      }
      
      // Additional fallback for current user: try to get username from Person object or profile data
      if (displayName === 'Unknown Contact') {
        console.log(`[SomeoneService] No display name found in PersonDescriptions for ${someoneId}, trying additional sources`);
        
        // Try profile data if available
        if (mainProfile && mainProfile.data) {
          if (mainProfile.data.name) {
            displayName = mainProfile.data.name;
            console.log(`[SomeoneService] Found display name in profile data: ${displayName}`);
          } else if (mainProfile.data.username) {
            displayName = mainProfile.data.username;
            console.log(`[SomeoneService] Found username in profile data: ${displayName}`);
          }
        }
        
        // If still no name and this is the current user, try to get from Person object
        const currentUserPersonId = await this.getCurrentUserPersonId();
        if (personId.toString() === currentUserPersonId?.toString()) {
          try {
            // Try to get Person object to see if it has email or other identifying info  
            const { getObjectByIdHash } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
            const personResult = await getObjectByIdHash(personId);
            
            if (personResult && personResult.obj && personResult.obj.email) {
              // Use email prefix as display name for current user
              const emailPrefix = personResult.obj.email.split('@')[0];
              displayName = emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1);
              console.log(`[SomeoneService] Using email prefix as display name for current user: ${displayName}`);
            }
          } catch (error) {
            console.warn(`[SomeoneService] Could not retrieve Person object for current user: ${error}`);
          }
        }
      }
      
      // Get all profiles for this Someone
      const allProfiles: any[] = [];
      try {
        if (typeof someoneModel.profiles === 'function') {
          const profiles = await someoneModel.profiles();
          if (Array.isArray(profiles)) {
            for (const profile of profiles) {
              allProfiles.push({
                profileId: (profile as any)?.idHash || 'unknown',
                personId: personId, // Use the main identity for now
                displayName: profile?.personDescriptions?.[0]?.name,
                description: profile?.personDescriptions?.[0]?.description
              });
            }
          }
        }
      } catch (error) {
        console.warn(`[SomeoneService] Failed to get profiles for Someone ${someoneId}:`, error);
      }

      // If no profiles found, use main profile
      if (allProfiles.length === 0 && mainProfile) {
        allProfiles.push({
          profileId: (mainProfile as any)?.idHash || 'unknown',
          personId: personId,
          displayName: displayName,
          description: description
        });
      }
      
      // Check if this is an AI assistant
      const isAI = displayName.toLowerCase().includes('ai') || 
                   displayName.toLowerCase().includes('assistant') ||
                   description.toLowerCase().includes('artificial intelligence');
      
      // Check if this is the current user
      const currentUserPersonId = await this.getCurrentUserPersonId();
      const isCurrentUser = personId.toString() === currentUserPersonId?.toString();
      
      // Get connection information
      const connections = await this.getConnectionsForSomeone(someoneId, personId);
      
      const someoneDisplayInfo: SomeoneDisplayInfo = {
        someoneId,
        displayName,
        description: description || undefined,
        personId,
        mainProfile: {
          profileId: (mainProfile as any)?.idHash || 'unknown',
          personDescriptions: mainProfile?.personDescriptions || [],
          communicationEndpoints: mainProfile?.communicationEndpoints || []
        },
        allProfiles,
        connections,
        isAI,
        isCurrentUser
      };
      
      console.log(`[SomeoneService] Built display info for ${displayName} (${personId})`);
      return someoneDisplayInfo;
      
    } catch (error) {
      console.error(`[SomeoneService] Failed to build Someone display info from model:`, error);
      return null;
    }
  }

  /**
   * Get display information for a specific Someone object
   */
  async getSomeoneDisplayInfo(someoneId: SHA256IdHash<any>): Promise<SomeoneDisplayInfo | null> {
    try {
      console.log(`[SomeoneService] Getting display info for Someone: ${someoneId}`);
      
      // Get Someone object
      const someone = await this.leuteModel.someoneElse.getSomeone(someoneId);
      if (!someone) {
        console.log(`[SomeoneService] Someone not found: ${someoneId}`);
        return null;
      }
      
      // Get main profile
      const mainProfile = someone.mainProfile;
      if (!mainProfile || !mainProfile.identity) {
        console.warn(`[SomeoneService] Someone ${someoneId} has no main profile or identity`);
        return null;
      }
      
      const personId = mainProfile.identity as SHA256IdHash<Person>;
      console.log(`[SomeoneService] Someone ${someoneId} main profile Person ID: ${personId}`);
      
      // Extract display name from profile descriptions
      let displayName = 'Unknown';
      let description = '';
      
      if (mainProfile.personDescriptions && mainProfile.personDescriptions.length > 0) {
        const firstDesc = mainProfile.personDescriptions[0];
        if (firstDesc.name) {
          displayName = firstDesc.name;
        }
        if (firstDesc.description) {
          description = firstDesc.description;
        }
      }
      
      // Get all profiles for this Someone
      const allProfiles = someone.profiles ? someone.profiles.map(profile => ({
        profileId: profile.objectId || 'unknown',
        personId: profile.identity as SHA256IdHash<Person>,
        displayName: profile.personDescriptions?.[0]?.name,
        description: profile.personDescriptions?.[0]?.description
      })) : [];
      
      // Check if this is an AI assistant
      const isAI = displayName.toLowerCase().includes('ai') || 
                   displayName.toLowerCase().includes('assistant') ||
                   description.toLowerCase().includes('artificial intelligence');
      
      // Check if this is the current user
      const currentUserPersonId = await this.getCurrentUserPersonId();
      const isCurrentUser = personId === currentUserPersonId;
      
      // Get connection information
      const connections = await this.getConnectionsForSomeone(someoneId, personId);
      
      const someoneDisplayInfo: SomeoneDisplayInfo = {
        someoneId,
        displayName,
        description: description || undefined,
        personId,
        mainProfile: {
          profileId: mainProfile.objectId || 'unknown',
          personDescriptions: mainProfile.personDescriptions || [],
          communicationEndpoints: mainProfile.communicationEndpoints || []
        },
        allProfiles,
        connections,
        isAI,
        isCurrentUser
      };
      
      console.log(`[SomeoneService] Built display info for ${displayName} (${personId})`);
      return someoneDisplayInfo;
      
    } catch (error) {
      console.error(`[SomeoneService] Failed to get Someone display info for ${someoneId}:`, error);
      return null;
    }
  }

  /**
   * Get connection summaries grouped by Someone
   * This is what should be displayed in connection views instead of raw Person IDs
   */
  async getSomeoneConnectionSummaries(): Promise<SomeoneConnectionSummary[]> {
    console.log('[SomeoneService] Getting Someone connection summaries');
    
    try {
      const someoneDisplayInfos = await this.getAllSomeoneDisplayInfo();
      const summaries: SomeoneConnectionSummary[] = [];
      
      for (const someone of someoneDisplayInfos) {
        // Get all connections for all profiles of this Someone
        const allConnections: any[] = [];
        let totalActive = 0;
        let internetOfMeCount = 0;
        let internetOfPeopleCount = 0;
        let lastActivity: Date | undefined;
        
        // Process connections for main profile
        if (someone.connections) {
          for (const connDetail of someone.connections.connectionDetails) {
            const connection = {
              connectionId: `${someone.personId}-${connDetail.remoteInstanceId || 'unknown'}`,
              personId: someone.personId,
              remoteInstanceId: connDetail.remoteInstanceId || 'unknown',
              isConnected: connDetail.isConnected || false,
              isInternetOfMe: connDetail.isInternetOfMe || false,
              lastSeen: connDetail.lastSeen,
              bytesReceived: connDetail.bytesReceived,
              bytesSent: connDetail.bytesSent
            };
            
            allConnections.push(connection);
            
            if (connection.isConnected) totalActive++;
            if (connection.isInternetOfMe) {
              internetOfMeCount++;
            } else {
              internetOfPeopleCount++;
            }
            
            if (connection.lastSeen && (!lastActivity || connection.lastSeen > lastActivity)) {
              lastActivity = connection.lastSeen;
            }
          }
        }
        
        const summary: SomeoneConnectionSummary = {
          someone,
          connections: allConnections,
          summary: {
            totalConnections: allConnections.length,
            activeConnections: totalActive,
            internetOfMeConnections: internetOfMeCount,
            internetOfPeopleConnections: internetOfPeopleCount,
            lastActivity
          }
        };
        
        summaries.push(summary);
      }
      
      // Sort by activity (most recent first)
      summaries.sort((a, b) => {
        const aTime = a.summary.lastActivity?.getTime() || 0;
        const bTime = b.summary.lastActivity?.getTime() || 0;
        return bTime - aTime;
      });
      
      console.log(`[SomeoneService] Returning ${summaries.length} Someone connection summaries`);
      return summaries;
      
    } catch (error) {
      console.error('[SomeoneService] Failed to get Someone connection summaries:', error);
      return [];
    }
  }

  /**
   * Transfer a profile from one Someone to another
   * This enables privacy management by organizing profiles appropriately
   */
  async transferProfile(request: ProfileTransferRequest): Promise<{ success: boolean; error?: string }> {
    console.log(`[SomeoneService] Transferring profile ${request.profileId} from ${request.fromSomeoneId} to ${request.toSomeoneId}`);
    
    try {
      // This would need to be implemented using SomeoneModel methods
      // For now, return a placeholder implementation
      console.log('[SomeoneService] Profile transfer not yet implemented - needs SomeoneModel integration');
      
      return {
        success: false,
        error: 'Profile transfer not yet implemented'
      };
      
    } catch (error) {
      console.error('[SomeoneService] Profile transfer failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Merge multiple Someone objects representing the same real person
   */
  async mergeSomeone(request: SomeoneMergeRequest): Promise<{ success: boolean; error?: string }> {
    console.log(`[SomeoneService] Merging Someone objects into ${request.primarySomeoneId}`);
    
    try {
      // Implementation would merge profiles and update references
      console.log('[SomeoneService] Someone merge not yet implemented - needs SomeoneModel integration');
      
      return {
        success: false,
        error: 'Someone merge not yet implemented'
      };
      
    } catch (error) {
      console.error('[SomeoneService] Someone merge failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Split a Someone into multiple objects for privacy management
   */
  async splitSomeone(request: SomeoneSplitRequest): Promise<{ success: boolean; error?: string; newSomeoneIds?: SHA256IdHash<any>[] }> {
    console.log(`[SomeoneService] Splitting Someone ${request.sourceId} into ${request.profileGroups.length} new Someone objects`);
    
    try {
      // Implementation would create new Someone objects and move profiles
      console.log('[SomeoneService] Someone split not yet implemented - needs SomeoneModel integration');
      
      return {
        success: false,
        error: 'Someone split not yet implemented'
      };
      
    } catch (error) {
      console.error('[SomeoneService] Someone split failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get editing capabilities for Someone management
   */
  async getEditingCapabilities(someoneId: SHA256IdHash<any>): Promise<SomeoneEditingCapabilities> {
    console.log(`[SomeoneService] Getting editing capabilities for Someone: ${someoneId}`);
    
    // For now, return basic capabilities
    return {
      canEditBasicInfo: true,
      canTransferProfiles: true,
      canMergeSomeone: true,
      canSplitSomeone: true,
      canDeleteSomeone: false, // Requires checking for active connections
      canCreateSomeone: true,
      restrictions: [
        {
          operation: 'delete',
          reason: 'Someone has active connections',
          canOverride: false
        }
      ]
    };
  }

  /**
   * Get privacy context and suggestions for Someone management
   */
  async getPrivacyContext(someoneId: SHA256IdHash<any>): Promise<PrivacyContext> {
    console.log(`[SomeoneService] Getting privacy context for Someone: ${someoneId}`);
    
    // Placeholder implementation
    return {
      contexts: [],
      suggestions: []
    };
  }

  /**
   * Analyze and potentially fix duplicate Someone objects for a Person ID
   * This method follows the same logic as LeuteModel.addProfileFromResult() for deduplication
   */
  async analyzeAndFixDuplicateSomeone(personId: SHA256IdHash<Person>): Promise<{
    analysis: string;
    duplicatesFound: number;
    correctSomeoneId?: SHA256IdHash<any>;
    recommendedAction: string;
  }> {
    try {
      console.log(`[SomeoneService] Analyzing duplicate Someone objects for Person ID: ${personId}`);
      
      // Use ONE core to find all Someone objects that reference this Person ID
      const referencingSomeones = await getOnlyLatestReferencingObjsHashAndId(personId, 'Someone');
      console.log(`[SomeoneService] ONE core found ${referencingSomeones.length} Someone objects for Person ${personId}`);
      
      if (referencingSomeones.length <= 1) {
        return {
          analysis: `No duplicates found. Person ID ${personId.toString().substring(0, 16)}... has ${referencingSomeones.length} Someone object(s).`,
          duplicatesFound: 0,
          correctSomeoneId: referencingSomeones[0]?.idHash,
          recommendedAction: 'No action needed - proper content-addressed relationship maintained.'
        };
      }
      
      // Multiple Someone objects found - this violates content-addressed principles
      console.error(`[SomeoneService] Found ${referencingSomeones.length} Someone objects for Person ${personId} - analyzing...`);
      
      // Check which Someone objects are actually in the LeuteModel contacts
      const leute = (this.leuteModel as any).leute;
      if (!leute) {
        return {
          analysis: `Cannot analyze - LeuteModel not initialized`,
          duplicatesFound: referencingSomeones.length - 1,
          recommendedAction: 'Initialize LeuteModel first'
        };
      }
      
      // Find the "official" Someone object that's in the LeuteModel contacts
      const officialSomeone = referencingSomeones.find(ref => 
        leute.me === ref.idHash || leute.other.includes(ref.idHash)
      );
      
      if (!officialSomeone) {
        return {
          analysis: `Found ${referencingSomeones.length} Someone objects for Person ${personId.toString().substring(0, 16)}... but none are in LeuteModel contacts. This indicates orphaned Someone objects.`,
          duplicatesFound: referencingSomeones.length,
          recommendedAction: 'Use LeuteModel.addProfileFromResult() to properly associate profiles with Someone objects in contacts.'
        };
      }
      
      const orphanedSomeones = referencingSomeones.filter(ref => ref.idHash !== officialSomeone.idHash);
      
      return {
        analysis: `Found ${referencingSomeones.length} Someone objects for Person ${personId.toString().substring(0, 16)}...:
- Official Someone (in contacts): ${officialSomeone.idHash}
- Orphaned Someone objects: ${orphanedSomeones.length}
${orphanedSomeones.map(orphan => `  - ${orphan.idHash}`).join('\n')}

This violates content-addressed database principles where each Person ID should have exactly one Someone object in the contact list.`,
        duplicatesFound: orphanedSomeones.length,
        correctSomeoneId: officialSomeone.idHash,
        recommendedAction: `Use LeuteModel.getSomeone(personId) to get the correct Someone object. The orphaned Someone objects should be consolidated or removed through proper profile management.`
      };
      
    } catch (error) {
      console.error(`[SomeoneService] Failed to analyze duplicates for Person ID ${personId}:`, error);
      return {
        analysis: `Failed to analyze: ${error instanceof Error ? error.message : 'Unknown error'}`,
        duplicatesFound: -1,
        recommendedAction: 'Check logs for detailed error information'
      };
    }
  }

  /**
   * Get comprehensive duplicate analysis for all Person IDs
   * This helps identify the scope of content-addressed database violations
   */
  async getComprehensiveDuplicateAnalysis(): Promise<{
    totalPersonIds: number;
    duplicatePersonIds: number;
    violations: Array<{
      personId: string;
      duplicateCount: number;
      analysis: string;
      correctSomeoneId?: string;
    }>;
    summary: string;
  }> {
    try {
      console.log('[SomeoneService] Starting comprehensive duplicate analysis...');
      
      const someoneModels = await this.leuteModel.others();
      const currentUserSomeone = await this.leuteModel.me();
      if (currentUserSomeone) {
        someoneModels.push(currentUserSomeone);
      }
      
      const personIds = new Set<string>();
      const violations: Array<{
        personId: string;
        duplicateCount: number;
        analysis: string;
        correctSomeoneId?: string;
      }> = [];
      
      // Collect all Person IDs
      for (const someone of someoneModels) {
        try {
          if (typeof someone.mainIdentity === 'function') {
            const personId = await someone.mainIdentity();
            personIds.add(personId.toString());
          }
        } catch (error) {
          console.warn('[SomeoneService] Failed to get Person ID from Someone:', error);
        }
      }
      
      console.log(`[SomeoneService] Analyzing ${personIds.size} unique Person IDs for duplicates...`);
      
      // Analyze each Person ID
      for (const personIdStr of personIds) {
        const analysis = await this.analyzeAndFixDuplicateSomeone(personIdStr as SHA256IdHash<Person>);
        
        if (analysis.duplicatesFound > 0) {
          violations.push({
            personId: personIdStr.substring(0, 16) + '...',
            duplicateCount: analysis.duplicatesFound,
            analysis: analysis.analysis,
            correctSomeoneId: analysis.correctSomeoneId?.toString().substring(0, 16) + '...'
          });
        }
      }
      
      const summary = violations.length === 0 
        ? `✅ Content-addressed database integrity maintained: ${personIds.size} Person IDs have proper 1:1 relationships with Someone objects.`
        : `🚨 Content-addressed database violations detected: ${violations.length} of ${personIds.size} Person IDs have duplicate Someone objects. This violates the fundamental principle that each Person ID should have exactly one Someone object in the contact system.`;
      
      return {
        totalPersonIds: personIds.size,
        duplicatePersonIds: violations.length,
        violations,
        summary
      };
      
    } catch (error) {
      console.error('[SomeoneService] Failed to perform comprehensive duplicate analysis:', error);
      return {
        totalPersonIds: 0,
        duplicatePersonIds: -1,
        violations: [],
        summary: `Analysis failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      };
    }
  }

  // Private helper methods

  private async getCurrentUserPersonId(): Promise<SHA256IdHash<Person> | null> {
    try {
      const identity = await this.leuteModel.myMainIdentity();
      return identity?.objectId || null;
    } catch (error) {
      console.warn('[SomeoneService] Failed to get current user Person ID:', error);
      return null;
    }
  }

  private async getConnectionsForSomeone(someoneId: SHA256IdHash<any>, personId: SHA256IdHash<Person>) {
    try {
      // Get connections for this Person ID
      const connectionMap = await this.leuteModel.connections.getConnectionMap();
      const personConnections = connectionMap.get(personId) || [];
      
      if (personConnections.length === 0) {
        return undefined;
      }
      
      const connectionDetails = personConnections.map(conn => ({
        connectionId: `${personId}-${conn.remoteInstanceId || 'unknown'}`,
        remoteInstanceId: conn.remoteInstanceId || 'unknown',
        isConnected: conn.isConnected || false,
        isInternetOfMe: conn.isInternetOfMe || false,
        lastSeen: conn.lastSeen,
        bytesReceived: conn.bytesReceived,
        bytesSent: conn.bytesSent
      }));
      
      return {
        total: connectionDetails.length,
        active: connectionDetails.filter(c => c.isConnected).length,
        lastSeen: connectionDetails.reduce((latest, conn) => {
          if (!conn.lastSeen) return latest;
          if (!latest || conn.lastSeen > latest) return conn.lastSeen;
          return latest;
        }, undefined as Date | undefined),
        connectionDetails
      };
      
    } catch (error) {
      console.warn(`[SomeoneService] Failed to get connections for Someone ${someoneId}:`, error);
      return undefined;
    }
  }
} 
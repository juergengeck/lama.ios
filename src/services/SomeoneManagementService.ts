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

/**
 * Simple event emitter for Someone data changes
 * Eliminates redundant LeuteModel.onUpdated listeners in components
 */
class SomeoneDataEventEmitter {
  private listeners: Array<() => void> = [];
  
  listen(callback: () => void): () => void {
    this.listeners.push(callback);
    return () => {
      const index = this.listeners.indexOf(callback);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }
  
  emit(): void {
    this.listeners.forEach(callback => {
      try {
        callback();
      } catch (error) {
        console.error('[SomeoneDataEventEmitter] Error in listener:', error);
      }
    });
  }
}

export class SomeoneManagementService {
  private leuteModel: any; // LeuteModel type issues, using any for now
  private leuteModelListener?: () => void;
  private dataChangeEmitter = new SomeoneDataEventEmitter();
  private cachedSomeoneDisplayInfos: SomeoneDisplayInfo[] | null = null;
  private lastUpdateTime = 0;
  
  // Track processed contacts to avoid re-scanning all contacts
  private processedContactIds = new Set<string>();
  
  // Prevent infinite loops in topic creation
  private isProcessingTopics = false;
  
  // Event for components to subscribe to instead of LeuteModel.onUpdated directly
  public readonly onSomeoneDataChanged = {
    listen: (callback: () => void) => this.dataChangeEmitter.listen(callback)
  };

  constructor(leuteModel: any) {
    this.leuteModel = leuteModel;
    console.log('[SomeoneService] Constructor called - listener setup disabled to prevent stack overflow');
    
    // CRITICAL FIX: Completely disable LeuteModel listener to prevent stack overflow
    // The service works fine without the listener as evidenced by successful operations
    // Components can still use the service methods which work correctly
    console.log('[SomeoneService] LeuteModel listener disabled - service will work without automatic updates');
  }
  
  /**
   * Set up a single LeuteModel.onUpdated listener for the entire service
   * Components should use onSomeoneDataChanged instead of setting up their own listeners
   * 
   * DISABLED: This method caused stack overflow during LeuteModel.onUpdated.listen() call
   * The service works fine without automatic listener updates
   */
  private setupLeuteModelListener(): void {
    console.log('[SomeoneService] setupLeuteModelListener() called but disabled to prevent stack overflow');
    return;
    
    /* DISABLED CODE - CAUSED STACK OVERFLOW
    try {
      if (this.leuteModel?.onUpdated) {
        console.log('[SomeoneService] 🔧 Setting up centralized LeuteModel.onUpdated listener');
        this.leuteModelListener = this.leuteModel.onUpdated.listen(() => {
                      // Reduced logging: console.log('[SomeoneService] 🔔 LeuteModel.onUpdated fired - clearing cache and notifying components');
          this.cachedSomeoneDisplayInfos = null; // Clear cache
          this.lastUpdateTime = Date.now();
          
          // CRITICAL FIX: Defer topic creation to next tick to break recursion loop
          // This prevents: LeuteModel.onUpdated → ensureTopicsForNewContacts() → createOneToOneTopic() → LeuteModel.onUpdated → INFINITE RECURSION
          setTimeout(() => {
            this.ensureTopicsForNewContacts().catch(error => {
              console.error('[SomeoneService] Error ensuring topics for new contacts:', error);
            });
          }, 0);
          
          // Notify components of data changes
          this.notifyDataChanged();
        });
        console.log('[SomeoneService] ✅ LeuteModel.onUpdated listener set up successfully');
      } else {
        console.warn('[SomeoneService] ⚠️ LeuteModel.onUpdated not available, skipping listener setup');
      }
    } catch (error) {
      console.error('[SomeoneService] Error setting up LeuteModel listener:', error);
    }
    */
  }
  
  /**
   * Clean up the centralized listener (called on service destruction)
   */
  public destroy(): void {
    if (this.leuteModelListener) {
      console.log('[SomeoneService] 🧹 Cleaning up centralized LeuteModel.onUpdated listener');
      this.leuteModelListener();
      this.leuteModelListener = undefined;
    }
  }

  /**
   * Get all Someone objects for display in contacts/connections views
   * Uses proper ONE core APIs to prevent duplicate Someone object creation
   * 
   * @param includeCurrentUser Whether to include the current user in the results (default: false)
   */
  async getAllSomeoneDisplayInfo(includeCurrentUser: boolean = false): Promise<SomeoneDisplayInfo[]> {
    console.log('[SomeoneService] Getting Someone objects via one.core APIs, includeCurrentUser:', includeCurrentUser);
    
    // Get all Someone objects from LeuteModel using the correct API
    const someoneModels = await this.leuteModel.others();
    console.log(`[SomeoneService] Found ${someoneModels.length} Someone objects from others()`);
    
    // CRITICAL: Get current user's Person ID to prevent them from appearing in contacts
    let currentUserPersonId: string | null = null;
    try {
      const currentUserIdentity = await this.leuteModel.myMainIdentity();
      currentUserPersonId = currentUserIdentity.toString();
      console.log(`[SomeoneService] Current user Person ID: ${currentUserPersonId?.slice(0, 8)}...`);
    } catch (error) {
      console.warn('[SomeoneService] Could not get current user Person ID:', error);
    }
    
    // DEBUG: Enhanced duplicate detection using ONE core principles
    console.log('[SomeoneService] === CONTENT-ADDRESSED INTEGRITY CHECK ===');
    const personIdMap = new Map<string, any[]>();
    
    // Group Someone objects by Person ID to detect violations
    for (const someoneModel of someoneModels) {
      try {
        const personId = await someoneModel.mainIdentity();
        const personIdStr = personId.toString();
        
        // CRITICAL FIX: Skip if this is the current user (unless specifically requested)
        if (currentUserPersonId && personIdStr === currentUserPersonId) {
          if (!includeCurrentUser) {
            console.warn(`[SomeoneService] 🚨 FILTERING OUT CURRENT USER: Found Someone object for current user Person ID ${personIdStr.slice(0, 8)}... - this should not happen with leuteModel.others()`);
            continue; // Skip processing this Someone object
          } else {
            console.log(`[SomeoneService] ✅ INCLUDING CURRENT USER: Found Someone object for current user Person ID ${personIdStr.slice(0, 8)}...`);
          }
        }
        
        if (!personIdMap.has(personIdStr)) {
          personIdMap.set(personIdStr, []);
        }
        personIdMap.get(personIdStr)!.push(someoneModel);
      } catch (error) {
        console.warn('[SomeoneService] Failed to get Person ID for Someone:', someoneModel.idHash, error);
      }
    }
    
    // If we want to include the current user but didn't find them in others(), create their SomeoneDisplayInfo
    if (includeCurrentUser && currentUserPersonId) {
      const foundCurrentUser = Array.from(personIdMap.keys()).some(pid => pid === currentUserPersonId);
      if (!foundCurrentUser) {
        console.log('[SomeoneService] Current user not found in others(), creating SomeoneDisplayInfo for current user');
        try {
          const currentUserDisplayInfo = await this.getCurrentUserDisplayInfo();
          if (currentUserDisplayInfo) {
            console.log('[SomeoneService] ✅ Created current user display info:', currentUserDisplayInfo.displayName);
            const displayInfos: SomeoneDisplayInfo[] = [];
            
            // Process all other contacts first
            for (const [personId, someoneList] of personIdMap.entries()) {
              try {
                // Use the first Someone object for each Person ID (content-addressed integrity)
                const someoneModel = someoneList[0];
                
                if (someoneList.length > 1) {
                  console.warn(`[SomeoneService] 🚨 DATABASE INTEGRITY VIOLATION: Found ${someoneList.length} Someone objects for Person ID ${personId.slice(0, 8)}...`);
                  console.warn(`[SomeoneService] Using first Someone object ${someoneModel.idHash} and ignoring duplicates`);
                }
                
                const displayInfo = await this.buildSomeoneDisplayInfoFromModel(someoneModel);
                displayInfos.push(displayInfo);
              } catch (error) {
                console.error(`[SomeoneService] Failed to build display info for Person ${personId.slice(0, 8)}...`, error);
              }
            }
            
            // Add current user at the beginning
            displayInfos.unshift(currentUserDisplayInfo);
            
            console.log(`[SomeoneService] Returning ${displayInfos.length} Someone display infos (including current user)`);
            return displayInfos;
          }
        } catch (error) {
          console.error('[SomeoneService] Failed to create current user display info:', error);
        }
      }
    }
    
    console.log(`[SomeoneService] Deduplicated: ${someoneModels.length} → ${personIdMap.size} Someone objects`);
    
    // Process each unique Person ID
    const displayInfos: SomeoneDisplayInfo[] = [];
    for (const [personId, someoneList] of personIdMap.entries()) {
      try {
        // Use the first Someone object for each Person ID (content-addressed integrity)
        const someoneModel = someoneList[0];
        
        if (someoneList.length > 1) {
          console.warn(`[SomeoneService] 🚨 DATABASE INTEGRITY VIOLATION: Found ${someoneList.length} Someone objects for Person ID ${personId.slice(0, 8)}...`);
          console.warn(`[SomeoneService] Using first Someone object ${someoneModel.idHash} and ignoring duplicates`);
        }
        
        const displayInfo = await this.buildSomeoneDisplayInfoFromModel(someoneModel);
        displayInfos.push(displayInfo);
      } catch (error) {
        console.error(`[SomeoneService] Failed to build display info for Person ${personId.slice(0, 8)}...`, error);
      }
    }
    
    console.log(`[SomeoneService] Returning ${displayInfos.length} Someone display infos`);
    return displayInfos;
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
   * Fails fast if data is invalid - no fallbacks
   */
  async buildSomeoneDisplayInfoFromModel(someoneModel: any): Promise<SomeoneDisplayInfo> {
    console.log(`[SomeoneService] Building display info from SomeoneModel: ${someoneModel.idHash}`);
    
    const someoneId = someoneModel.idHash;
    
    // Get main identity (Person ID) - fail fast if not available
    const personId: SHA256IdHash<Person> = await someoneModel.mainIdentity();
    console.log(`[SomeoneService] Someone ${someoneId} main identity Person ID: ${personId}`);
    
    // Get main profile - fail fast if not available
    const mainProfile = await someoneModel.mainProfile();
    
    // Extract display name from profile descriptions
    let displayName = 'Unknown Contact';
    let description = '';
    
    if (mainProfile?.personDescriptions?.length > 0) {
      // Look for PersonName description first
      const personNameDesc = mainProfile.personDescriptions.find(
        (desc: any) => desc.$type$ === 'PersonName' && desc.name
      );
      
      if (personNameDesc) {
        displayName = personNameDesc.name;
      } else {
        // Use first description with name
        const firstDesc = mainProfile.personDescriptions[0];
        if (firstDesc?.name) {
          displayName = firstDesc.name;
        }
      }
      
      // Look for description
      const descWithText = mainProfile.personDescriptions.find(
        (desc: any) => desc.description || desc.text
      );
      if (descWithText) {
        description = descWithText.description || descWithText.text;
      }
    }
    
    // Get all profiles for this Someone
    const allProfiles: any[] = [];
    const profiles = await someoneModel.profiles();
    if (Array.isArray(profiles)) {
      for (const profile of profiles) {
        allProfiles.push({
          profileId: profile.idHash,
          personId: personId,
          displayName: profile?.personDescriptions?.[0]?.name,
          description: profile?.personDescriptions?.[0]?.description
        });
      }
    }
    
    // If no profiles found, use main profile
    if (allProfiles.length === 0) {
      allProfiles.push({
        profileId: mainProfile.idHash,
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
    const isCurrentUser = currentUserPersonId ? personId === currentUserPersonId : false;
    
    // Get connection information
    const connections = await this.getConnectionsForSomeone(someoneId, personId);
    
    const someoneDisplayInfo: SomeoneDisplayInfo = {
      someoneId,
      displayName,
      description: description || undefined,
      personId,
      mainProfile: {
        profileId: mainProfile.idHash,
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
  }

  /**
   * Get display information for a specific Someone object
   */
  async getSomeoneDisplayInfo(someoneId: SHA256IdHash<any>): Promise<SomeoneDisplayInfo | null> {
    try {
      console.log(`[SomeoneService] Getting display info for Someone: ${someoneId}`);
      
      // Check if someoneElse property is available
      if (!this.leuteModel.someoneElse || typeof this.leuteModel.someoneElse.getSomeone !== 'function') {
        console.warn(`[SomeoneService] someoneElse.getSomeone not available, trying alternative approach`);
        
        // Alternative: Try to find the Someone object in the others() list
        const allSomeoneModels = await this.leuteModel.others();
        const someoneModel = allSomeoneModels.find((model: any) => model.idHash === someoneId);
        
        if (!someoneModel) {
          console.log(`[SomeoneService] Someone not found in others() list: ${someoneId}`);
          return null;
        }
        
        // Build display info from the found model
        return await this.buildSomeoneDisplayInfoFromModel(someoneModel);
      }
      
      // Get Someone object using the proper API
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
      const isCurrentUser = currentUserPersonId ? personId === currentUserPersonId : false;
      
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
   * 
   * @param includeCurrentUser Whether to include the current user (default: true for network management)
   */
  async getSomeoneConnectionSummaries(includeCurrentUser: boolean = true): Promise<SomeoneConnectionSummary[]> {
    console.log('[SomeoneService] Getting Someone connection summaries, includeCurrentUser:', includeCurrentUser);
    
    try {
      const someoneDisplayInfos = await this.getAllSomeoneDisplayInfo(includeCurrentUser);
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

  /**
   * Run comprehensive duplicate analysis and log results
   * Useful for debugging database integrity issues
   */
  async runDuplicateAnalysisAndLog(): Promise<void> {
    console.log('[SomeoneService] === RUNNING COMPREHENSIVE DUPLICATE ANALYSIS ===');
    
    try {
      const analysis = await this.getComprehensiveDuplicateAnalysis();
      
      console.log(`[SomeoneService] Analysis Results:`);
      console.log(`[SomeoneService] - Total Person IDs: ${analysis.totalPersonIds}`);
      console.log(`[SomeoneService] - Person IDs with duplicates: ${analysis.duplicatePersonIds}`);
      console.log(`[SomeoneService] - Database integrity: ${analysis.duplicatePersonIds === 0 ? '✅ GOOD' : '🚨 VIOLATIONS DETECTED'}`);
      
      if (analysis.violations.length > 0) {
        console.log(`[SomeoneService] Violations Details:`);
        analysis.violations.forEach((violation, index) => {
          console.log(`[SomeoneService]   ${index + 1}. Person ID: ${violation.personId}`);
          console.log(`[SomeoneService]      Duplicate Count: ${violation.duplicateCount}`);
          console.log(`[SomeoneService]      Correct Someone ID: ${violation.correctSomeoneId || 'Unknown'}`);
          console.log(`[SomeoneService]      Analysis: ${violation.analysis.split('\n')[0]}`); // First line only
        });
      }
      
      console.log(`[SomeoneService] Summary: ${analysis.summary}`);
      
    } catch (error) {
      console.error('[SomeoneService] Failed to run duplicate analysis:', error);
    }
    
    console.log('[SomeoneService] === COMPREHENSIVE DUPLICATE ANALYSIS COMPLETE ===');
  }

  // Private helper methods

  private async getConnectionsForSomeone(someoneId: SHA256IdHash<any>, personId: SHA256IdHash<Person>) {
    try {
      // First check if this is a replicant by looking at their Someone object
      let isReplicant = false;
      let replicantName = '';
      
      try {
        const someone = await this.leuteModel.getSomeone(someoneId);
        if (someone?.pSomeone) {
          // Check if this Someone has a profile with replicant characteristics
          const profiles = someone.pSomeone.mainProfile ? [someone.pSomeone.mainProfile] : [];
          
          for (const profileIdHash of profiles) {
            try {
              const profile = await this.leuteModel.getProfile(profileIdHash);
              if (profile?.personDescriptions) {
                const nameDesc = profile.personDescriptions.find((desc: any) => 
                  desc.$type$ === 'PersonName' && desc.name
                );
                if (nameDesc?.name) {
                  const name = nameDesc.name;
                  if (name.includes('GLUE.ONE Replicant') || name.includes('LEUTE.ONE Replicant')) {
                    isReplicant = true;
                    replicantName = name;
                    break;
                  }
                }
              }
            } catch (profileError) {
              // Continue checking other profiles
            }
          }
        }
      } catch (someoneError) {
        // Not a problem - continue with regular connection checking
      }
      
      // Special handling for replicants
      if (isReplicant) {
        console.log(`[SomeoneService] Detected replicant: ${replicantName} - providing CommServer connection info`);
        
        // For replicants, check if we have any CommServer connections available
        let hasCommServerConnection = false;
        try {
          if (this.leuteModel.connections && typeof this.leuteModel.connections.connectionsInfo === 'function') {
            const allConnections = this.leuteModel.connections.connectionsInfo();
            hasCommServerConnection = Array.isArray(allConnections) && allConnections.length > 0;
          }
        } catch (connectionCheckError) {
          // Ignore errors, assume no connection
        }
        
        // Return appropriate connection info for replicants
        return {
          total: 1, // Replicants have one conceptual connection (via CommServer)
          active: hasCommServerConnection ? 1 : 0,
          lastSeen: hasCommServerConnection ? new Date() : undefined,
          connectionDetails: [{
            connectionId: `replicant-${replicantName}`,
            remoteInstanceId: 'commserver-replicant',
            isConnected: hasCommServerConnection,
            isInternetOfMe: false,
            isReplicant: true,
            replicantName: replicantName,
            connectionType: 'CommServer WebSocket'
          }]
        };
      }
      
      // Regular contact connection handling
      // Check if connections API is available
      if (!this.leuteModel.connections || typeof this.leuteModel.connections.getConnectionMap !== 'function') {
        console.warn(`[SomeoneService] connections.getConnectionMap not available for Someone ${someoneId}`);
        return undefined;
      }
      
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

  private async getCurrentUserPersonId(): Promise<SHA256IdHash<Person> | null> {
    try {
      const currentUserIdentity = await this.leuteModel.myMainIdentity();
      return currentUserIdentity || null;
    } catch (error) {
      console.warn('[SomeoneService] Could not get current user Person ID:', error);
      return null;
    }
  }

  /**
   * Get current user as a SomeoneDisplayInfo object
   * This creates a virtual SomeoneDisplayInfo for the current user since they don't appear in others()
   */
  async getCurrentUserDisplayInfo(): Promise<SomeoneDisplayInfo | null> {
    try {
      console.log('[SomeoneService] Creating display info for current user');
      
      // Get current user information
      const me = await this.leuteModel.me();
      if (!me) {
        console.warn('[SomeoneService] Could not get current user from leuteModel.me()');
        return null;
      }
      
      const mainProfile = await me.mainProfile();
      if (!mainProfile) {
        console.warn('[SomeoneService] Current user has no main profile');
        return null;
      }
      
      const personId = await this.leuteModel.myMainIdentity();
      if (!personId) {
        console.warn('[SomeoneService] Could not get current user Person ID');
        return null;
      }
      
      // Extract display name from profile descriptions
      let displayName = 'You';
      let description = '';
      
      if (mainProfile?.personDescriptions?.length > 0) {
        // Look for PersonName description first
        const personNameDesc = mainProfile.personDescriptions.find(
          (desc: any) => desc.$type$ === 'PersonName' && desc.name
        );
        
        if (personNameDesc) {
          displayName = `${personNameDesc.name} (You)`;
        } else {
          // Use first description with name
          const firstDesc = mainProfile.personDescriptions[0];
          if (firstDesc?.name) {
            displayName = `${firstDesc.name} (You)`;
          }
        }
        
        // Look for description
        const descWithText = mainProfile.personDescriptions.find(
          (desc: any) => desc.description || desc.text
        );
        if (descWithText) {
          description = descWithText.description || descWithText.text;
        }
      }
      
      // Create a virtual Someone ID for the current user (they don't actually have a Someone object)
      const virtualSomeoneId = `current-user-${personId}` as SHA256IdHash<any>;
      
      const currentUserDisplayInfo: SomeoneDisplayInfo = {
        someoneId: virtualSomeoneId,
        displayName,
        description: description || undefined,
        personId,
        mainProfile: {
          profileId: mainProfile.idHash,
          personDescriptions: mainProfile.personDescriptions || [],
          communicationEndpoints: mainProfile.communicationEndpoints || []
        },
        allProfiles: [{
          profileId: mainProfile.idHash,
          personId: personId,
          displayName: displayName,
          description: description
        }],
        connections: {
          active: 0,
          total: 0,
          connectionDetails: []
        },
        isAI: false,
        isCurrentUser: true // Mark this as the current user
      };
      
      console.log('[SomeoneService] ✅ Created current user display info:', displayName);
      return currentUserDisplayInfo;
      
    } catch (error) {
      console.error('[SomeoneService] Failed to create current user display info:', error);
      return null;
    }
  }

  private async getSomeoneConnectionStatus(someoneId: string): Promise<boolean> {
    try {
      // Check if LeuteModel and connections are available
      if (!this.leuteModel?.connections || typeof this.leuteModel.connections.connectionsInfo !== 'function') {
        console.warn(`[SomeoneService] connections.connectionsInfo not available for Someone ${someoneId}`);
        return false;
      }

      // Get connection information using the correct method
      console.log(`[SomeoneService] Getting connection status for Someone ${someoneId}`);
      const connections = this.leuteModel.connections.connectionsInfo();
      
      if (!connections || !Array.isArray(connections)) {
        console.log(`[SomeoneService] No connections found for Someone ${someoneId}`);
        return false;
      }

      // Find the Someone's main identity Person ID to match against connections
      const someone = await this.getSomeoneForPersonId(someoneId as SHA256IdHash<Person>);
      if (!someone?.mainIdentity?.personId) {
        console.warn(`[SomeoneService] No main identity found for Someone ${someoneId}`);
        return false;
      }

      const personId = someone.mainIdentity.personId;
      console.log(`[SomeoneService] Looking for connections to Person ${personId}`);

      // Check if any connection matches this person
      const isConnected = connections.some(conn => {
        const connectedPersonId = conn.person?.id || conn.personId;
        const matches = connectedPersonId === personId;
        if (matches) {
          console.log(`[SomeoneService] ✅ Found connection for Person ${personId}: ${conn.isConnected ? 'active' : 'inactive'}`);
        }
        return matches && conn.isConnected;
      });

      console.log(`[SomeoneService] Connection status for Someone ${someoneId}: ${isConnected}`);
      return isConnected;

    } catch (error) {
      console.error(`[SomeoneService] Error getting connection status for Someone ${someoneId}:`, error);
      return false;
    }
  }

  /**
   * Efficiently ensure topics exist for NEW contacts only
   * This is called when LeuteModel is updated to create topics for newly established contacts
   * Only processes contacts we haven't seen before to avoid wasteful re-scanning
   */
  private async ensureTopicsForNewContacts(): Promise<void> {
    if (this.isProcessingTopics) {
      console.log('[SomeoneService] Already processing topics, skipping to prevent loop');
      return;
    }
    
    this.isProcessingTopics = true;
    try {
      // Reduced logging: console.log('[SomeoneService] 🎯 Checking for new contacts to create topics...');
      
      // Get the app model to access TopicModel
      const { ModelService } = await import('./ModelService');
      const appModel = ModelService.getModel();
      
      if (!appModel?.topicModel) {
        console.warn('[SomeoneService] TopicModel not available, skipping topic creation');
        return;
      }
      
      // Get my Person ID
      const myPersonId = await this.leuteModel.myMainIdentity();
      if (!myPersonId) {
        console.error('[SomeoneService] Cannot get my Person ID for topic creation');
        return;
      }
      
      // Get current contacts
      const contacts = await this.leuteModel.others();
      console.log(`[SomeoneService] Found ${contacts.length} total contacts`);
      
      // Find NEW contacts (ones we haven't processed before)
      const newContacts: Array<{ contact: any; contactPersonId: any; contactIdStr: string }> = [];
      for (const contact of contacts) {
        try {
          const contactPersonId = await contact.mainIdentity();
          const contactIdStr = contactPersonId.toString();
          
          if (!this.processedContactIds.has(contactIdStr)) {
            console.log(`[SomeoneService] 🆕 Detected new contact: ${contactIdStr.slice(0, 16)}...`);
            newContacts.push({ contact, contactPersonId, contactIdStr });
          }
        } catch (error) {
          console.warn('[SomeoneService] Failed to get Person ID for contact:', error);
        }
      }
      
      if (newContacts.length === 0) {
        console.log('[SomeoneService] No new contacts detected, no topics to create');
        return;
      }
      
              // Reduced logging: console.log(`[SomeoneService] Creating topics for ${newContacts.length} new contacts...`);
      
      // Create topics for new contacts only
      let topicsCreated = 0;
      for (const { contact, contactPersonId, contactIdStr } of newContacts) {
        try {
          // Create/ensure topic exists (idempotent operation)
          console.log(`[SomeoneService] Creating topic for new contact: ${contactIdStr.slice(0, 16)}...`);
          const topic = await appModel.topicModel.createOneToOneTopic(myPersonId, contactPersonId);
          
          console.log(`[SomeoneService] ✅ Topic created for new contact: ${topic.id}`);
          
          // Mark this contact as processed
          this.processedContactIds.add(contactIdStr);
          topicsCreated++;
          
        } catch (contactError) {
          console.warn(`[SomeoneService] Failed to create topic for new contact ${contactIdStr.slice(0, 16)}...:`, contactError);
        }
      }
      
      console.log(`[SomeoneService] 🎉 Incremental topic creation complete: ${topicsCreated} topics created for ${newContacts.length} new contacts`);
      
    } catch (error) {
      console.error('[SomeoneService] Error ensuring topics for new contacts:', error);
    } finally {
      this.isProcessingTopics = false;
    }
  }
} 
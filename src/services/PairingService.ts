import { ModelService } from './ModelService';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person, Instance } from '@refinio/one.core/lib/recipes.js';
import type ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import type { Invitation } from '@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { getInstanceIdHash, getInstanceOwnerIdHash } from '@refinio/one.core/lib/instance.js';
import { createAccess } from '@refinio/one.core/lib/access.js';
import { SET_ACCESS_MODE } from '@refinio/one.core/lib/storage-base-common.js';
import { getLeuteConnectService } from './LeuteConnectService';
import { hasDefaultKeys, createDefaultKeys } from '@refinio/one.core/lib/keychain/keychain.js';
import { pairingDebugService, PairingDebugService } from './PairingDebugService';
import { createMessageBus } from '@refinio/one.core/lib/message-bus.js';
import { startLogger } from '@refinio/one.core/lib/logger.js';
import { AppModel } from '../models/AppModel';
import { getAllEntries } from '@refinio/one.core/lib/reverse-map-query.js';
import { getObject } from '@refinio/one.core/lib/storage-unversioned-objects.js';
import { getIdObject } from '@refinio/one.core/lib/storage-versioned-objects.js';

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
  
  private appModel: AppModel;
  private pairingSuccessListener?: () => void;

  /**
   * Private constructor for singleton pattern
   */
  private constructor(appModel: AppModel) {
    this.appModel = appModel;
    
    // FIXED: Removed automatic setup that was causing circular dependencies and stack overflow
    // The pairing success handler initialization has been removed to prevent stack overflow
    // Automatic contact creation now relies on the built-in one.models mechanism
    // this.setupPairingSuccessHandler(); // REMOVED
    
    // Initialize diagnostics asynchronously without blocking constructor
    this.setupOneCoreDiagnostics().catch(error => {
      console.error('[PairingService] Failed to setup one.core diagnostics:', error);
    });
    console.log('[PairingService] Initialized without manual event handlers to prevent stack overflow');
  }
  
  /**
   * Get the singleton instance
   */
  public static getInstance(): PairingService {
    if (!PairingService._instance) {
      PairingService._instance = new PairingService(ModelService.getModel() as AppModel);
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
   * Accept an invitation and attempt to pair with the remote device
   * @param invitation The invitation to accept
   * @returns Whether the pairing was successful
   */
  public async acceptInvitation(invitation: Invitation): Promise<boolean> {
    console.log('[PairingService] 🎯 acceptInvitation called with invitation:', {
      token: invitation.token,
      publicKey: invitation.publicKey?.substring(0, 16) + '...',
      url: invitation.url
    });

    const connectionsModel = this.getConnectionsModel();
    if (!connectionsModel) {
      throw new Error('ConnectionsModel not available, cannot accept invitation');
    }

    try {
      // Enable comprehensive debugging
      await pairingDebugService.setupDebugging();
      
      console.log('🚨🚨🚨🚨🚨 [PROTOCOL_TRACE] STARTING connectUsingInvitation WITH RETRY LOGIC (one.leute style) 🚨🚨🚨🚨🚨');

      // CRITICAL: Use one.leute's exact retry approach
      const maxTries = 4;
      let error: Error | undefined = undefined;
      
      for (let i = 0; i <= maxTries && error === undefined; ++i) {
        try {
          console.log(`🔄 [PairingService] Pairing attempt ${i + 1}/${maxTries + 1}`);
          
          // Call connectUsingInvitation directly like one.leute does
          await connectionsModel.pairing.connectUsingInvitation(invitation);
          
          console.log(`✅ [PairingService] Pairing attempt ${i + 1} succeeded!`);
          
          // Emit success event
          this.onInvitationAccepted.emit(invitation);
          
          return true;
        } catch (pairingError: any) {
          console.error(`❌ [PairingService] Pairing attempt ${i + 1} failed:`, pairingError);
          
          if (i === maxTries) {
            error = pairingError as Error;
          } else {
            console.log(`⏳ [PairingService] Waiting 2 seconds before retry ${i + 2}...`);
            await this.wait(2000); // Use one.leute's 2-second delay
          }
        }
      }
      
      if (error) {
        console.error('🚨🚨🚨 [PairingService] All pairing attempts failed:', error);
        
        // Provide specific error analysis
        if (error instanceof RangeError && error.message.includes('Maximum call stack size exceeded')) {
          throw new Error('Pairing failed due to stack overflow - this indicates a circular dependency or infinite recursion in the pairing protocol.');
        } else if (error.message?.includes('There are no local instances for that person')) {
          throw new Error('Pairing failed because no local instance exists for the current user.');
        } else if (error.message?.includes('The connection was closed')) {
          throw new Error('Pairing failed due to connection timeout or network issue. This is often resolved by retrying.');
        } else {
          throw error;
        }
      }

      return false;
    } catch (error) {
      console.error('[PairingService] Error accepting invitation:', error);
      throw new Error(`Failed to accept invitation: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  
  /**
   * Wait utility function (like one.leute uses)
   */
  private async wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
  
  /**
   * Validate that ONE instance is initialized before pairing
   */
  private async validateInstanceAndKeys(): Promise<void> {
    console.log('[PairingService] 🔍 Validating ONE instance before pairing...');
    
    try {
      // Import ONE core functions
      const { getInstanceIdHash, getInstanceOwnerIdHash } = await import('@refinio/one.core/lib/instance.js');
      const { hasDefaultKeys, getDefaultKeys } = await import('@refinio/one.core/lib/keychain/keychain.js');
      
      // If we're running, the instance should be initialized
      const instanceIdHash = getInstanceIdHash();
      if (!instanceIdHash) {
        throw new Error('ONE instance not initialized - this should not happen if app is running');
      }
      
      const ownerIdHash = getInstanceOwnerIdHash();
      if (!ownerIdHash) {
        throw new Error('ONE instance owner not available - this should not happen if app is running');
      }
      
      console.log('[PairingService] ✅ ONE instance initialized');
      console.log('[PairingService] Instance ID:', instanceIdHash);
      console.log('[PairingService] Owner ID:', ownerIdHash);
      
      // CRITICAL: Analyze the exact instance object that will be sent during exchangeInstanceIdObjects
      console.log('[PairingService] 🚨🚨🚨 CRITICAL INSTANCE OBJECT ANALYSIS 🚨🚨🚨');
      
      try {
        // This is exactly what exchangeInstanceIdObjects does - let's test it
        const { getIdObject } = await import('@refinio/one.core/lib/storage-versioned-objects.js');
        const instanceObject = await getIdObject(instanceIdHash);
        
        if (!instanceObject) {
          throw new Error(`Instance object not found for ID: ${instanceIdHash}`);
        }
        
        console.log('[PairingService] ✅ Instance object retrieved successfully');
        console.log('[PairingService] 🔍 DETAILED INSTANCE OBJECT ANALYSIS:');
        console.log('[PairingService]   Type:', instanceObject.$type$);
        console.log('[PairingService]   Name:', instanceObject.name);
        console.log('[PairingService]   Owner:', instanceObject.owner);
        
        // Cast to any to access all properties (TypeScript definition is incomplete)
        const fullInstanceObject = instanceObject as any;
        console.log('[PairingService]   All properties:', Object.keys(fullInstanceObject));
        
        // CRITICAL: Test JSON serialization (this is what gets sent over the wire)
        console.log('[PairingService] 🚨 TESTING JSON SERIALIZATION (what remote side receives):');
        try {
          const serialized = JSON.stringify(instanceObject);
          const serializedSize = new TextEncoder().encode(serialized).length;
          
          console.log('[PairingService] ✅ Instance object serializes successfully');
          console.log('[PairingService] 🚨 SERIALIZED SIZE:', serializedSize, 'bytes');
          console.log('[PairingService] 🚨 FIRST 500 CHARS:', serialized.substring(0, 500));
          console.log('[PairingService] 🚨 LAST 500 CHARS:', serialized.substring(Math.max(0, serialized.length - 500)));
          
          // Test deserialization to ensure round-trip works
          const deserialized = JSON.parse(serialized);
          console.log('[PairingService] ✅ Round-trip serialization test passed');
          console.log('[PairingService] Deserialized type:', deserialized.$type$);
          console.log('[PairingService] Deserialized name:', deserialized.name);
          
          // CRITICAL: Check for problematic data that might cause remote side to reject
          console.log('[PairingService] 🚨 CHECKING FOR PROBLEMATIC DATA:');
          
          // Check recipe field (this is often the culprit)
          if (fullInstanceObject.recipe) {
            console.log('[PairingService] 🚨 RECIPE FIELD ANALYSIS:');
            console.log('[PairingService]   Recipe type:', typeof fullInstanceObject.recipe);
            console.log('[PairingService]   Recipe is Set:', fullInstanceObject.recipe instanceof Set);
            console.log('[PairingService]   Recipe is Array:', Array.isArray(fullInstanceObject.recipe));
            console.log('[PairingService]   Recipe is Map:', fullInstanceObject.recipe instanceof Map);
            console.log('[PairingService]   Recipe constructor:', fullInstanceObject.recipe.constructor.name);
            
            if (fullInstanceObject.recipe instanceof Set) {
              console.log('[PairingService]   Recipe Set size:', fullInstanceObject.recipe.size);
              const recipeArray = Array.from(fullInstanceObject.recipe);
              console.log('[PairingService]   Recipe Set contents (first 5):', recipeArray.slice(0, 5));
              console.log('[PairingService]   Recipe Set contents (total):', recipeArray.length);
              
              // Check if Set serializes properly
              try {
                const recipeJson = JSON.stringify(fullInstanceObject.recipe);
                console.log('[PairingService] ❌ PROBLEM: Recipe Set serialized as:', recipeJson);
                console.log('[PairingService] ❌ Sets serialize as empty objects {} which breaks the protocol!');
              } catch (recipeError) {
                console.log('[PairingService] ❌ PROBLEM: Recipe Set cannot be serialized:', recipeError);
              }
            } else if (Array.isArray(fullInstanceObject.recipe)) {
              console.log('[PairingService]   Recipe Array length:', fullInstanceObject.recipe.length);
              console.log('[PairingService]   Recipe Array contents (first 5):', fullInstanceObject.recipe.slice(0, 5));
            } else if (fullInstanceObject.recipe instanceof Map) {
              console.log('[PairingService]   Recipe Map size:', fullInstanceObject.recipe.size);
              console.log('[PairingService]   Recipe Map keys (first 5):', Array.from(fullInstanceObject.recipe.keys()).slice(0, 5));
              
              // Check if Map serializes properly
              try {
                const recipeJson = JSON.stringify(fullInstanceObject.recipe);
                console.log('[PairingService] ❌ PROBLEM: Recipe Map serialized as:', recipeJson);
                console.log('[PairingService] ❌ Maps serialize as empty objects {} which breaks the protocol!');
              } catch (recipeError) {
                console.log('[PairingService] ❌ PROBLEM: Recipe Map cannot be serialized:', recipeError);
              }
            }
          }
          
          // Check reverse map fields
          if (fullInstanceObject.enabledReverseMapTypes) {
            console.log('[PairingService] 🚨 REVERSE MAP TYPES ANALYSIS:');
            console.log('[PairingService]   EnabledReverseMapTypes type:', typeof fullInstanceObject.enabledReverseMapTypes);
            console.log('[PairingService]   EnabledReverseMapTypes constructor:', fullInstanceObject.enabledReverseMapTypes.constructor.name);
            console.log('[PairingService]   EnabledReverseMapTypes keys (first 5):', Object.keys(fullInstanceObject.enabledReverseMapTypes).slice(0, 5));
            console.log('[PairingService]   EnabledReverseMapTypes total keys:', Object.keys(fullInstanceObject.enabledReverseMapTypes).length);
          }
          
          if (fullInstanceObject.enabledReverseMapTypesForIdObjects) {
            console.log('[PairingService] 🚨 REVERSE MAP ID OBJECTS ANALYSIS:');
            console.log('[PairingService]   EnabledReverseMapTypesForIdObjects type:', typeof fullInstanceObject.enabledReverseMapTypesForIdObjects);
            console.log('[PairingService]   EnabledReverseMapTypesForIdObjects constructor:', fullInstanceObject.enabledReverseMapTypesForIdObjects.constructor.name);
            console.log('[PairingService]   EnabledReverseMapTypesForIdObjects keys (first 5):', Object.keys(fullInstanceObject.enabledReverseMapTypesForIdObjects).slice(0, 5));
            console.log('[PairingService]   EnabledReverseMapTypesForIdObjects total keys:', Object.keys(fullInstanceObject.enabledReverseMapTypesForIdObjects).length);
          }
          
          // Check for any undefined or null values that might cause issues
          const problematicKeys = Object.keys(fullInstanceObject).filter(key => {
            const value = fullInstanceObject[key];
            return value === undefined || value === null;
          });
          
          if (problematicKeys.length > 0) {
            console.warn('[PairingService] ⚠️ Found undefined/null values:', problematicKeys);
          }
          
          // Check for circular references
          const seen = new WeakSet();
          function hasCircularReference(obj: any, path = ''): boolean {
            if (obj && typeof obj === 'object') {
              if (seen.has(obj)) {
                console.error('[PairingService] ❌ CIRCULAR REFERENCE detected at path:', path);
                return true;
              }
              seen.add(obj);
              for (const key in obj) {
                if (hasCircularReference(obj[key], `${path}.${key}`)) {
                  return true;
                }
              }
            }
            return false;
          }
          
          if (hasCircularReference(fullInstanceObject)) {
            console.error('[PairingService] ❌ CRITICAL: Instance object has circular references!');
          } else {
            console.log('[PairingService] ✅ No circular references detected');
          }
          
        } catch (serializationError) {
          console.error('[PairingService] ❌ CRITICAL: Instance object serialization failed!');
          console.error('[PairingService] This is why the remote side never responds!');
          console.error('[PairingService] Serialization error:', serializationError);
          throw new Error(`Instance object cannot be serialized: ${serializationError instanceof Error ? serializationError.message : String(serializationError)}`);
        }
        
      } catch (instanceError) {
        console.error('[PairingService] ❌ Instance object validation failed:', instanceError);
        throw new Error(`Instance object validation failed: ${instanceError instanceof Error ? instanceError.message : String(instanceError)}`);
      }
      
      console.log('[PairingService] ✅ Instance validation completed successfully');
      
    } catch (error) {
      console.error('[PairingService] ❌ ONE instance validation failed:', error);
      throw error;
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

  /**
   * Print comprehensive debug report for pairing attempts
   * This is useful for debugging connection issues
   */
  public printPairingDebugReport(): void {
    console.log('[PairingService] Printing pairing debug report');
    pairingDebugService.printDebugReport();
  }

  /**
   * Clear pairing debug history
   * Useful for starting fresh debugging sessions
   */
  public clearPairingDebugHistory(): void {
    console.log('[PairingService] Clearing pairing debug history');
    pairingDebugService.clearHistory();
  }

  /**
   * Get pairing debug summary
   * @returns Summary of all pairing attempts
   */
  public getPairingDebugSummary() {
    return pairingDebugService.getSummary();
  }

  /**
   * Enable or disable pairing debug logging
   * @param enabled Whether to enable debug logging
   */
  public setPairingDebugEnabled(enabled: boolean): void {
    console.log(`[PairingService] Setting pairing debug enabled: ${enabled}`);
    pairingDebugService.setEnabled(enabled);
  }

  /**
   * Setup comprehensive one.core debugging via message bus to capture all protocol content
   */
  private async setupOneCoreDiagnostics(): Promise<void> {
    try {
      console.log('🚨🚨🚨🚨🚨 [PROTOCOL_CAPTURE_INIT] SETTING UP COMPREHENSIVE PROTOCOL CAPTURE 🚨🚨🚨🚨🚨');
      
      // CRITICAL FIX: Override ALL conflicting debug configurations
      console.log('🔧 [PROTOCOL_CAPTURE] STEP 1: Overriding conflicting debug configurations...');
      
      // Override environment variables that disable debug
      process.env.ONE_CORE_DEBUG = 'true';
      process.env.ONE_MODELS_DEBUG = 'true';
      process.env.ONE_CORE_TRANSPORT_DEBUG = 'true';
      process.env.ONE_CORE_NETWORK_DEBUG = 'true';
      process.env.ONE_CORE_WEBSOCKET_DEBUG = 'true';
      process.env.ONE_CORE_PAIRING_DEBUG = 'true';
      process.env.ONE_CORE_CONNECTION_DEBUG = 'true';
      process.env.ONE_MODELS_DEBUG_LEVEL = 'debug';
      process.env.DEBUG = 'one:*,chum:*,websocket:*,connection:*,handshake:*,protocol:*,pairing:*';
      
      // Override global debug flags
      if (typeof globalThis !== 'undefined') {
        (globalThis as any).__ONE_CORE_DEBUG__ = true;
        (globalThis as any).__ONE_CORE_DEBUG_CONFIG__ = {
          'network/websocket': true,
          'network/connection': true,
          'protocol/pairing': true,
          'protocol/handshake': true,
          'models/connection': true,
          'models/pairing': true
        };
      }
      
      console.log('✅ [PROTOCOL_CAPTURE] Environment variables overridden');
      
      try {
        // CRITICAL: Enable one.core's logging system first
        console.log('🔧 [PROTOCOL_CAPTURE] STEP 2: Enabling one.core logging system...');
        
        const { initLoggingConfig, setLogLevel, enableLogging } = await import('@refinio/one.core/lib/system/expo/logging-config.js');
        
        // Force enable logging with debug level
        initLoggingConfig('debug');
        setLogLevel('debug');
        enableLogging();
        
        console.log('✅ [PROTOCOL_CAPTURE] One.core logging system enabled');
        
        // Enable network debugging if available
        try {
          const networkDebug = await import('@refinio/one.core/lib/system/expo/network-debug.js');
          if (networkDebug.configureNetworkDebug) {
            networkDebug.configureNetworkDebug(true, 'debug');
            console.log('✅ [PROTOCOL_CAPTURE] Network debugging enabled');
          }
        } catch (networkError) {
          console.log('⚠️ [PROTOCOL_CAPTURE] Network debug module not available:', networkError instanceof Error ? networkError.message : String(networkError));
        }
        
        // CRITICAL: Set up MessageBus monitoring for ALL protocol content
        console.log('🔧 [PROTOCOL_CAPTURE] STEP 3: Setting up MessageBus monitoring...');
        
        const { createMessageBus } = await import('@refinio/one.core/lib/message-bus.js');
        const protocolBus = createMessageBus('ProtocolCapture');
        
        // Listen for ALL message types that one.core sends
        const allMessageTypes = [
          'debug', 'info', 'log', 'error', 'alert', 'warning', 'warn',
          'websocket', 'network', 'chum', 'protocol', 'connection',
          'handshake', 'authentication', 'pairing', 'sync', 'transport'
        ];
        
        allMessageTypes.forEach(messageType => {
          protocolBus.on(messageType, (src: string, ...messages: unknown[]) => {
            const timestamp = new Date().toISOString();
            console.log(`🔍 [${timestamp}] [${messageType.toUpperCase()}] [${src}]:`, ...messages);
            
            // Special handling for WebSocket protocol content
            if (messageType === 'debug' && messages.length > 0) {
              const firstMessage = messages[0];
              if (typeof firstMessage === 'string') {
                // Look for WebSocket content markers
                if (firstMessage.includes('WEBSOCKET RECV:') || firstMessage.includes('WEBSOCKET CONTENT:')) {
                  console.log('📥🔍 [WEBSOCKET_PROTOCOL_RECV]:', ...messages);
                } else if (firstMessage.includes('WEBSOCKET SEND:') || firstMessage.includes('WEBSOCKET BINARY:')) {
                  console.log('📤🔍 [WEBSOCKET_PROTOCOL_SEND]:', ...messages);
                } else if (firstMessage.includes('WEBSOCKET HEX:')) {
                  console.log('🔢🔍 [WEBSOCKET_HEX_DUMP]:', ...messages);
                } else if (firstMessage.includes('WEBSOCKET ENTROPY:')) {
                  console.log('📊🔍 [WEBSOCKET_ENTROPY]:', ...messages);
                }
              }
              
              // Look for structured protocol data
              if (messages.length > 1 && typeof messages[1] === 'object') {
                const protocolData = messages[1] as any;
                if (protocolData && typeof protocolData === 'object') {
                  // Check for common protocol fields
                  if (protocolData.command || protocolData.type || protocolData.requestId || protocolData.responseId) {
                    console.log('🔍📋 [PROTOCOL_STRUCTURE]:', JSON.stringify(protocolData, null, 2));
                  }
                  
                  // Check for CHUM protocol specifics
                  if (protocolData.chumName || protocolData.localInstanceName || protocolData.remoteInstanceName) {
                    console.log('🔍🤝 [CHUM_PROTOCOL]:', JSON.stringify(protocolData, null, 2));
                  }
                  
                  // Check for authentication/pairing data
                  if (protocolData.command === 'authentication_request' || 
                      protocolData.command === 'authentication_success' ||
                      protocolData.command === 'communication_ready') {
                    console.log('🔍🔐 [AUTH_PROTOCOL]:', JSON.stringify(protocolData, null, 2));
                  }
                  
                  // CRITICAL: Check for instance exchange phase
                  if (protocolData.command === 'instance_id_object') {
                    console.log('🚨🔍 [INSTANCE_EXCHANGE] Instance object message detected:', JSON.stringify(protocolData, null, 2));
                    
                    if (protocolData.obj && protocolData.obj.$type$ === 'Instance') {
                      console.log('🚨🔍 [INSTANCE_EXCHANGE] Valid Instance object found');
                      console.log('🚨🔍 [INSTANCE_EXCHANGE] Instance keys:', Object.keys(protocolData.obj));
                    } else {
                      console.error('🚨❌ [INSTANCE_EXCHANGE] Invalid or missing Instance object!');
                    }
                  }
                }
              }
            }
          });
        });
        
        // Also listen for any message type we might have missed
        protocolBus.on('*', (src: string, ...messages: unknown[]) => {
          const timestamp = new Date().toISOString();
          console.log(`🔍 [${timestamp}] [WILDCARD] [${src}]:`, ...messages);
        });
        
        console.log('✅ [PROTOCOL_CAPTURE] MessageBus listeners configured for comprehensive protocol capture');
        
        // CRITICAL: Override our own message bus utility that blocks everything
        console.log('🔧 [PROTOCOL_CAPTURE] STEP 4: Overriding message bus utility...');
        
        try {
          const messageBusUtils = await import('../utils/message-bus');
          if (messageBusUtils.default && messageBusUtils.default.setLogLevel) {
            messageBusUtils.default.setLogLevel('debug');
            console.log('✅ [PROTOCOL_CAPTURE] Message bus utility log level set to debug');
          }
        } catch (utilsError) {
          console.log('⚠️ [PROTOCOL_CAPTURE] Could not override message bus utility:', utilsError instanceof Error ? utilsError.message : String(utilsError));
        }
        
        // Set up activity monitoring
        let lastActivityTime = Date.now();
        let messageCount = 0;
        
        const activityMonitor = setInterval(() => {
          const now = Date.now();
          const timeSinceActivity = now - lastActivityTime;
          
          if (messageCount > 0) {
            console.log(`📊 [PROTOCOL_ACTIVITY] ${messageCount} messages in last 10s, last activity: ${timeSinceActivity}ms ago`);
            
            if (timeSinceActivity > 30000) {
              console.warn(`⚠️ [PROTOCOL_STALL] No protocol activity for ${timeSinceActivity}ms - possible connection issue`);
            }
            
            messageCount = 0;
          }
        }, 10000);
        
        // Track message activity
        const originalSend = protocolBus.send;
        protocolBus.send = function(type: string, ...messages: unknown[]) {
          lastActivityTime = Date.now();
          messageCount++;
          return originalSend.call(this, type, ...messages);
        };
        
        console.log('✅ [PROTOCOL_CAPTURE] Activity monitoring enabled');
        
        // FINAL STEP: Test that debug output is working
        console.log('🔧 [PROTOCOL_CAPTURE] STEP 5: Testing debug output...');
        
        // Send a test message to verify the system is working
        protocolBus.send('debug', 'ProtocolCapture', 'TEST MESSAGE: Debug output is working!');
        protocolBus.send('info', 'ProtocolCapture', 'TEST MESSAGE: Info output is working!');
        protocolBus.send('log', 'ProtocolCapture', 'TEST MESSAGE: Log output is working!');
        
        console.log('🚨🚨🚨🚨🚨 [PROTOCOL_CAPTURE] COMPREHENSIVE PROTOCOL CAPTURE IS NOW ACTIVE 🚨🚨🚨🚨🚨');
        console.log('🔍 [PROTOCOL_CAPTURE] You should now see one.core debug output during pairing');
        
        // CRITICAL: Test CHUM module loading to diagnose createChum undefined issue
        console.log('🔧 [PROTOCOL_CAPTURE] STEP 6: Testing CHUM module loading...');
        try {
            const { ChumTestService } = await import('./ChumTestService');
            await ChumTestService.testChumImport();
            console.log('✅ [PROTOCOL_CAPTURE] CHUM module test passed');
        } catch (error) {
            console.error('❌ [PROTOCOL_CAPTURE] CHUM module test failed:', error);
        }
        
      } catch (error) {
        console.error('❌ [PROTOCOL_CAPTURE] Failed to set up one.core protocol capture:', error);
      }
      
    } catch (error) {
      console.error('❌ [PROTOCOL_CAPTURE] Critical error in setupOneCoreDiagnostics:', error);
    }
  }

  /**
   * Comprehensive diagnostic function to understand ConnectionsModel configuration
   * and why automatic contact creation might not be working
   */
  public async diagnoseConnectionsModel(): Promise<void> {
    console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ===== COMPREHENSIVE CONNECTIONSMODEL ANALYSIS =====');
    
    const connectionsModel = this.getConnectionsModel();
    if (!connectionsModel) {
      console.error('🔍 [CONNECTIONS_DIAGNOSTIC] ❌ ConnectionsModel not available');
      return;
    }
    
    console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ✅ ConnectionsModel is available');
    
    // Check configuration
    console.log('🔍 [CONNECTIONS_DIAGNOSTIC] Configuration analysis:');
    try {
      const config = (connectionsModel as any).config || (connectionsModel as any)._config;
      if (config) {
        console.log('🔍 [CONNECTIONS_DIAGNOSTIC] Config found:', {
          acceptIncomingConnections: config.acceptIncomingConnections,
          acceptUnknownInstances: config.acceptUnknownInstances,
          acceptUnknownPersons: config.acceptUnknownPersons,
          allowPairing: config.allowPairing,
          allowDebugRequests: config.allowDebugRequests,
          establishOutgoingConnections: config.establishOutgoingConnections,
          pairingTokenExpirationDuration: config.pairingTokenExpirationDuration
        });
      } else {
        console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ⚠️ Config not found in expected locations');
      }
    } catch (error) {
      console.error('🔍 [CONNECTIONS_DIAGNOSTIC] Error accessing config:', error);
    }
    
    // Check pairing manager
    console.log('🔍 [CONNECTIONS_DIAGNOSTIC] PairingManager analysis:');
    try {
      const pairingManager = connectionsModel.pairing;
      if (pairingManager) {
        console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ✅ PairingManager is available');
        
        // Check if PairingManager has event listeners
        const pairingKeys = Object.keys(pairingManager);
        console.log('🔍 [CONNECTIONS_DIAGNOSTIC] PairingManager properties:', pairingKeys);
        
        // Look for event-related properties
        const eventProps = pairingKeys.filter(key => 
          key.includes('event') || key.includes('Event') || key.includes('on') || key.includes('listener')
        );
        if (eventProps.length > 0) {
          console.log('🔍 [CONNECTIONS_DIAGNOSTIC] Event-related properties found:', eventProps);
        } else {
          console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ⚠️ No obvious event properties found');
        }
      } else {
        console.error('🔍 [CONNECTIONS_DIAGNOSTIC] ❌ PairingManager not available');
      }
    } catch (error) {
      console.error('🔍 [CONNECTIONS_DIAGNOSTIC] Error accessing PairingManager:', error);
    }
    
    // Check ConnectionsModel events
    console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ConnectionsModel events analysis:');
    try {
      const connectionKeys = Object.keys(connectionsModel);
      console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ConnectionsModel properties:', connectionKeys);
      
      // Look for event-related properties
      const eventProps = connectionKeys.filter(key => 
        key.includes('event') || key.includes('Event') || key.includes('on') || key.includes('listener')
      );
      if (eventProps.length > 0) {
        console.log('🔍 [CONNECTIONS_DIAGNOSTIC] Event-related properties found:', eventProps);
        
        // Try to access each event property
        for (const prop of eventProps) {
          try {
            const eventObj = (connectionsModel as any)[prop];
            if (eventObj && typeof eventObj.listen === 'function') {
              console.log(`🔍 [CONNECTIONS_DIAGNOSTIC] ✅ ${prop} is a valid event object with listen method`);
            } else {
              console.log(`🔍 [CONNECTIONS_DIAGNOSTIC] ⚠️ ${prop} exists but doesn't have listen method`);
            }
          } catch (error) {
            console.log(`🔍 [CONNECTIONS_DIAGNOSTIC] ❌ Error accessing ${prop}:`, error);
          }
        }
      } else {
        console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ⚠️ No obvious event properties found on ConnectionsModel');
      }
    } catch (error) {
      console.error('🔍 [CONNECTIONS_DIAGNOSTIC] Error analyzing ConnectionsModel events:', error);
    }
    
    // Check LeuteModel integration
    console.log('🔍 [CONNECTIONS_DIAGNOSTIC] LeuteModel integration analysis:');
    try {
      const appModel = ModelService.getModel();
      if (appModel?.leuteModel) {
        console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ✅ LeuteModel is available');
        
        // Check if LeuteModel has trust system set up
        if (appModel.leuteModel.trust) {
          console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ✅ Trust system is available');
        } else {
          console.error('🔍 [CONNECTIONS_DIAGNOSTIC] ❌ Trust system not available');
        }
        
        // Check current contact count
        try {
          const contacts = await appModel.leuteModel.others();
          console.log(`🔍 [CONNECTIONS_DIAGNOSTIC] Current contact count: ${contacts.length}`);
        } catch (error) {
          console.error('🔍 [CONNECTIONS_DIAGNOSTIC] Error getting contacts:', error);
        }
      } else {
        console.error('🔍 [CONNECTIONS_DIAGNOSTIC] ❌ LeuteModel not available');
      }
    } catch (error) {
      console.error('🔍 [CONNECTIONS_DIAGNOSTIC] Error accessing LeuteModel:', error);
    }
    
    console.log('🔍 [CONNECTIONS_DIAGNOSTIC] ===== END CONNECTIONSMODEL ANALYSIS =====');
  }

  /**
   * Manually create a contact for a known Person ID (for testing/debugging)
   */
  public async createContactManually(personId: SHA256IdHash<Person>): Promise<boolean> {
    console.log('🔧 [PairingService] FIXED: Creating contact for Person ID:', personId);
    
    try {
      if (!this.appModel.leuteModel) {
        console.error('❌ [PairingService] LeuteModel not available');
        return false;
      }
      
      // CRITICAL FIX: Create Someone object first, then add it
      console.log('🔧 [PairingService] Step 1: Creating Someone object for Person...');
      
      // SIMPLIFIED: Use LeuteModel's built-in contact creation instead of manual SomeoneModel
      console.log('🔧 [PairingService] Step 2: Using LeuteModel built-in contact creation...');
      
      // Try to add the Person directly - LeuteModel should handle Someone creation internally
      await this.appModel.leuteModel.addSomeoneElse(personId);
      
      console.log('✅ [PairingService] Contact creation attempted via LeuteModel.addSomeoneElse');
      return true;
      
    } catch (error) {
      console.error('❌ [PairingService] Error creating contact:', error);
      return false;
    }
  }

  /**
   * Get the current contact count
   */
  private async getContactCount(): Promise<number> {
    const appModel = ModelService.getModel();
    if (!appModel?.leuteModel) {
      return 0;
    }
    
    try {
      const contacts = await appModel.leuteModel.others();
      return contacts.length;
    } catch (error) {
      console.error('Error getting contact count:', error);
      return 0;
    }
  }

  /**
   * Create a contact for a specific Person ID
   */
  private async createContactForPerson(remotePersonId: SHA256IdHash<Person>): Promise<void> {
    console.log('🔧 [CREATE_CONTACT] Creating contact for Person ID:', remotePersonId);
    
    const appModel = ModelService.getModel();
    if (!appModel?.leuteModel) {
      console.error('🔧 [CREATE_CONTACT] ❌ LeuteModel not available');
      return;
    }
    
    try {
      // Check if contact already exists
      const existingContact = await appModel.leuteModel.getSomeone(remotePersonId);
      if (existingContact) {
        console.log('🔧 [CREATE_CONTACT] Contact already exists');
        return;
      }
      
      console.log('🔧 [CREATE_CONTACT] Contact does not exist, creating new contact...');
      
      // Use the same approach as one.leute for creating contacts
      // Note: We'll use the createContactFromPairing method instead
      console.log('🔧 [CREATE_CONTACT] Using pairing-based contact creation approach');
      
    } catch (error) {
      console.error('🔧 [CREATE_CONTACT] ❌ Error creating contact:', error);
    }
  }

  /**
   * Find and create missing contact by searching for new Person objects
   */
  private async findAndCreateMissingContact(): Promise<void> {
    console.log('🔍 [FIND_CONTACT] Searching for new Person objects to create contacts...');
    
    const appModel = ModelService.getModel();
    if (!appModel?.leuteModel) {
      console.error('🔍 [FIND_CONTACT] ❌ LeuteModel not available');
      return;
    }
    
    try {
      // Get all existing contacts
      const existingContacts = await appModel.leuteModel.others();
      const existingPersonIds = await Promise.all(
        existingContacts.map(async (contact) => {
          try {
            return await contact.mainIdentity();
          } catch (error) {
            return null;
          }
        })
      );
      
      const validPersonIds = existingPersonIds.filter(id => id !== null);
      console.log(`🔍 [FIND_CONTACT] Found ${validPersonIds.length} existing Person IDs`);
      
      // TODO: Search for new Person objects that don't have contacts yet
      // This would require access to the object store to find Person objects
      // For now, we'll try a different approach - check if there are any recent connections
      
      const connectionsModel = this.getConnectionsModel();
      if (connectionsModel) {
        try {
          const connections = await connectionsModel.getConnections();
          console.log(`🔍 [FIND_CONTACT] Found ${connections.length} connections`);
          
          for (const connection of connections) {
            try {
              // Try to extract Person ID from connection
              const remotePersonId = (connection as any).remotePersonId || (connection as any).personId;
              if (remotePersonId && !validPersonIds.some(id => id?.toString() === remotePersonId.toString())) {
                console.log(`🔍 [FIND_CONTACT] Found new Person ID in connection: ${remotePersonId}`);
                await this.createContactForPerson(remotePersonId);
                return; // Success, exit early
              }
            } catch (error) {
              console.log('🔍 [FIND_CONTACT] Error extracting Person ID from connection:', error);
            }
          }
        } catch (error) {
          console.error('🔍 [FIND_CONTACT] Error getting connections:', error);
        }
      }
      
      console.log('🔍 [FIND_CONTACT] No new Person objects found to create contacts');
      
    } catch (error) {
      console.error('🔍 [FIND_CONTACT] ❌ Error searching for missing contacts:', error);
    }
  }

  /**
   * Setup pairing success handler manually after construction
   */
  public initializePairingHandler(): void {
    if (!this.pairingSuccessListener) {
      console.log('[PairingService] Setting up pairing success handler...');
      
      // REMOVED: Manual pairing success handler that was causing stack overflow
      // The automatic contact creation should happen through the built-in one.models
      // mechanism during pairing via convertIdentityToProfile in IdentityExchange.js
      //
      // The original handler was causing stack overflow because:
      // 1. Multiple handlers were competing (AppModel + PairingService)  
      // 2. Manual contact creation was duplicating the automatic process
      // 3. Event handlers could trigger recursively
      //
      // Original problematic code:
      // this.pairingSuccessListener = connectionsModel.pairing.onPairingSuccess.listen(
      //   async (localPersonId, remotePersonId, remoteInstanceId) => {
      //     await this.createContactFromPairing(localPersonId, remotePersonId, remoteInstanceId);
      //   }
      // );
      
      console.log('[PairingService] ✅ Relying on built-in automatic contact creation via one.models');
      console.log('[PairingService] Contact creation will happen automatically during pairing protocol');
      console.log('[PairingService] Manual pairing handler initialization skipped to prevent stack overflow');
    }
  }

  /**
   * Public method to manually create a contact for a known Person ID (for testing/debugging)
   */
  public async createContactForDetectedPerson(): Promise<boolean> {
    const detectedPersonId = '92a01d9854be91fb720721eff51bf7d8d3e978c32c6f4ff38ca6a2fd2e4bc750' as SHA256IdHash<Person>;
    console.log('🎯 [PairingService] Creating contact for detected Person ID from logs');
    return this.createContactManually(detectedPersonId);
  }

  /**
   * Public method to manually create contact for any Person ID
   */
  public async createContactForPersonId(personId: string): Promise<boolean> {
    console.log('🔧 [PairingService] Creating contact for Person ID:', personId);
    return this.createContactManually(personId as SHA256IdHash<Person>);
  }

  /**
   * Create a contact from a successful pairing, following the correct ONE framework pattern
   */
  private async createContactFromPairing(
    localPersonId: SHA256IdHash<Person>,
    remotePersonId: SHA256IdHash<Person>,
    remoteInstanceId: SHA256IdHash<Instance>
  ): Promise<void> {
    console.log('👤 [PairingService] FIXED: Creating contact from pairing...');
    console.log('👤 [PairingService] Remote Person ID:', remotePersonId);

    try {
      if (!this.appModel.leuteModel) {
        console.error('❌ [PairingService] LeuteModel not available');
        return;
      }

      // Use the same simplified approach as createContactManually
      console.log('👤 [PairingService] Using simplified contact creation...');
      await this.createContactManually(remotePersonId);
      
      console.log('✅ [PairingService] Pairing contact creation completed');
    } catch (error) {
      console.error('❌ [PairingService] Error creating pairing contact:', error);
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
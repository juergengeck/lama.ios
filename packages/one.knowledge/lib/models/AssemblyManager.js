/**
 * AssemblyManager
 *
 * Orchestrates the creation of Assemblies from conversations and manages
 * the Supply/Demand information market.
 *
 * Responsibilities:
 * 1. Process conversations → extract knowledge → create Assemblies
 * 2. Create Supply objects from Assemblies
 * 3. Match Demand to Supply
 * 4. Enforce trust-based filtering
 */
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { canAccessSupply, isSupplyValid } from '../recipes/Supply.js';
import { calculateMatchScore } from '../recipes/Demand.js';
export class AssemblyManager {
    constructor(knowledgeAssembly, myIdentityId, config) {
        // Active assemblies and markets
        this.assemblies = new Map();
        this.supplies = new Map();
        this.demands = new Map();
        // Trust level mapping (identity → trust level)
        this.trustLevels = new Map();
        // Events
        this.onAssemblyCreated = new OEvent();
        this.onSupplyCreated = new OEvent();
        this.onDemandMatched = new OEvent();
        this.onMarketUpdate = new OEvent();
        this.knowledgeAssembly = knowledgeAssembly;
        this.myIdentityId = myIdentityId;
        this.config = {
            defaultTrustLevel: 'medium',
            autoCreateSupply: true,
            minKeywordsForSupply: 3,
            matchScoreThreshold: 0.5,
            ...config
        };
        // Listen to knowledge assembly events
        this.knowledgeAssembly.onAssemblyComplete.listen(async (assembly) => {
            await this.handleAssemblyComplete(assembly);
        });
    }
    async init() {
        try {
            await this.knowledgeAssembly.init();
            // Load existing assemblies, supplies, demands
            await this.loadExistingData();
            console.log('[AssemblyManager] Initialized successfully');
        }
        catch (error) {
            console.error('[AssemblyManager] Initialization failed:', error);
            throw error;
        }
    }
    /**
     * Handle a completed assembly from KnowledgeAssembly
     */
    async handleAssemblyComplete(assembly) {
        try {
            // Convert to AssemblyData format
            const assemblyData = {
                assemblyId: assembly.assemblyId || `assembly-${Date.now()}`,
                steps: assembly.steps || [],
                currentState: assembly.currentState || {
                    subjectIds: [],
                    keywordIds: [],
                    summaryIds: [],
                    knowledgeGraph: { nodes: [], edges: [] },
                    clusters: []
                },
                totalComplexity: assembly.totalComplexity || 0,
                assemblyDepth: assembly.assemblyDepth || 0,
                redundancy: assembly.redundancy || 0,
                emergence: assembly.emergence || 0,
                createdAt: assembly.createdAt || new Date(),
                lastAssembled: new Date(),
                assemblyCount: assembly.assemblyCount || 1,
                version: 1,
                algorithms: assembly.algorithms || ['nlp-extraction']
            };
            // Store assembly
            this.assemblies.set(assemblyData.assemblyId, assemblyData);
            this.onAssemblyCreated.emit(assemblyData);
            // Auto-create supply if configured
            if (this.config.autoCreateSupply) {
                const keywords = assemblyData.currentState.keywordIds || [];
                if (keywords.length >= this.config.minKeywordsForSupply) {
                    await this.createSupplyForAssembly(assemblyData);
                }
            }
        }
        catch (error) {
            console.error('[AssemblyManager] Error handling assembly:', error);
        }
    }
    /**
     * Create a Supply object for an assembly
     */
    async createSupplyForAssembly(assembly, options) {
        const supplyData = {
            ownerId: this.myIdentityId,
            trustLevel: options?.trustLevel || this.config.defaultTrustLevel,
            domain: options?.domain || 'general',
            subjects: assembly.currentState.subjectIds || [],
            keywords: assembly.currentState.keywordIds || [],
            description: options?.description,
            createdAt: new Date(),
            updatedAt: new Date(),
            version: 1,
            status: 'active',
            accessCount: 0,
            matchCount: 0
        };
        // Create Supply object (would use Recipe.create in real implementation)
        const supplyId = `supply-${Date.now()}`;
        this.supplies.set(supplyId, supplyData);
        // Link assembly to supply
        assembly.supplyId = supplyId;
        this.onSupplyCreated.emit(supplyData);
        this.onMarketUpdate.emit();
        console.log('[AssemblyManager] Created supply:', supplyId, 'for assembly:', assembly.assemblyId);
        return supplyData;
    }
    /**
     * Create a Demand object
     */
    async createDemand(keywords, options) {
        const demandData = {
            requesterId: this.myIdentityId,
            domain: options?.domain,
            keywords,
            subjects: options?.subjects,
            query: options?.query,
            trustRequired: options?.trustRequired || 'medium',
            urgency: options?.urgency || 'medium',
            createdAt: new Date(),
            version: 1,
            status: 'active',
            matchCount: 0
        };
        // Create Demand object
        const demandId = `demand-${Date.now()}`;
        this.demands.set(demandId, demandData);
        // Immediately try to match
        await this.matchDemand(demandData);
        this.onMarketUpdate.emit();
        return demandData;
    }
    /**
     * Match a demand against available supplies
     */
    async matchDemand(demand) {
        try {
            const matches = [];
            // Get requester's trust level
            const requesterTrust = this.trustLevels.get(demand.requesterId) || 'low';
            // Check each supply
            for (const [supplyId, supply] of this.supplies) {
                // Skip if supply not valid
                if (!isSupplyValid(supply))
                    continue;
                // Check access permission
                if (!canAccessSupply(supply, demand.requesterId, requesterTrust))
                    continue;
                // Calculate match score
                const matchResult = calculateMatchScore(demand, supply);
                // Only include if above threshold
                if (matchResult.score >= this.config.matchScoreThreshold) {
                    matches.push(matchResult);
                }
            }
            // Sort by score descending
            matches.sort((a, b) => b.score - a.score);
            // Update demand
            demand.matchCount = matches.length;
            demand.lastMatchedAt = new Date();
            this.onDemandMatched.emit(demand, matches);
            return matches;
        }
        catch (error) {
            console.error('[AssemblyManager] Error matching demand:', error);
            return [];
        }
    }
    /**
     * Set trust level for an identity
     */
    setTrustLevel(identityId, trustLevel) {
        this.trustLevels.set(identityId, trustLevel);
        console.log('[AssemblyManager] Set trust level for', identityId, 'to', trustLevel);
    }
    /**
     * Get trust level for an identity
     */
    getTrustLevel(identityId) {
        return this.trustLevels.get(identityId) || 'low';
    }
    /**
     * Get all active supplies
     */
    getActiveSupplies() {
        return Array.from(this.supplies.values()).filter(isSupplyValid);
    }
    /**
     * Get supplies filtered by trust level and identity
     */
    getSuppliesForIdentity(identityId) {
        const trustLevel = this.getTrustLevel(identityId);
        return this.getActiveSupplies().filter(supply => canAccessSupply(supply, identityId, trustLevel));
    }
    /**
     * Get all assemblies
     */
    getAssemblies() {
        return Array.from(this.assemblies.values());
    }
    /**
     * Get assembly by ID
     */
    getAssembly(assemblyId) {
        return this.assemblies.get(assemblyId);
    }
    /**
     * Load existing data (placeholder)
     */
    async loadExistingData() {
        // TODO: Load from ONE storage
        console.log('[AssemblyManager] Would load existing assemblies, supplies, demands');
    }
}
export default AssemblyManager;

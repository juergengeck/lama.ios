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
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
import { KnowledgeAssembly } from './KnowledgeAssembly.js';
import { type AssemblyData } from '../recipes/Assembly.js';
import { type SupplyData, type TrustLevel } from '../recipes/Supply.js';
import { type DemandData, type MatchResult } from '../recipes/Demand.js';
import type { SubjectData } from '../recipes/Subject.js';
import type { KeywordData } from '../recipes/Keyword.js';
export interface AssemblyManagerConfig {
    defaultTrustLevel: TrustLevel;
    autoCreateSupply: boolean;
    minKeywordsForSupply: number;
    matchScoreThreshold: number;
}
export declare class AssemblyManager {
    private knowledgeAssembly;
    private myIdentityId;
    private config;
    private assemblies;
    private supplies;
    private demands;
    private trustLevels;
    readonly onAssemblyCreated: OEvent<(assembly: AssemblyData) => void>;
    readonly onSupplyCreated: OEvent<(supply: SupplyData) => void>;
    readonly onDemandMatched: OEvent<(demand: DemandData, matches: MatchResult[]) => void>;
    readonly onMarketUpdate: OEvent<() => void>;
    constructor(knowledgeAssembly: KnowledgeAssembly, myIdentityId: SHA256IdHash<any>, config?: Partial<AssemblyManagerConfig>);
    init(): Promise<void>;
    /**
     * Handle a completed assembly from KnowledgeAssembly
     */
    private handleAssemblyComplete;
    /**
     * Create a Supply object for an assembly
     */
    createSupplyForAssembly(assembly: AssemblyData, options?: {
        trustLevel?: TrustLevel;
        domain?: string;
        description?: string;
    }): Promise<SupplyData>;
    /**
     * Create a Demand object
     */
    createDemand(keywords: SHA256IdHash<KeywordData>[], options?: {
        subjects?: SHA256IdHash<SubjectData>[];
        domain?: string;
        query?: string;
        trustRequired?: TrustLevel;
        urgency?: 'low' | 'medium' | 'high' | 'critical';
    }): Promise<DemandData>;
    /**
     * Match a demand against available supplies
     */
    matchDemand(demand: DemandData): Promise<MatchResult[]>;
    /**
     * Set trust level for an identity
     */
    setTrustLevel(identityId: SHA256IdHash<any>, trustLevel: TrustLevel): void;
    /**
     * Get trust level for an identity
     */
    getTrustLevel(identityId: SHA256IdHash<any>): TrustLevel;
    /**
     * Get all active supplies
     */
    getActiveSupplies(): SupplyData[];
    /**
     * Get supplies filtered by trust level and identity
     */
    getSuppliesForIdentity(identityId: SHA256IdHash<any>): SupplyData[];
    /**
     * Get all assemblies
     */
    getAssemblies(): AssemblyData[];
    /**
     * Get assembly by ID
     */
    getAssembly(assemblyId: string): AssemblyData | undefined;
    /**
     * Load existing data (placeholder)
     */
    private loadExistingData;
}
export default AssemblyManager;
//# sourceMappingURL=AssemblyManager.d.ts.map
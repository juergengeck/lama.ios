/**
 * Demand Recipe
 * Represents information/capabilities needed from the network
 * Based on the Assembly Design: Supply and Demand Infrastructure
 */
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { KeywordData } from './Keyword';
import type { SubjectData } from './Subject';
import type { TrustLevel } from './Supply';
/**
 * Demand data - what you're looking for in the network
 */
export interface DemandData {
    requesterId: SHA256IdHash<any>;
    domain?: string;
    keywords: SHA256IdHash<KeywordData>[];
    subjects?: SHA256IdHash<SubjectData>[];
    query?: string;
    trustRequired: TrustLevel;
    requireVerifiableCredentials?: boolean;
    minReputationScore?: number;
    purpose?: string;
    urgency: 'low' | 'medium' | 'high' | 'critical';
    createdAt: Date;
    expiresAt?: Date;
    lastMatchedAt?: Date;
    matchCount?: number;
    accessedSupplies?: SHA256IdHash<any>[];
    version: number;
    status: 'active' | 'fulfilled' | 'expired';
}
export declare const Demand: {
    $type$: "Recipe";
    requesterId: string;
    domain: {
        $type$: string;
        type: string;
    };
    keywords: string[];
    subjects: {
        $type$: string;
        type: string[];
    };
    query: {
        $type$: string;
        type: string;
    };
    trustRequired: string;
    requireVerifiableCredentials: {
        $type$: string;
        type: string;
    };
    minReputationScore: {
        $type$: string;
        type: string;
    };
    purpose: {
        $type$: string;
        type: string;
    };
    urgency: string;
    createdAt: string;
    expiresAt: {
        $type$: string;
        type: string;
    };
    lastMatchedAt: {
        $type$: string;
        type: string;
    };
    matchCount: {
        $type$: string;
        type: string;
    };
    accessedSupplies: {
        $type$: string;
        type: string[];
    };
    version: string;
    status: string;
};
/**
 * Match score between a demand and supply
 */
export interface MatchResult {
    supplyId: SHA256IdHash<any>;
    score: number;
    keywordMatches: number;
    subjectMatches: number;
    trustMet: boolean;
    reputationMet: boolean;
}
/**
 * Calculate match score between demand and supply
 */
export declare function calculateMatchScore(demand: DemandData, supply: any): MatchResult;
/**
 * Check if demand is still valid
 */
export declare function isDemandValid(demand: DemandData): boolean;
//# sourceMappingURL=Demand.d.ts.map
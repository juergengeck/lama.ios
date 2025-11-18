/**
 * Supply Recipe
 * Represents information/capabilities offered to the network with trust-based filtering
 * Based on the Assembly Design: Supply and Demand Infrastructure
 */
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { SubjectData } from './Subject';
import type { KeywordData } from './Keyword';
/**
 * Trust levels control information flow across identity boundaries
 * - "me": Private, never propagates beyond self
 * - "high": Shared with trusted identities only
 * - "medium": Shared with verified identities
 * - "low": Public information, broadcasts widely
 */
export type TrustLevel = 'me' | 'high' | 'medium' | 'low';
/**
 * Verifiable Credential for trust/reputation
 */
export interface VerifiableCredential {
    type: string;
    issuer: string;
    issued: number;
    expires?: number;
    claims: Record<string, any>;
    proof: {
        type: string;
        created: number;
        proofValue: string;
    };
}
/**
 * Supply data - what you're offering to the network
 */
export interface SupplyData {
    ownerId: SHA256IdHash<any>;
    trustLevel: TrustLevel;
    domain: string;
    subjects: SHA256IdHash<SubjectData>[];
    keywords: SHA256IdHash<KeywordData>[];
    description?: string;
    verifiableCredentials?: VerifiableCredential[];
    reputationScore?: number;
    allowedIdentities?: SHA256IdHash<any>[];
    blockedIdentities?: SHA256IdHash<any>[];
    createdAt: Date;
    updatedAt: Date;
    expiresAt?: Date;
    accessCount?: number;
    matchCount?: number;
    version: number;
    status: 'active' | 'inactive' | 'expired';
}
export declare const Supply: {
    $type$: "Recipe";
    ownerId: string;
    trustLevel: string;
    domain: string;
    subjects: string[];
    keywords: string[];
    description: {
        $type$: string;
        type: string;
    };
    verifiableCredentials: {
        $type$: string;
        type: {
            type: string;
            issuer: string;
            issued: string;
            expires: {
                $type$: string;
                type: string;
            };
            claims: string;
            proof: {
                type: string;
                created: string;
                proofValue: string;
            };
        }[];
    };
    reputationScore: {
        $type$: string;
        type: string;
    };
    allowedIdentities: {
        $type$: string;
        type: string[];
    };
    blockedIdentities: {
        $type$: string;
        type: string[];
    };
    createdAt: string;
    updatedAt: string;
    expiresAt: {
        $type$: string;
        type: string;
    };
    accessCount: {
        $type$: string;
        type: string;
    };
    matchCount: {
        $type$: string;
        type: string;
    };
    version: string;
    status: string;
};
/**
 * Helper functions for Supply
 */
/**
 * Check if an identity can access this supply based on trust level
 */
export declare function canAccessSupply(supply: SupplyData, requesterId: SHA256IdHash<any>, requesterTrustLevel: TrustLevel): boolean;
/**
 * Check if supply is valid (not expired, active status)
 */
export declare function isSupplyValid(supply: SupplyData): boolean;
//# sourceMappingURL=Supply.d.ts.map
/**
 * Supply Recipe
 * Represents information/capabilities offered to the network with trust-based filtering
 * Based on the Assembly Design: Supply and Demand Infrastructure
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { SubjectData } from './Subject'
import type { KeywordData } from './Keyword'

/**
 * Trust levels control information flow across identity boundaries
 * - "me": Private, never propagates beyond self
 * - "high": Shared with trusted identities only
 * - "medium": Shared with verified identities
 * - "low": Public information, broadcasts widely
 */
export type TrustLevel = 'me' | 'high' | 'medium' | 'low'

/**
 * Verifiable Credential for trust/reputation
 */
export interface VerifiableCredential {
  type: string                                  // Type of credential (e.g., "Email", "Education")
  issuer: string                                // Identity hash of issuer
  issued: number                                // Timestamp when issued
  expires?: number                              // Optional expiration timestamp
  claims: Record<string, any>                   // Claims in the credential
  proof: {
    type: string                                // Proof type (e.g., "Ed25519Signature2020")
    created: number
    proofValue: string                          // Cryptographic proof
  }
}

/**
 * Supply data - what you're offering to the network
 */
export interface SupplyData {
  // Identity & Control
  ownerId: SHA256IdHash<any>                    // Identity offering this supply
  trustLevel: TrustLevel                        // Who can access this supply
  domain: string                                // Domain/category (e.g., "health", "tech")

  // Content Description
  subjects: SHA256IdHash<SubjectData>[]         // Subject hashes this supply relates to
  keywords: SHA256IdHash<KeywordData>[]         // Keyword hashes (denormalized for matching)
  description?: string                          // Human-readable description

  // Trust & Reputation
  verifiableCredentials?: VerifiableCredential[] // VCs proving trust/expertise
  reputationScore?: number                      // Calculated reputation (0-1)

  // Access Control
  allowedIdentities?: SHA256IdHash<any>[]       // Specific identities that can access (whitelist)
  blockedIdentities?: SHA256IdHash<any>[]       // Specific identities blocked (blacklist)

  // Temporal
  createdAt: Date                               // When this supply was created
  updatedAt: Date                               // Last update
  expiresAt?: Date                              // Optional expiration

  // Usage Tracking
  accessCount?: number                          // How many times accessed
  matchCount?: number                           // How many demand matches

  // Metadata
  version: number                               // Supply schema version
  status: 'active' | 'inactive' | 'expired'     // Current status
}

export const Supply = {
  $type$: 'Recipe' as const,
  ownerId: 'SHA256IdHash',
  trustLevel: 'string',
  domain: 'string',
  subjects: ['SHA256IdHash'],
  keywords: ['SHA256IdHash'],
  description: {
    $type$: 'optional',
    type: 'string'
  },
  verifiableCredentials: {
    $type$: 'optional',
    type: [{
      type: 'string',
      issuer: 'string',
      issued: 'number',
      expires: {
        $type$: 'optional',
        type: 'number'
      },
      claims: 'any',
      proof: {
        type: 'string',
        created: 'number',
        proofValue: 'string'
      }
    }]
  },
  reputationScore: {
    $type$: 'optional',
    type: 'number'
  },
  allowedIdentities: {
    $type$: 'optional',
    type: ['SHA256IdHash']
  },
  blockedIdentities: {
    $type$: 'optional',
    type: ['SHA256IdHash']
  },
  createdAt: 'Date',
  updatedAt: 'Date',
  expiresAt: {
    $type$: 'optional',
    type: 'Date'
  },
  accessCount: {
    $type$: 'optional',
    type: 'number'
  },
  matchCount: {
    $type$: 'optional',
    type: 'number'
  },
  version: 'number',
  status: 'string'
}

/**
 * Helper functions for Supply
 */

/**
 * Check if an identity can access this supply based on trust level
 */
export function canAccessSupply(
  supply: SupplyData,
  requesterId: SHA256IdHash<any>,
  requesterTrustLevel: TrustLevel
): boolean {
  // Check blocklist
  if (supply.blockedIdentities?.includes(requesterId)) {
    return false
  }

  // Check whitelist (if present, only whitelisted can access)
  if (supply.allowedIdentities && supply.allowedIdentities.length > 0) {
    return supply.allowedIdentities.includes(requesterId)
  }

  // Trust level hierarchy: me > high > medium > low
  const trustHierarchy: Record<TrustLevel, number> = {
    me: 4,
    high: 3,
    medium: 2,
    low: 1
  }

  // Requester must have equal or higher trust
  return trustHierarchy[requesterTrustLevel] >= trustHierarchy[supply.trustLevel]
}

/**
 * Check if supply is valid (not expired, active status)
 */
export function isSupplyValid(supply: SupplyData): boolean {
  if (supply.status !== 'active') {
    return false
  }

  if (supply.expiresAt && supply.expiresAt < new Date()) {
    return false
  }

  return true
}

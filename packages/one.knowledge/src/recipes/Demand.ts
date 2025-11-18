/**
 * Demand Recipe
 * Represents information/capabilities needed from the network
 * Based on the Assembly Design: Supply and Demand Infrastructure
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { KeywordData } from './Keyword'
import type { SubjectData } from './Subject'
import type { TrustLevel } from './Supply'

/**
 * Demand data - what you're looking for in the network
 */
export interface DemandData {
  // Identity
  requesterId: SHA256IdHash<any>                // Identity making the demand
  domain?: string                               // Preferred domain (e.g., "health", "tech")

  // What we're looking for
  keywords: SHA256IdHash<KeywordData>[]         // Keyword hashes we need
  subjects?: SHA256IdHash<SubjectData>[]        // Optional subject preferences
  query?: string                                // Natural language query

  // Trust Requirements
  trustRequired: TrustLevel                     // Minimum trust level of supply
  requireVerifiableCredentials?: boolean        // Must have VCs
  minReputationScore?: number                   // Minimum reputation (0-1)

  // Context
  purpose?: string                              // Why we need this (for logging/audit)
  urgency: 'low' | 'medium' | 'high' | 'critical'

  // Temporal
  createdAt: Date                               // When demand was created
  expiresAt?: Date                              // When demand expires
  lastMatchedAt?: Date                          // Last successful match

  // Results tracking
  matchCount?: number                           // How many supplies matched
  accessedSupplies?: SHA256IdHash<any>[]        // Supplies that satisfied this demand

  // Metadata
  version: number                               // Demand schema version
  status: 'active' | 'fulfilled' | 'expired'    // Current status
}

export const Demand = {
  $type$: 'Recipe' as const,
  requesterId: 'SHA256IdHash',
  domain: {
    $type$: 'optional',
    type: 'string'
  },
  keywords: ['SHA256IdHash'],
  subjects: {
    $type$: 'optional',
    type: ['SHA256IdHash']
  },
  query: {
    $type$: 'optional',
    type: 'string'
  },
  trustRequired: 'string',
  requireVerifiableCredentials: {
    $type$: 'optional',
    type: 'boolean'
  },
  minReputationScore: {
    $type$: 'optional',
    type: 'number'
  },
  purpose: {
    $type$: 'optional',
    type: 'string'
  },
  urgency: 'string',
  createdAt: 'Date',
  expiresAt: {
    $type$: 'optional',
    type: 'Date'
  },
  lastMatchedAt: {
    $type$: 'optional',
    type: 'Date'
  },
  matchCount: {
    $type$: 'optional',
    type: 'number'
  },
  accessedSupplies: {
    $type$: 'optional',
    type: ['SHA256IdHash']
  },
  version: 'number',
  status: 'string'
}

/**
 * Match score between a demand and supply
 */
export interface MatchResult {
  supplyId: SHA256IdHash<any>
  score: number                                 // 0-1 match score
  keywordMatches: number                        // How many keywords matched
  subjectMatches: number                        // How many subjects matched
  trustMet: boolean                             // Does supply meet trust requirements
  reputationMet: boolean                        // Does supply meet reputation requirements
}

/**
 * Calculate match score between demand and supply
 */
export function calculateMatchScore(
  demand: DemandData,
  supply: any // SupplyData (avoiding circular import)
): MatchResult {
  let score = 0
  let keywordMatches = 0
  let subjectMatches = 0

  // Count keyword matches
  const demandKeywords = new Set(demand.keywords)
  for (const keyword of supply.keywords) {
    if (demandKeywords.has(keyword)) {
      keywordMatches++
    }
  }

  // Keyword match score (weighted heavily)
  const keywordScore = demand.keywords.length > 0
    ? keywordMatches / demand.keywords.length
    : 0
  score += keywordScore * 0.7

  // Count subject matches if demand has subjects
  if (demand.subjects && demand.subjects.length > 0) {
    const demandSubjects = new Set(demand.subjects)
    for (const subject of supply.subjects) {
      if (demandSubjects.has(subject)) {
        subjectMatches++
      }
    }

    const subjectScore = subjectMatches / demand.subjects.length
    score += subjectScore * 0.3
  } else {
    // If no subject preference, keyword score is the full score
    score = keywordScore
  }

  // Check trust requirements
  const trustHierarchy: Record<TrustLevel, number> = {
    me: 4,
    high: 3,
    medium: 2,
    low: 1
  }
  const trustMet = trustHierarchy[supply.trustLevel as TrustLevel] >= trustHierarchy[demand.trustRequired]

  // Check reputation requirements
  const reputationMet = !demand.minReputationScore ||
    (supply.reputationScore && supply.reputationScore >= demand.minReputationScore)

  // Check VC requirements
  const credentialsMet = !demand.requireVerifiableCredentials ||
    (supply.verifiableCredentials && supply.verifiableCredentials.length > 0)

  // Penalize score if requirements not met
  if (!trustMet) score *= 0.5
  if (!reputationMet) score *= 0.8
  if (!credentialsMet) score *= 0.9

  return {
    supplyId: supply.id,
    score: Math.min(1, score),
    keywordMatches,
    subjectMatches,
    trustMet: trustMet && reputationMet && credentialsMet,
    reputationMet
  }
}

/**
 * Check if demand is still valid
 */
export function isDemandValid(demand: DemandData): boolean {
  if (demand.status !== 'active') {
    return false
  }

  if (demand.expiresAt && demand.expiresAt < new Date()) {
    return false
  }

  return true
}

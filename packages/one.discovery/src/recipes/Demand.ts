/**
 * Demand Recipe
 * Represents a request or need for specific knowledge/data objects
 * Properties act as filters for matching with Supply objects
 */

import { Recipe } from '@refinio/one.core/lib/recipes'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Person } from '@refinio/one.core/lib/recipes'

export type FilterOperator = 'equals' | 'contains' | 'startsWith' | 'endsWith' | 
                             'greaterThan' | 'lessThan' | 'between' | 'in' | 
                             'regex' | 'exists' | 'notExists'

export interface PropertyFilter {
  path: string                                    // Property path (e.g., "profile.firstName")
  operator: FilterOperator
  value: any                                      // Expected value(s)
  weight?: number                                 // Importance of this filter (0-1)
  required?: boolean                              // Must match for overall match
}

export interface DemandData {
  // Identity
  id: string                                      // Unique demand identifier
  title: string                                   // Human-readable demand title
  description?: string                            // Detailed description of what's needed
  
  // What is being demanded
  targetType: string                              // Recipe type (e.g., "Subject", "Profile", "Summary")
  filters: PropertyFilter[]                       // Filters that Supply must match
  
  // Semantic filters (for knowledge objects)
  semanticQuery?: {
    keywords?: string[]                           // Keywords that should be present
    topics?: string[]                             // Topics of interest
    minRelevance?: number                         // Minimum relevance score
    timeRange?: {
      start?: Date
      end?: Date
    }
    languages?: string[]                          // Acceptable languages
    abstractionLevel?: 'concrete' | 'conceptual' | 'abstract'
  }
  
  // Demand metadata
  demander: SHA256IdHash<Person>                  // Who is demanding
  priority: 'low' | 'medium' | 'high' | 'urgent'
  
  // Temporal constraints
  createdAt: Date
  expiresAt?: Date                               // When this demand expires
  fulfilled?: Date                               // When demand was fulfilled
  
  // Matching preferences
  matchingStrategy: 'exact' | 'fuzzy' | 'semantic'  // How to match
  minMatchScore?: number                         // Minimum score to consider a match (0-1)
  maxResults?: number                            // Maximum number of supplies wanted
  
  // Federation settings
  scope: 'local' | 'trusted' | 'public'         // Where to look for supplies
  allowPartialMatches: boolean                   // Accept partial matches
  autoAccept: boolean                           // Automatically accept matching supplies
  
  // Response tracking
  matchedSupplies: Array<{
    supplyId: SHA256IdHash<any>
    matchScore: number
    matchedAt: Date
    accepted: boolean
  }>
  
  // Demand lifecycle
  status: 'active' | 'fulfilled' | 'expired' | 'cancelled'
  
  // Optional constraints
  constraints?: {
    maxCost?: number                            // If supplies have costs
    requiredTrust?: number                      // Minimum trust level (0-1)
    geoLocation?: {                             // Geographic constraints
      lat: number
      lon: number
      radiusKm: number
    }
  }
  
  // Callback/notification settings
  notificationSettings?: {
    onMatch: 'immediate' | 'batch' | 'none'
    batchInterval?: number                      // ms between batch notifications
    webhookUrl?: string                         // For server-side integration
  }
}

export const Demand = Recipe<DemandData>('Demand', {
  $type$: 'recipe',
  id: 'string',
  title: 'string',
  description: {
    $type$: 'optional',
    type: 'string'
  },
  targetType: 'string',
  filters: [{
    path: 'string',
    operator: 'string',
    value: 'any',
    weight: {
      $type$: 'optional',
      type: 'number'
    },
    required: {
      $type$: 'optional',
      type: 'boolean'
    }
  }],
  semanticQuery: {
    $type$: 'optional',
    type: {
      keywords: {
        $type$: 'optional',
        type: ['string']
      },
      topics: {
        $type$: 'optional',
        type: ['string']
      },
      minRelevance: {
        $type$: 'optional',
        type: 'number'
      },
      timeRange: {
        $type$: 'optional',
        type: {
          start: {
            $type$: 'optional',
            type: 'Date'
          },
          end: {
            $type$: 'optional',
            type: 'Date'
          }
        }
      },
      languages: {
        $type$: 'optional',
        type: ['string']
      },
      abstractionLevel: {
        $type$: 'optional',
        type: 'string'
      }
    }
  },
  demander: 'SHA256IdHash',
  priority: 'string',
  createdAt: 'Date',
  expiresAt: {
    $type$: 'optional',
    type: 'Date'
  },
  fulfilled: {
    $type$: 'optional',
    type: 'Date'
  },
  matchingStrategy: 'string',
  minMatchScore: {
    $type$: 'optional',
    type: 'number'
  },
  maxResults: {
    $type$: 'optional',
    type: 'number'
  },
  scope: 'string',
  allowPartialMatches: 'boolean',
  autoAccept: 'boolean',
  matchedSupplies: [{
    supplyId: 'SHA256IdHash',
    matchScore: 'number',
    matchedAt: 'Date',
    accepted: 'boolean'
  }],
  status: 'string',
  constraints: {
    $type$: 'optional',
    type: {
      maxCost: {
        $type$: 'optional',
        type: 'number'
      },
      requiredTrust: {
        $type$: 'optional',
        type: 'number'
      },
      geoLocation: {
        $type$: 'optional',
        type: {
          lat: 'number',
          lon: 'number',
          radiusKm: 'number'
        }
      }
    }
  },
  notificationSettings: {
    $type$: 'optional',
    type: {
      onMatch: 'string',
      batchInterval: {
        $type$: 'optional',
        type: 'number'
      },
      webhookUrl: {
        $type$: 'optional',
        type: 'string'
      }
    }
  }
})

/**
 * Example Demands:
 * 
 * 1. "I need Profiles with firstName='Peter'"
 * 2. "Looking for Subjects about 'machine learning' from last week"
 * 3. "Want Summaries with high relevance about 'project roadmap'"
 * 4. "Need Assembly objects with complexity > 10"
 * 5. "Seeking Keywords in German language about 'technology'"
 */
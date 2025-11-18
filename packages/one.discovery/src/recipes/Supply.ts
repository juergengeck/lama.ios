/**
 * Supply Recipe
 * Represents an offer or availability of specific knowledge/data objects
 * Properties define what is being supplied and under what conditions
 */

import { Recipe } from '@refinio/one.core/lib/recipes'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import type { Person } from '@refinio/one.core/lib/recipes'

export interface SupplyData {
  // Identity
  id: string                                      // Unique supply identifier
  title: string                                   // Human-readable supply title
  description?: string                            // Detailed description of what's offered
  
  // What is being supplied
  targetType: string                              // Recipe type being supplied
  targetId?: SHA256IdHash<any>                   // Specific object if supplying one item
  targetIds?: SHA256IdHash<any>[]                // Multiple specific objects
  
  // Object properties (what the supply contains)
  properties: Record<string, any>                 // Actual properties of supplied object(s)
  
  // Metadata about the supply
  metadata: {
    count?: number                                // Number of objects available
    totalSize?: number                           // Total size in bytes
    quality?: 'draft' | 'reviewed' | 'verified'  // Quality indicator
    completeness?: number                        // How complete is the data (0-1)
    freshness?: 'realtime' | 'recent' | 'historical'
  }
  
  // For knowledge objects specifically
  knowledgeMetadata?: {
    subjects?: string[]                          // Subject titles included
    keywords?: string[]                          // Keywords covered
    languages?: string[]                         // Languages available
    timeRange?: {
      start: Date
      end: Date
    }
    relevanceScores?: Record<string, number>    // Topic -> relevance mapping
    complexityLevel?: number                    // Average complexity (0-1)
    abstractionLevel?: 'concrete' | 'conceptual' | 'abstract'
  }
  
  // Supply metadata
  supplier: SHA256IdHash<Person>                 // Who is supplying
  
  // Temporal information
  createdAt: Date
  updatedAt: Date
  availableUntil?: Date                         // When supply expires
  
  // Access control
  visibility: 'private' | 'trusted' | 'public'  // Who can see this supply
  accessRules?: {
    requiresPermission: boolean
    requiresTrust?: number                       // Minimum trust level (0-1)
    allowedDemanders?: SHA256IdHash<Person>[]   // Whitelist of demanders
    blockedDemanders?: SHA256IdHash<Person>[]   // Blacklist of demanders
  }
  
  // Supply conditions
  conditions?: {
    cost?: number                                // If there's a cost
    license?: string                            // License terms
    attribution?: string                        // Required attribution
    usageRestrictions?: string[]               // How it can be used
    maxConsumers?: number                       // Max number of demanders
  }
  
  // Federation settings
  federationPolicy: {
    allowCrossPlatform: boolean                 // Can be shared across platforms
    allowReplication: boolean                   // Can be replicated
    allowDerivatives: boolean                   // Can be used to create derivatives
    allowAggregation: boolean                   // Can be aggregated with other data
  }
  
  // Match tracking
  matchedDemands: Array<{
    demandId: SHA256IdHash<any>
    matchScore: number
    matchedAt: Date
    delivered: boolean
    feedback?: 'positive' | 'negative' | 'neutral'
  }>
  
  // Supply lifecycle
  status: 'available' | 'reserved' | 'depleted' | 'withdrawn'
  remainingQuantity?: number                    // For limited supplies
  
  // Performance metrics
  metrics?: {
    timesMatched: number
    timesDelivered: number
    averageMatchScore: number
    averageFeedback: number                     // 1-5 rating
  }
  
  // Dynamic updates
  updateStrategy?: 'static' | 'periodic' | 'realtime'
  updateFrequency?: number                      // ms between updates
  lastSync?: Date
}

export const Supply = Recipe<SupplyData>('Supply', {
  $type$: 'recipe',
  id: 'string',
  title: 'string',
  description: {
    $type$: 'optional',
    type: 'string'
  },
  targetType: 'string',
  targetId: {
    $type$: 'optional',
    type: 'SHA256IdHash'
  },
  targetIds: {
    $type$: 'optional',
    type: ['SHA256IdHash']
  },
  properties: 'object',
  metadata: {
    count: {
      $type$: 'optional',
      type: 'number'
    },
    totalSize: {
      $type$: 'optional',
      type: 'number'
    },
    quality: {
      $type$: 'optional',
      type: 'string'
    },
    completeness: {
      $type$: 'optional',
      type: 'number'
    },
    freshness: {
      $type$: 'optional',
      type: 'string'
    }
  },
  knowledgeMetadata: {
    $type$: 'optional',
    type: {
      subjects: {
        $type$: 'optional',
        type: ['string']
      },
      keywords: {
        $type$: 'optional',
        type: ['string']
      },
      languages: {
        $type$: 'optional',
        type: ['string']
      },
      timeRange: {
        $type$: 'optional',
        type: {
          start: 'Date',
          end: 'Date'
        }
      },
      relevanceScores: {
        $type$: 'optional',
        type: 'object'
      },
      complexityLevel: {
        $type$: 'optional',
        type: 'number'
      },
      abstractionLevel: {
        $type$: 'optional',
        type: 'string'
      }
    }
  },
  supplier: 'SHA256IdHash',
  createdAt: 'Date',
  updatedAt: 'Date',
  availableUntil: {
    $type$: 'optional',
    type: 'Date'
  },
  visibility: 'string',
  accessRules: {
    $type$: 'optional',
    type: {
      requiresPermission: 'boolean',
      requiresTrust: {
        $type$: 'optional',
        type: 'number'
      },
      allowedDemanders: {
        $type$: 'optional',
        type: ['SHA256IdHash']
      },
      blockedDemanders: {
        $type$: 'optional',
        type: ['SHA256IdHash']
      }
    }
  },
  conditions: {
    $type$: 'optional',
    type: {
      cost: {
        $type$: 'optional',
        type: 'number'
      },
      license: {
        $type$: 'optional',
        type: 'string'
      },
      attribution: {
        $type$: 'optional',
        type: 'string'
      },
      usageRestrictions: {
        $type$: 'optional',
        type: ['string']
      },
      maxConsumers: {
        $type$: 'optional',
        type: 'number'
      }
    }
  },
  federationPolicy: {
    allowCrossPlatform: 'boolean',
    allowReplication: 'boolean',
    allowDerivatives: 'boolean',
    allowAggregation: 'boolean'
  },
  matchedDemands: [{
    demandId: 'SHA256IdHash',
    matchScore: 'number',
    matchedAt: 'Date',
    delivered: 'boolean',
    feedback: {
      $type$: 'optional',
      type: 'string'
    }
  }],
  status: 'string',
  remainingQuantity: {
    $type$: 'optional',
    type: 'number'
  },
  metrics: {
    $type$: 'optional',
    type: {
      timesMatched: 'number',
      timesDelivered: 'number',
      averageMatchScore: 'number',
      averageFeedback: 'number'
    }
  },
  updateStrategy: {
    $type$: 'optional',
    type: 'string'
  },
  updateFrequency: {
    $type$: 'optional',
    type: 'number'
  },
  lastSync: {
    $type$: 'optional',
    type: 'Date'
  }
})

/**
 * Example Supplies:
 * 
 * 1. "Profile: John Doe, Software Engineer" 
 *    - properties: { firstName: "John", lastName: "Doe", profession: "Software Engineer" }
 * 
 * 2. "100 Subjects about Machine Learning"
 *    - targetType: "Subject"
 *    - metadata.count: 100
 *    - knowledgeMetadata.keywords: ["ml", "ai", "neural networks"]
 * 
 * 3. "Real-time Assembly updates from IoT sensors"
 *    - updateStrategy: "realtime"
 *    - federationPolicy.allowCrossPlatform: true
 * 
 * 4. "Historical Summaries from Project Alpha"
 *    - timeRange: { start: "2024-01-01", end: "2024-12-31" }
 *    - visibility: "trusted"
 */
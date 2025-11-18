/**
 * Assembly Recipe
 * Based on Assembly Theory - objects are defined by their construction history
 * The assembly index represents the complexity and history of knowledge construction
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { VersionedObjectResult } from '@refinio/one.core/lib/storage-versioned-objects.js'

export interface AssemblyStep {
  // What was assembled
  type: 'subject' | 'keyword' | 'summary' | 'connection' | 'insight'
  targetId: SHA256IdHash<any>                    // ID of the assembled object
  
  // Assembly context
  sourceIds: SHA256IdHash<any>[]                 // What it was assembled from
  operation: 'extract' | 'merge' | 'derive' | 'infer' | 'synthesize'
  
  // When and how
  timestamp: Date
  agentId: SHA256IdHash<any>                    // Who/what performed assembly (human or AI)
  method: string                                 // Method/algorithm used
  
  // Assembly metrics
  complexity: number                             // Assembly complexity score
  confidence: number                            // Confidence in this assembly step
  
  // Provenance
  evidence: Array<{
    type: 'message' | 'pattern' | 'frequency' | 'correlation'
    reference: string
    weight: number
  }>
}

export interface AssemblyData {
  // Identity through history
  assemblyId: string                              // Unique assembly identifier
  
  // The construction history (core of Assembly Theory)
  steps: AssemblyStep[]                          // Ordered sequence of assembly steps
  
  // Current state (result of assembly process)
  currentState: {
    subjectIds: SHA256IdHash<any>[]
    keywordIds: SHA256IdHash<any>[]
    summaryIds: SHA256IdHash<any>[]
    
    // Emergent properties from assembly
    knowledgeGraph: {
      nodes: Array<{
        id: SHA256IdHash<any>
        type: 'subject' | 'keyword' | 'concept'
        label: string
        weight: number
      }>
      edges: Array<{
        source: SHA256IdHash<any>
        target: SHA256IdHash<any>
        relationship: string
        strength: number
      }>
    }
    
    // Semantic clusters that emerged
    clusters: Array<{
      id: string
      label: string
      memberIds: SHA256IdHash<any>[]
      coherence: number                          // How well cluster holds together
    }>
  }
  
  // Assembly metrics
  totalComplexity: number                        // Sum of all step complexities
  assemblyDepth: number                         // Maximum dependency depth
  redundancy: number                             // Information redundancy measure
  emergence: number                              // Measure of emergent properties
  
  // Temporal evolution
  createdAt: Date
  lastAssembled: Date
  assemblyCount: number                          // Number of assembly operations
  
  // Assembly metadata
  version: number                                // Assembly schema version
  algorithms: string[]                           // Algorithms used in assembly
  
  // Predictive elements
  predictions?: {
    nextLikelySubjects: Array<{
      title: string
      probability: number
    }>
    expectedComplexityGrowth: number
    saturationPoint: number                      // When assembly reaches diminishing returns
  }

  // Supply/Demand Market Integration
  supplyId?: SHA256IdHash<any>                   // Supply object if this assembly offers something
  demandIds?: SHA256IdHash<any>[]                // Demands this assembly is seeking
  storyRef?: string                              // Reference to Story (memoized result) if applicable
}

export const Assembly = {
  $type$: 'Recipe' as const,
  assemblyId: 'string',
  steps: [{
    type: 'string',
    targetId: 'SHA256IdHash',
    sourceIds: ['SHA256IdHash'],
    operation: 'string',
    timestamp: 'Date',
    agentId: 'SHA256IdHash',
    method: 'string',
    complexity: 'number',
    confidence: 'number',
    evidence: [{
      type: 'string',
      reference: 'string',
      weight: 'number'
    }]
  }],
  currentState: {
    subjectIds: ['SHA256IdHash'],
    keywordIds: ['SHA256IdHash'],
    summaryIds: ['SHA256IdHash'],
    knowledgeGraph: {
      nodes: [{
        id: 'SHA256IdHash',
        type: 'string',
        label: 'string',
        weight: 'number'
      }],
      edges: [{
        source: 'SHA256IdHash',
        target: 'SHA256IdHash',
        relationship: 'string',
        strength: 'number'
      }]
    },
    clusters: [{
      id: 'string',
      label: 'string',
      memberIds: ['SHA256IdHash'],
      coherence: 'number'
    }]
  },
  totalComplexity: 'number',
  assemblyDepth: 'number',
  redundancy: 'number',
  emergence: 'number',
  createdAt: 'Date',
  lastAssembled: 'Date',
  assemblyCount: 'number',
  version: 'number',
  algorithms: ['string'],
  predictions: {
    $type$: 'optional',
    type: {
      nextLikelySubjects: [{
        title: 'string',
        probability: 'number'
      }],
      expectedComplexityGrowth: 'number',
      saturationPoint: 'number'
    }
  },
  supplyId: {
    $type$: 'optional',
    type: 'SHA256IdHash'
  },
  demandIds: {
    $type$: 'optional',
    type: ['SHA256IdHash']
  },
  storyRef: {
    $type$: 'optional',
    type: 'string'
  }
}

/**
 * Assembly Theory Principles:
 * 
 * 1. Objects are defined by their construction history
 * 2. Complexity emerges from assembly steps
 * 3. The assembly index measures both complexity and history
 * 4. Higher assembly index = more steps required to construct
 * 5. Knowledge accumulates through assembly operations
 * 
 * In our context:
 * - Each conversation adds assembly steps
 * - Subjects emerge from assembled messages
 * - Keywords are assembled from text patterns
 * - The Assembly tracks HOW knowledge was constructed
 * - This history is as important as the current state
 */
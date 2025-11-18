/**
 * Summary Recipe
 * Represents condensed knowledge extracted from Topics and Subjects
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { Subject } from './Subject'

export interface SummaryData {
  // Core content
  title: string                                   // Summary title
  content: string                                 // The actual summary text
  abstractLevel: 'concrete' | 'conceptual' | 'abstract'  // Level of abstraction
  
  // Source references
  sourceTopicIds: SHA256IdHash<any>[]            // Topics summarized
  sourceSubjectIds: SHA256IdHash<any>[]      // Subjects covered
  messageCount: number                           // Number of messages summarized
  
  // Temporal scope
  periodStart: Date                              // Start of summarized period
  periodEnd: Date                                // End of summarized period
  
  // Summary metadata
  type: 'chronological' | 'thematic' | 'analytical' | 'extractive' | 'abstractive'
  length: 'brief' | 'standard' | 'detailed'
  audience: 'self' | 'team' | 'public'          // Intended audience
  
  // Quality metrics
  completeness: number                           // How complete is the summary (0-1)
  coherence: number                              // How coherent/readable (0-1)
  informativeness: number                        // Information density (0-1)
  
  // Key insights
  keyPoints: string[]                           // Bullet points of key information
  conclusions?: string[]                         // Derived conclusions
  questions?: string[]                          // Open questions identified
  
  // Relationships
  parentSummaryId?: SHA256IdHash<any>       // Parent summary if hierarchical
  childSummaryIds: SHA256IdHash<any>[]      // More detailed child summaries
  
  // Generation metadata
  generatedAt: Date
  generatedBy: SHA256IdHash<any>                // Agent that created summary
  method: 'manual' | 'ai-generated' | 'hybrid'
  modelUsed?: string                            // If AI-generated, which model
  
  // Versioning
  version: number
  previousVersionId?: SHA256IdHash<any>
  changeNotes?: string
}

export const Summary = {
  $type$: 'Recipe' as const,
  title: 'string',
  content: 'string',
  abstractLevel: 'string',
  sourceTopicIds: ['SHA256IdHash'],
  sourceSubjectIds: ['SHA256IdHash'],
  messageCount: 'number',
  periodStart: 'Date',
  periodEnd: 'Date',
  type: 'string',
  length: 'string',
  audience: 'string',
  completeness: 'number',
  coherence: 'number',
  informativeness: 'number',
  keyPoints: ['string'],
  conclusions: {
    $type$: 'optional',
    type: ['string']
  },
  questions: {
    $type$: 'optional',
    type: ['string']
  },
  parentSummaryId: {
    $type$: 'optional',
    type: 'SHA256IdHash'
  },
  childSummaryIds: ['SHA256IdHash'],
  generatedAt: 'Date',
  generatedBy: 'SHA256IdHash',
  method: 'string',
  modelUsed: {
    $type$: 'optional',
    type: 'string'
  },
  version: 'number',
  previousVersionId: {
    $type$: 'optional',
    type: 'SHA256IdHash'
  },
  changeNotes: {
    $type$: 'optional',
    type: 'string'
  }
}
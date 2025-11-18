/**
 * Subject Recipe
 * Represents a coherent topic or theme extracted from conversations
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'

export interface SubjectData {
  // Core fields
  title: string                                    // Human-readable subject title
  description: string                              // Brief description of the subject

  // Relationships
  topicIds: SHA256IdHash<any>[]                   // Topics this subject appears in
  parentSubjectId?: SHA256IdHash<any>             // Parent subject for hierarchical organization
  childSubjectIds: SHA256IdHash<any>[]            // Child subjects
  
  // Temporal data
  firstMentioned: Date                            // When this subject first appeared
  lastMentioned: Date                             // Most recent mention
  
  // Metrics
  mentionCount: number                            // How often this subject appears
  relevanceScore: number                          // Calculated relevance (0-1)
  
  // Extracted context
  contextSnippets: Array<{
    topicId: SHA256IdHash<any>
    messageId: string
    snippet: string
    timestamp: Date
  }>
  
  // AI-generated insights
  aiInsights?: {
    category: string                             // Category classification
    sentiment: 'positive' | 'negative' | 'neutral' | 'mixed'
    importance: 'high' | 'medium' | 'low'
    suggestedActions?: string[]
  }
}

export const Subject = {
  $type$: 'Recipe' as const,
  title: 'string',
  description: 'string',
  topicIds: ['SHA256IdHash'],
  parentSubjectId: {
    $type$: 'optional',
    type: 'SHA256IdHash'
  },
  childSubjectIds: ['SHA256IdHash'],
  firstMentioned: 'Date',
  lastMentioned: 'Date',
  mentionCount: 'number',
  relevanceScore: 'number',
  contextSnippets: [{
    topicId: 'SHA256IdHash',
    messageId: 'string',
    snippet: 'string',
    timestamp: 'Date'
  }],
  aiInsights: {
    $type$: 'optional',
    type: {
      category: 'string',
      sentiment: 'string',
      importance: 'string',
      suggestedActions: {
        $type$: 'optional',
        type: ['string']
      }
    }
  }
}
/**
 * Keyword Recipe
 * Represents extracted keywords and tags from conversations
 */

import type { Recipe } from '@refinio/one.core/lib/recipes.js'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js'
import type { Subject } from './Subject'

export interface KeywordData {
  // Core fields
  keyword: string                                  // The keyword/tag itself
  normalizedForm: string                          // Normalized/stemmed version
  
  // Classification
  type: 'entity' | 'concept' | 'action' | 'attribute' | 'other'
  category?: string                               // Domain-specific category
  
  // Relationships
  subjectIds: SHA256IdHash<any>[]            // Subjects this keyword relates to
  relatedKeywordIds: SHA256IdHash<any>[]     // Related keywords
  synonymIds: SHA256IdHash<any>[]            // Synonymous keywords
  
  // Usage statistics
  frequency: number                               // Total occurrences
  tfidf?: number                                 // TF-IDF score for importance
  
  // Context
  contexts: Array<{
    topicId: SHA256IdHash<any>
    messageId: string
    position: number                             // Position in message
    surroundingText: string                      // Context around keyword
  }>
  
  // Metadata
  language: string                               // Language code (e.g., 'en', 'de')
  extractedAt: Date                              // When this keyword was extracted
  lastUpdated: Date                              // Last update time
  
  // AI enrichment
  embeddings?: number[]                          // Vector embeddings for semantic search
  definition?: string                            // AI-generated definition
  wikipediaUrl?: string                          // Link to Wikipedia if applicable
}

export const Keyword = {
  $type$: 'Recipe' as const,
  keyword: 'string',
  normalizedForm: 'string',
  type: 'string',
  category: {
    $type$: 'optional',
    type: 'string'
  },
  subjectIds: ['SHA256IdHash'],
  relatedKeywordIds: ['SHA256IdHash'],
  synonymIds: ['SHA256IdHash'],
  frequency: 'number',
  tfidf: {
    $type$: 'optional',
    type: 'number'
  },
  contexts: [{
    topicId: 'SHA256IdHash',
    messageId: 'string',
    position: 'number',
    surroundingText: 'string'
  }],
  language: 'string',
  extractedAt: 'Date',
  lastUpdated: 'Date',
  embeddings: {
    $type$: 'optional',
    type: ['number']
  },
  definition: {
    $type$: 'optional',
    type: 'string'
  },
  wikipediaUrl: {
    $type$: 'optional',
    type: 'string'
  }
}
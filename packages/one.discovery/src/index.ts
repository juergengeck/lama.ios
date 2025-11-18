/**
 * @refinio/one.discovery
 * Discovery System for Dynamic Supply-Demand Matching
 * 
 * Implements a federated marketplace for knowledge and data exchange
 */

// Core recipes
export { 
  Demand, 
  type DemandData, 
  type PropertyFilter, 
  type FilterOperator 
} from './recipes/Demand'

export { 
  Supply, 
  type SupplyData 
} from './recipes/Supply'

// Discovery model
export { 
  Discovery, 
  type MatchResult, 
  type DiscoveryFlow 
} from './models/Discovery'

/**
 * Discovery System
 * 
 * This package provides a dynamic matching system for supply and demand of knowledge objects.
 * It operates independently from knowledge assembly, enabling marketplace-like discovery across platforms.
 * 
 * Key Concepts:
 * 
 * 1. **Demand** - Requests for specific knowledge/data with property filters
 * 2. **Supply** - Offers of available knowledge/data with properties
 * 3. **Discovery** - The matching engine that connects demands with supplies
 * 4. **Flows** - Orchestrated discovery workflows for complex matching scenarios
 * 
 * Features:
 * 
 * - Property-based filtering with multiple operators
 * - Semantic matching for knowledge objects
 * - Federation policies for cross-platform sharing
 * - Dynamic discovery flows
 * - Match scoring and confidence calculation
 * - Access control and visibility rules
 * 
 * Usage:
 * 
 * ```typescript
 * import { Discovery } from '@refinio/one.discovery'
 * 
 * const discovery = new Discovery()
 * await discovery.init()
 * 
 * // Create a demand
 * const demand = await discovery.createDemand({
 *   title: 'Looking for ML tutorials',
 *   targetType: 'Subject',
 *   filters: [
 *     { path: 'keywords', operator: 'contains', value: 'machine learning' },
 *     { path: 'language', operator: 'equals', value: 'en' }
 *   ],
 *   autoAccept: true
 * })
 * 
 * // Create a supply
 * const supply = await discovery.createSupply({
 *   title: 'ML Course Materials',
 *   targetType: 'Subject',
 *   properties: {
 *     keywords: ['machine learning', 'neural networks'],
 *     language: 'en'
 *   },
 *   visibility: 'public'
 * })
 * 
 * // Listen for matches
 * discovery.onMatchFound.listen(match => {
 *   console.log('Match found:', match.matchScore)
 * })
 * ```
 * 
 * Platform Integration:
 * 
 * - **Mobile (lama)** - Lightweight demand creation and supply browsing
 * - **Desktop (electron)** - Full discovery interface with flows
 * - **Server (replicant)** - Background matching and flow execution
 * - **Web (one.leute)** - Marketplace UI for supply/demand management
 * 
 * The Discovery system enables dynamic knowledge exchange without requiring 
 * direct knowledge of where the data resides, creating a true federated marketplace.
 */

// Utility functions
export function createDemandFilter(
  path: string,
  operator: FilterOperator,
  value: any,
  options?: { weight?: number; required?: boolean }
): PropertyFilter {
  return {
    path,
    operator,
    value,
    weight: options?.weight,
    required: options?.required
  }
}

export function createSemanticQuery(params: {
  keywords?: string[]
  topics?: string[]
  minRelevance?: number
  languages?: string[]
}) {
  return {
    keywords: params.keywords,
    topics: params.topics,
    minRelevance: params.minRelevance,
    languages: params.languages
  }
}

// Export type utilities
export type DiscoveryRecipe = Demand | Supply
export type DiscoveryObject = DemandData | SupplyData
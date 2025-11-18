/**
 * Discovery Model
 * Implements supply-demand matching for federated knowledge sharing
 * Enables dynamic discovery and exchange of knowledge objects across platforms
 */

import { StateMachine } from '@refinio/one.core/lib/models/StateMachine'
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks'
import { OEvent } from '@refinio/one.models/lib/misc/OEvent'

import { Demand, type DemandData, type PropertyFilter } from '../recipes/Demand'
import { Supply, type SupplyData } from '../recipes/Supply'

export interface MatchResult {
  demandId: string
  supplyId: string
  matchScore: number                              // 0-1, how well they match
  matchedFilters: PropertyFilter[]               // Which filters matched
  unmatchedFilters: PropertyFilter[]             // Which filters didn't match
  matchType: 'exact' | 'partial' | 'semantic'
  confidence: number                             // Confidence in the match
  explanation: string                           // Human-readable explanation
}

export interface DiscoveryFlow {
  id: string
  name: string
  description: string
  
  // Flow stages
  stages: Array<{
    name: string
    trigger: 'demand' | 'supply' | 'schedule' | 'event'
    condition?: string                          // JS expression to evaluate
    action: 'match' | 'filter' | 'transform' | 'aggregate' | 'notify'
    parameters: Record<string, any>
  }>
  
  // Flow state
  currentStage: number
  status: 'idle' | 'running' | 'completed' | 'failed'
  startedAt?: Date
  completedAt?: Date
  
  // Results
  results: Array<{
    stageIndex: number
    output: any
    timestamp: Date
  }>
}

export class Discovery extends StateMachine<'Idle' | 'Scanning' | 'Matching' | 'Negotiating' | 'Transferring' | 'Complete' | 'Error'> {
  // Registries
  private demands: Map<string, Demand> = new Map()
  private supplies: Map<string, Supply> = new Map()
  private matches: Map<string, MatchResult[]> = new Map()
  private flows: Map<string, DiscoveryFlow> = new Map()
  
  // Active operations
  private activeTransfers: Map<string, any> = new Map()
  
  // Events
  public readonly onDemandCreated = new OEvent<(demand: Demand) => void>()
  public readonly onSupplyCreated = new OEvent<(supply: Supply) => void>()
  public readonly onMatchFound = new OEvent<(match: MatchResult) => void>()
  public readonly onTransferComplete = new OEvent<(demandId: string, supplyId: string, data: any) => void>()
  public readonly onFlowComplete = new OEvent<(flow: DiscoveryFlow) => void>()
  
  constructor() {
    super('Idle', ['Idle', 'Scanning', 'Matching', 'Negotiating', 'Transferring', 'Complete', 'Error'])
  }
  
  async init(): Promise<void> {
    try {
      // Start discovery service
      await this.startDiscoveryService()
      
      // Load existing demands and supplies
      await this.loadExistingDemandsAndSupplies()
      
      // Start background matching
      this.startBackgroundMatching()
      
      await this.transitionTo('Idle')
    } catch (error) {
      console.error('[Discovery] Initialization failed:', error)
      await this.transitionTo('Error')
      throw error
    }
  }
  
  /**
   * Create a new demand
   */
  async createDemand(data: Partial<DemandData>): Promise<Demand> {
    const demandData: DemandData = {
      id: this.generateId(),
      title: data.title || 'Untitled Demand',
      targetType: data.targetType!,
      filters: data.filters || [],
      demander: data.demander!,
      priority: data.priority || 'medium',
      createdAt: new Date(),
      matchingStrategy: data.matchingStrategy || 'fuzzy',
      scope: data.scope || 'trusted',
      allowPartialMatches: data.allowPartialMatches ?? true,
      autoAccept: data.autoAccept ?? false,
      matchedSupplies: [],
      status: 'active',
      ...data
    }
    
    const demand = await Demand.create(demandData)
    this.demands.set(demand.id, demand)
    
    // Trigger immediate matching
    await this.matchDemand(demand)
    
    this.onDemandCreated.emit(demand)
    return demand
  }
  
  /**
   * Create a new supply
   */
  async createSupply(data: Partial<SupplyData>): Promise<Supply> {
    const supplyData: SupplyData = {
      id: this.generateId(),
      title: data.title || 'Untitled Supply',
      targetType: data.targetType!,
      properties: data.properties || {},
      metadata: data.metadata || {},
      supplier: data.supplier!,
      createdAt: new Date(),
      updatedAt: new Date(),
      visibility: data.visibility || 'trusted',
      federationPolicy: data.federationPolicy || {
        allowCrossPlatform: true,
        allowReplication: true,
        allowDerivatives: false,
        allowAggregation: true
      },
      matchedDemands: [],
      status: 'available',
      ...data
    }
    
    const supply = await Supply.create(supplyData)
    this.supplies.set(supply.id, supply)
    
    // Trigger immediate matching
    await this.matchSupply(supply)
    
    this.onSupplyCreated.emit(supply)
    return supply
  }
  
  /**
   * Match a demand against all available supplies
   */
  private async matchDemand(demand: Demand): Promise<MatchResult[]> {
    await this.transitionTo('Matching')
    
    const matches: MatchResult[] = []
    
    for (const [supplyId, supply] of this.supplies) {
      // Check type compatibility
      if (supply.targetType !== demand.targetType) continue
      
      // Check visibility and access rules
      if (!this.canAccess(demand, supply)) continue
      
      // Calculate match score
      const matchResult = this.calculateMatch(demand, supply)
      
      if (matchResult.matchScore >= (demand.minMatchScore || 0.5)) {
        matches.push(matchResult)
        
        // Auto-accept if configured
        if (demand.autoAccept && supply.status === 'available') {
          await this.initiateTransfer(demand.id, supply.id)
        }
      }
    }
    
    // Store matches
    this.matches.set(demand.id, matches)
    
    // Emit events for matches
    for (const match of matches) {
      this.onMatchFound.emit(match)
    }
    
    await this.transitionTo('Idle')
    return matches
  }
  
  /**
   * Match a supply against all active demands
   */
  private async matchSupply(supply: Supply): Promise<MatchResult[]> {
    await this.transitionTo('Matching')
    
    const matches: MatchResult[] = []
    
    for (const [demandId, demand] of this.demands) {
      // Skip if demand is not active
      if (demand.status !== 'active') continue
      
      // Check type compatibility
      if (supply.targetType !== demand.targetType) continue
      
      // Check visibility and access rules
      if (!this.canAccess(demand, supply)) continue
      
      // Calculate match score
      const matchResult = this.calculateMatch(demand, supply)
      
      if (matchResult.matchScore >= (demand.minMatchScore || 0.5)) {
        matches.push(matchResult)
        
        // Auto-accept if configured
        if (demand.autoAccept && supply.status === 'available') {
          await this.initiateTransfer(demand.id, supply.id)
        }
      }
    }
    
    // Emit events for matches
    for (const match of matches) {
      this.onMatchFound.emit(match)
    }
    
    await this.transitionTo('Idle')
    return matches
  }
  
  /**
   * Calculate match score between demand and supply
   */
  private calculateMatch(demand: Demand, supply: Supply): MatchResult {
    let totalScore = 0
    let totalWeight = 0
    const matchedFilters: PropertyFilter[] = []
    const unmatchedFilters: PropertyFilter[] = []
    
    // Check each filter
    for (const filter of demand.filters) {
      const weight = filter.weight || 1
      totalWeight += weight
      
      const filterMatches = this.evaluateFilter(filter, supply.properties)
      
      if (filterMatches) {
        matchedFilters.push(filter)
        totalScore += weight
      } else {
        unmatchedFilters.push(filter)
        if (filter.required) {
          // Required filter didn't match, fail immediately
          return {
            demandId: demand.id,
            supplyId: supply.id,
            matchScore: 0,
            matchedFilters: [],
            unmatchedFilters: demand.filters,
            matchType: 'exact',
            confidence: 1,
            explanation: `Required filter '${filter.path}' did not match`
          }
        }
      }
    }
    
    // Calculate semantic match if configured
    let semanticScore = 0
    if (demand.matchingStrategy === 'semantic' && demand.semanticQuery) {
      semanticScore = this.calculateSemanticMatch(demand.semanticQuery, supply)
      totalScore = (totalScore + semanticScore) / 2
    }
    
    const matchScore = totalWeight > 0 ? totalScore / totalWeight : 0
    
    return {
      demandId: demand.id,
      supplyId: supply.id,
      matchScore,
      matchedFilters,
      unmatchedFilters,
      matchType: unmatchedFilters.length === 0 ? 'exact' : 'partial',
      confidence: this.calculateConfidence(matchScore, matchedFilters.length),
      explanation: this.generateMatchExplanation(demand, supply, matchScore)
    }
  }
  
  /**
   * Evaluate a single filter against supply properties
   */
  private evaluateFilter(filter: PropertyFilter, properties: Record<string, any>): boolean {
    const value = this.getNestedProperty(properties, filter.path)
    
    switch (filter.operator) {
      case 'equals':
        return value === filter.value
      
      case 'contains':
        return String(value).includes(String(filter.value))
      
      case 'startsWith':
        return String(value).startsWith(String(filter.value))
      
      case 'endsWith':
        return String(value).endsWith(String(filter.value))
      
      case 'greaterThan':
        return Number(value) > Number(filter.value)
      
      case 'lessThan':
        return Number(value) < Number(filter.value)
      
      case 'between':
        const [min, max] = filter.value
        const num = Number(value)
        return num >= min && num <= max
      
      case 'in':
        return Array.isArray(filter.value) && filter.value.includes(value)
      
      case 'regex':
        return new RegExp(filter.value).test(String(value))
      
      case 'exists':
        return value !== undefined && value !== null
      
      case 'notExists':
        return value === undefined || value === null
      
      default:
        return false
    }
  }
  
  /**
   * Get nested property from object using dot notation
   */
  private getNestedProperty(obj: any, path: string): any {
    return path.split('.').reduce((current, key) => current?.[key], obj)
  }
  
  /**
   * Calculate semantic match score
   */
  private calculateSemanticMatch(query: any, supply: Supply): number {
    let score = 0
    let factors = 0
    
    // Check keyword overlap
    if (query.keywords && supply.knowledgeMetadata?.keywords) {
      const overlap = query.keywords.filter(k => 
        supply.knowledgeMetadata!.keywords!.includes(k)
      ).length
      score += overlap / query.keywords.length
      factors++
    }
    
    // Check time range overlap
    if (query.timeRange && supply.knowledgeMetadata?.timeRange) {
      const queryStart = query.timeRange.start?.getTime() || 0
      const queryEnd = query.timeRange.end?.getTime() || Date.now()
      const supplyStart = supply.knowledgeMetadata.timeRange.start.getTime()
      const supplyEnd = supply.knowledgeMetadata.timeRange.end.getTime()
      
      const overlap = Math.min(queryEnd, supplyEnd) - Math.max(queryStart, supplyStart)
      const queryRange = queryEnd - queryStart
      
      if (overlap > 0 && queryRange > 0) {
        score += overlap / queryRange
        factors++
      }
    }
    
    // Check language match
    if (query.languages && supply.knowledgeMetadata?.languages) {
      const hasMatch = query.languages.some(lang => 
        supply.knowledgeMetadata!.languages!.includes(lang)
      )
      if (hasMatch) {
        score += 1
        factors++
      }
    }
    
    return factors > 0 ? score / factors : 0
  }
  
  /**
   * Check if demand can access supply based on rules
   */
  private canAccess(demand: Demand, supply: Supply): boolean {
    // Check visibility
    if (supply.visibility === 'private') {
      return supply.supplier === demand.demander
    }
    
    // Check access rules
    if (supply.accessRules) {
      // Check whitelist
      if (supply.accessRules.allowedDemanders) {
        if (!supply.accessRules.allowedDemanders.includes(demand.demander)) {
          return false
        }
      }
      
      // Check blacklist
      if (supply.accessRules.blockedDemanders) {
        if (supply.accessRules.blockedDemanders.includes(demand.demander)) {
          return false
        }
      }
      
      // Check trust requirement
      if (supply.accessRules.requiresTrust) {
        // Would need to check trust level between demander and supplier
        // For now, assume trust is met
      }
    }
    
    return true
  }
  
  /**
   * Initiate transfer of supply to demand
   */
  async initiateTransfer(demandId: string, supplyId: string): Promise<void> {
    await this.transitionTo('Negotiating')
    
    const demand = this.demands.get(demandId)
    const supply = this.supplies.get(supplyId)
    
    if (!demand || !supply) {
      throw new Error('Demand or supply not found')
    }
    
    // Check conditions
    if (supply.conditions) {
      // Would implement condition checking here
      // For now, assume conditions are met
    }
    
    await this.transitionTo('Transferring')
    
    // Simulate transfer (in reality, would use ONE's transport layer)
    const transferId = this.generateId()
    this.activeTransfers.set(transferId, {
      demandId,
      supplyId,
      startedAt: new Date()
    })
    
    // Get the actual data to transfer
    const data = await this.retrieveSupplyData(supply)
    
    // Update states
    demand.matchedSupplies.push({
      supplyId: supply.id as SHA256IdHash<any>,
      matchScore: 1,
      matchedAt: new Date(),
      accepted: true
    })
    
    supply.matchedDemands.push({
      demandId: demand.id as SHA256IdHash<any>,
      matchScore: 1,
      matchedAt: new Date(),
      delivered: true
    })
    
    // Emit completion event
    this.onTransferComplete.emit(demandId, supplyId, data)
    
    await this.transitionTo('Complete')
    await this.transitionTo('Idle')
  }
  
  /**
   * Create and execute a discovery flow
   */
  async createFlow(flowDef: Partial<DiscoveryFlow>): Promise<DiscoveryFlow> {
    const flow: DiscoveryFlow = {
      id: this.generateId(),
      name: flowDef.name || 'Untitled Flow',
      description: flowDef.description || '',
      stages: flowDef.stages || [],
      currentStage: 0,
      status: 'idle',
      results: []
    }
    
    this.flows.set(flow.id, flow)
    
    // Execute flow if it has a trigger
    if (flow.stages.length > 0 && flow.stages[0].trigger === 'demand') {
      await this.executeFlow(flow)
    }
    
    return flow
  }
  
  /**
   * Execute a discovery flow
   */
  private async executeFlow(flow: DiscoveryFlow): Promise<void> {
    flow.status = 'running'
    flow.startedAt = new Date()
    
    try {
      for (let i = 0; i < flow.stages.length; i++) {
        const stage = flow.stages[i]
        flow.currentStage = i
        
        // Check condition
        if (stage.condition) {
          const shouldExecute = eval(stage.condition)
          if (!shouldExecute) continue
        }
        
        // Execute action
        let result: any
        switch (stage.action) {
          case 'match':
            result = await this.executeMatchStage(stage.parameters)
            break
          case 'filter':
            result = this.executeFilterStage(stage.parameters, flow.results[i - 1]?.output)
            break
          case 'transform':
            result = this.executeTransformStage(stage.parameters, flow.results[i - 1]?.output)
            break
          case 'aggregate':
            result = this.executeAggregateStage(stage.parameters, flow.results)
            break
          case 'notify':
            result = await this.executeNotifyStage(stage.parameters)
            break
        }
        
        flow.results.push({
          stageIndex: i,
          output: result,
          timestamp: new Date()
        })
      }
      
      flow.status = 'completed'
      flow.completedAt = new Date()
      this.onFlowComplete.emit(flow)
      
    } catch (error) {
      flow.status = 'failed'
      console.error('[Discovery] Flow execution failed:', error)
    }
  }
  
  // Helper methods
  private generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
  }
  
  private calculateConfidence(matchScore: number, matchedFilters: number): number {
    // Simple confidence calculation
    return matchScore * Math.min(1, matchedFilters / 3)
  }
  
  private generateMatchExplanation(demand: Demand, supply: Supply, score: number): string {
    return `Matched ${demand.title} with ${supply.title} (score: ${(score * 100).toFixed(1)}%)`
  }
  
  private async retrieveSupplyData(supply: Supply): Promise<any> {
    // In reality, would retrieve actual data from ONE storage
    return supply.properties
  }
  
  // Stub implementations for flow stages
  private async executeMatchStage(params: any): Promise<any> {
    // Implementation
    return []
  }
  
  private executeFilterStage(params: any, input: any): any {
    // Implementation
    return input
  }
  
  private executeTransformStage(params: any, input: any): any {
    // Implementation
    return input
  }
  
  private executeAggregateStage(params: any, results: any[]): any {
    // Implementation
    return results
  }
  
  private async executeNotifyStage(params: any): Promise<any> {
    // Implementation
    return true
  }
  
  private async startDiscoveryService(): Promise<void> {
    console.log('[Discovery] Service started')
  }
  
  private async loadExistingDemandsAndSupplies(): Promise<void> {
    console.log('[Discovery] Loading existing demands and supplies')
  }
  
  private startBackgroundMatching(): void {
    // Set up periodic matching
    setInterval(() => {
      this.runBackgroundMatching()
    }, 60000) // Every minute
  }
  
  private async runBackgroundMatching(): Promise<void> {
    // Match all active demands against available supplies
    for (const [demandId, demand] of this.demands) {
      if (demand.status === 'active' && !demand.expiresAt || demand.expiresAt > new Date()) {
        await this.matchDemand(demand)
      }
    }
  }
}

export default Discovery
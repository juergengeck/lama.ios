# @refinio/one.discovery

Discovery System for Dynamic Supply-Demand Matching in the ONE Platform. Implements a federated marketplace for knowledge and data exchange.

## Overview

This package provides a dynamic matching system for supply and demand of knowledge objects. It operates independently from knowledge assembly, enabling marketplace-like discovery across platforms where users can offer (Supply) and request (Demand) knowledge objects with sophisticated filtering and matching capabilities.

## Key Concepts

### Supply and Demand Model

- **Supply** - Offers of available knowledge/data with properties and access rules
- **Demand** - Requests for specific knowledge/data with property filters and requirements
- **Discovery** - The matching engine that connects demands with supplies using various algorithms
- **Flows** - Orchestrated discovery workflows for complex matching scenarios

### Matching Strategies

1. **Property-based Filtering** - Exact matching using multiple operators
2. **Semantic Matching** - Context-aware matching for knowledge objects
3. **Trust-based Access Control** - Integration with trust networks
4. **Federation Policies** - Cross-platform sharing rules

## Installation

```bash
npm install @refinio/one.discovery
```

## Usage

### Basic Setup

```typescript
import { Discovery } from '@refinio/one.discovery'

const discovery = new Discovery()
await discovery.init()

// Listen for matches
discovery.onMatchFound.listen(match => {
  console.log(`Match found: ${match.demandId} ↔ ${match.supplyId}`)
  console.log(`Score: ${(match.matchScore * 100).toFixed(1)}%`)
  console.log(`Type: ${match.matchType}`)
  console.log(`Confidence: ${match.confidence}`)
})

discovery.onTransferComplete.listen((demandId, supplyId, data) => {
  console.log('Knowledge transfer completed:', { demandId, supplyId })
})
```

### Creating Demands

```typescript
import { createDemandFilter, createSemanticQuery } from '@refinio/one.discovery'

// Simple property-based demand
const demand = await discovery.createDemand({
  title: 'Looking for ML Tutorials',
  targetType: 'Subject',
  demander: myPersonId,
  priority: 'high',
  filters: [
    createDemandFilter('keywords', 'contains', 'machine learning', { 
      weight: 1.0, 
      required: true 
    }),
    createDemandFilter('language', 'equals', 'en', { 
      weight: 0.8 
    }),
    createDemandFilter('complexityLevel', 'between', [0.3, 0.7], { 
      weight: 0.6 
    })
  ],
  semanticQuery: createSemanticQuery({
    keywords: ['tutorial', 'beginner', 'practical'],
    languages: ['en'],
    minRelevance: 0.7
  }),
  scope: 'trusted',
  autoAccept: false,
  maxResults: 10
})
```

### Advanced Demand with Constraints

```typescript
const demand = await discovery.createDemand({
  title: 'Expert ML Research Papers',
  targetType: 'Subject',
  demander: myPersonId,
  filters: [
    { path: 'subject.keywords', operator: 'contains', value: 'neural networks', required: true },
    { path: 'author.expertise.machineLearning', operator: 'greaterThan', value: 0.8 },
    { path: 'publishedDate', operator: 'between', value: [new Date('2023-01-01'), new Date()] },
    { path: 'citationCount', operator: 'greaterThan', value: 50 }
  ],
  constraints: {
    maxCost: 0, // Free only
    requiredTrust: 0.8, // High trust required
    geoLocation: {
      lat: 37.7749,
      lon: -122.4194,
      radiusKm: 100 // San Francisco Bay Area
    }
  },
  notificationSettings: {
    onMatch: 'immediate',
    webhookUrl: 'https://my-app.com/webhooks/demand-match'
  }
})
```

### Creating Supplies

```typescript
const supply = await discovery.createSupply({
  title: 'Comprehensive ML Course Materials',
  targetType: 'Subject',
  supplier: myPersonId,
  properties: {
    keywords: ['machine learning', 'deep learning', 'neural networks'],
    language: 'en',
    complexityLevel: 0.6,
    format: 'interactive',
    duration: '40 hours',
    prerequisites: ['linear algebra', 'statistics'],
    certification: true,
    lastUpdated: new Date('2024-01-01')
  },
  metadata: {
    count: 12, // 12 modules
    totalSize: 2.5 * 1024 * 1024 * 1024, // 2.5 GB
    quality: 'verified',
    completeness: 0.95,
    freshness: 'recent'
  },
  knowledgeMetadata: {
    subjects: ['Machine Learning Fundamentals', 'Neural Network Architecture'],
    keywords: ['supervised learning', 'unsupervised learning', 'reinforcement learning'],
    languages: ['en'],
    timeRange: {
      start: new Date('2023-01-01'),
      end: new Date('2024-12-31')
    },
    complexityLevel: 0.6,
    abstractionLevel: 'conceptual'
  },
  visibility: 'trusted',
  federationPolicy: {
    allowCrossPlatform: true,
    allowReplication: true,
    allowDerivatives: false,
    allowAggregation: true
  }
})
```

### Supply with Access Rules and Conditions

```typescript
const supply = await discovery.createSupply({
  title: 'Premium Research Dataset',
  targetType: 'Assembly',
  supplier: myPersonId,
  properties: {
    dataType: 'research',
    domain: 'computer vision',
    samples: 100000,
    labeled: true,
    format: 'hdf5'
  },
  visibility: 'private',
  accessRules: {
    requiresPermission: true,
    requiresTrust: 0.9,
    allowedDemanders: [trustedResearcherId1, trustedResearcherId2],
    blockedDemanders: [blockedUserId]
  },
  conditions: {
    cost: 100, // USD
    license: 'Research Use Only',
    attribution: 'Cite: MyDataset v2.0, Author et al.',
    usageRestrictions: ['no-commercial', 'no-redistribution'],
    maxConsumers: 10
  }
})
```

## Property Filtering

The system supports various filtering operators:

```typescript
import { PropertyFilter } from '@refinio/one.discovery'

const filters: PropertyFilter[] = [
  // Text operations
  { path: 'title', operator: 'contains', value: 'machine learning' },
  { path: 'author.name', operator: 'startsWith', value: 'Dr.' },
  { path: 'tags', operator: 'in', value: ['ai', 'ml', 'deep-learning'] },
  { path: 'description', operator: 'regex', value: '^Advanced.*Tutorial$' },
  
  // Numeric operations
  { path: 'rating', operator: 'greaterThan', value: 4.0 },
  { path: 'price', operator: 'lessThan', value: 50 },
  { path: 'duration', operator: 'between', value: [30, 120] }, // minutes
  
  // Existence checks
  { path: 'certification', operator: 'exists' },
  { path: 'deprecated', operator: 'notExists' },
  
  // Exact matching
  { path: 'language', operator: 'equals', value: 'en' }
]
```

## Discovery Flows

Create complex discovery workflows:

```typescript
const flow = await discovery.createFlow({
  name: 'Research Paper Discovery',
  description: 'Multi-stage discovery for academic papers',
  stages: [
    {
      name: 'Initial Match',
      trigger: 'demand',
      action: 'match',
      parameters: {
        matchingStrategy: 'semantic',
        minScore: 0.7
      }
    },
    {
      name: 'Quality Filter',
      trigger: 'event',
      condition: 'previousStage.matches.length > 0',
      action: 'filter',
      parameters: {
        filters: [
          { path: 'peerReviewed', operator: 'equals', value: true },
          { path: 'citationCount', operator: 'greaterThan', value: 10 }
        ]
      }
    },
    {
      name: 'Rank Results',
      trigger: 'event', 
      action: 'transform',
      parameters: {
        sortBy: ['relevanceScore', 'citationCount'],
        limit: 5
      }
    },
    {
      name: 'Notify User',
      trigger: 'event',
      action: 'notify',
      parameters: {
        method: 'webhook',
        url: 'https://my-app.com/discovery-complete'
      }
    }
  ]
})

console.log('Flow created:', flow.id)
```

## Semantic Matching

For knowledge objects, use semantic matching:

```typescript
const demand = await discovery.createDemand({
  title: 'AI Ethics Research',
  targetType: 'Subject',
  matchingStrategy: 'semantic',
  semanticQuery: {
    keywords: ['artificial intelligence', 'ethics', 'bias', 'fairness'],
    topics: ['AI governance', 'algorithmic bias', 'responsible AI'],
    timeRange: {
      start: new Date('2020-01-01'),
      end: new Date()
    },
    languages: ['en', 'de'],
    minRelevance: 0.8,
    abstractionLevel: 'conceptual'
  },
  filters: [
    { path: 'knowledgeMetadata.complexityLevel', operator: 'greaterThan', value: 0.7 }
  ]
})
```

## Federation and Cross-Platform Discovery

Configure federation settings:

```typescript
const supply = await discovery.createSupply({
  title: 'Global Knowledge Base',
  targetType: 'Assembly',
  federationPolicy: {
    allowCrossPlatform: true,    // Share across mobile/desktop/web
    allowReplication: true,      // Allow copies to be made
    allowDerivatives: false,     // No derived works
    allowAggregation: true       // Can be combined with other data
  },
  visibility: 'public'  // Visible to all platforms
})

// Platform-specific supplies
const mobileSupply = await discovery.createSupply({
  title: 'Mobile-Only Dataset',
  platform: 'lama',
  federationPolicy: {
    allowCrossPlatform: false  // Stay on mobile only
  }
})
```

## Event Handling

```typescript
// Match events
discovery.onDemandCreated.listen(demand => {
  console.log('New demand:', demand.title)
})

discovery.onSupplyCreated.listen(supply => {
  console.log('New supply:', supply.title)
})

discovery.onMatchFound.listen(match => {
  console.log('Match details:', {
    score: match.matchScore,
    type: match.matchType,
    confidence: match.confidence,
    explanation: match.explanation
  })
})

// Transfer events
discovery.onTransferComplete.listen((demandId, supplyId, data) => {
  console.log('Knowledge transferred successfully')
})

// Flow events
discovery.onFlowComplete.listen(flow => {
  console.log('Discovery flow completed:', flow.name)
  console.log('Results:', flow.results)
})
```

## Configuration

```typescript
const discovery = new Discovery({
  // Matching settings
  defaultMatchingStrategy: 'semantic',
  minMatchScore: 0.5,
  maxMatchesPerDemand: 100,
  
  // Performance settings
  batchSize: 50,
  matchingInterval: 60000, // 1 minute
  cacheTimeout: 300000,    // 5 minutes
  
  // Federation settings
  allowCrossPlatform: true,
  maxFederatedSupplies: 10000,
  syncInterval: 300000,
  
  // Security settings
  requireTrustForPrivate: true,
  minTrustLevel: 0.5,
  encryptSensitiveData: true
})
```

## Advanced Usage

### Custom Matching Algorithms

```typescript
class CustomDiscovery extends Discovery {
  protected async calculateMatch(demand: Demand, supply: Supply): Promise<MatchResult> {
    // Custom matching logic
    let score = super.calculateMatch(demand, supply)
    
    // Add domain-specific scoring
    if (demand.targetType === 'ResearchPaper' && supply.targetType === 'ResearchPaper') {
      score *= this.calculateAcademicRelevance(demand, supply)
    }
    
    return score
  }
  
  private calculateAcademicRelevance(demand: Demand, supply: Supply): number {
    // Custom academic relevance scoring
    return 0.8
  }
}
```

### Bulk Operations

```typescript
// Bulk demand creation
const demands = await Promise.all([
  'machine learning',
  'neural networks', 
  'computer vision'
].map(topic => discovery.createDemand({
  title: `Looking for ${topic} resources`,
  targetType: 'Subject',
  filters: [
    { path: 'keywords', operator: 'contains', value: topic }
  ]
})))

// Batch matching
const matches = await discovery.batchMatch(demands)
console.log(`Found ${matches.length} total matches`)
```

### Analytics and Reporting

```typescript
// Get discovery statistics
const stats = await discovery.getStatistics()
console.log('Discovery stats:', {
  totalDemands: stats.demands.total,
  activeDemands: stats.demands.active,
  totalSupplies: stats.supplies.total,
  matchRate: stats.matching.successRate,
  averageMatchScore: stats.matching.averageScore
})

// Export discovery data
const exportData = await discovery.exportData({
  includeMatches: true,
  includeFlows: true,
  format: 'json',
  dateRange: {
    start: new Date('2024-01-01'),
    end: new Date()
  }
})
```

## API Reference

### Classes

- **Discovery** - Main discovery engine
- **Demand** - Recipe for knowledge requests
- **Supply** - Recipe for knowledge offers

### Types

- **DemandData** - Demand data interface
- **SupplyData** - Supply data interface
- **PropertyFilter** - Filter specification
- **MatchResult** - Match result data
- **DiscoveryFlow** - Workflow definition

### Utilities

- **createDemandFilter()** - Create property filters easily
- **createSemanticQuery()** - Create semantic search queries

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Make your changes following the existing patterns
4. Add tests for new functionality
5. Ensure all tests pass (`npm test`)
6. Commit your changes (`git commit -m 'Add amazing feature'`)
7. Push to the branch (`git push origin feature/amazing-feature`)
8. Open a Pull Request

## License

MIT License - see the [LICENSE](LICENSE) file for details.

## Related Packages

- **@refinio/one.core** - Core ONE platform functionality
- **@refinio/one.models** - Domain models and business logic
- **@refinio/one.knowledge** - Knowledge assembly system
- **@refinio/one.trust** - Chain of trust and social graphs
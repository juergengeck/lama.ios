# @refinio/one.knowledge

Knowledge Assembly System for ONE Platform implementing Assembly Theory for federated knowledge management across platforms.

## Overview

This package provides a semantic knowledge layer on top of ONE's Topic/Message system. It implements Assembly Theory where knowledge objects are defined by their construction history, enabling sophisticated knowledge extraction, organization, and federation across mobile, desktop, server, and web platforms.

## Key Concepts

### Assembly Theory Implementation

Knowledge objects are defined by their **construction history** rather than just their current state. This creates a rich semantic layer where:

- **Assembly Index** measures the complexity of an object's construction
- **Emergence** captures properties that aren't predictable from individual parts
- **Knowledge Graph** represents relationships between assembled knowledge

### Core Knowledge Types

1. **Subject** - Coherent topics extracted from conversations
2. **Keyword** - Significant terms and entities with semantic relationships  
3. **Summary** - Condensed knowledge at various abstraction levels
4. **Assembly** - The object-with-context, including full construction history

## Installation

```bash
npm install @refinio/one.knowledge
```

## Usage

### Basic Setup

```typescript
import { KnowledgeAssembly } from '@refinio/one.knowledge'

const knowledge = new KnowledgeAssembly(topicModel, leuteModel)
await knowledge.init()

// Listen for extracted knowledge
knowledge.onSubjectExtracted.listen(subject => {
  console.log('New subject:', subject.title)
  console.log('Keywords:', subject.keywords)
  console.log('Complexity:', subject.complexityScore)
})

knowledge.onAssemblyComplete.listen(assembly => {
  console.log('Assembly complexity:', assembly.totalComplexity)
  console.log('Knowledge graph:', assembly.currentState.knowledgeGraph)
  console.log('Emergent properties:', assembly.currentState.emergentProperties)
})
```

### Working with Subjects

```typescript
import { Subject } from '@refinio/one.knowledge'

// Subjects are automatically extracted from conversations
// but you can also create them manually
const subject = await Subject.create({
  id: 'subject-1',
  title: 'Machine Learning Fundamentals',
  description: 'Core concepts in ML',
  keywords: ['machine learning', 'neural networks', 'algorithms'],
  entities: [
    { name: 'neural network', type: 'concept', confidence: 0.9 },
    { name: 'gradient descent', type: 'algorithm', confidence: 0.8 }
  ],
  coherenceScore: 0.85,
  complexityScore: 0.7,
  extractedFrom: [messageId1, messageId2],
  author: personId,
  platform: 'lama.electron'
})
```

### Keywords and Semantic Relationships

```typescript
import { Keyword } from '@refinio/one.knowledge'

const keyword = await Keyword.create({
  id: 'kw-1',
  term: 'machine learning',
  type: 'concept',
  definition: 'A subset of AI that uses algorithms to learn patterns',
  confidence: 0.9,
  frequency: 15,
  relationships: [
    {
      relatedId: 'kw-2', // 'artificial intelligence'
      type: 'broader',
      strength: 0.8
    },
    {
      relatedId: 'kw-3', // 'neural networks'  
      type: 'related',
      strength: 0.7
    }
  ],
  contexts: ['technology', 'computer science'],
  author: personId
})
```

### Multi-Level Summaries

```typescript
import { Summary } from '@refinio/one.knowledge'

const summary = await Summary.create({
  id: 'summary-1',
  title: 'ML Discussion Summary',
  level: 'detailed',
  content: 'Comprehensive discussion about...',
  keyPoints: [
    'Neural networks are powerful tools',
    'Gradient descent is fundamental',
    'Overfitting is a common problem'
  ],
  sourceObjects: [subjectId1, subjectId2],
  compressionRatio: 0.3,
  fidelityScore: 0.85,
  author: personId
})
```

### Assembly Objects with Construction History

```typescript
import { Assembly } from '@refinio/one.knowledge'

const assembly = await Assembly.create({
  id: 'assembly-1',
  title: 'ML Knowledge Base',
  description: 'Comprehensive ML knowledge assembly',
  assemblySteps: [
    {
      stepId: 'step-1',
      type: 'extraction',
      operation: 'extract_subjects',
      sourceIds: [topicId1, topicId2],
      resultIds: [subjectId1, subjectId2],
      timestamp: new Date(),
      complexity: 2.5
    },
    {
      stepId: 'step-2', 
      type: 'synthesis',
      operation: 'create_knowledge_graph',
      sourceIds: [subjectId1, subjectId2],
      resultIds: [graphId],
      timestamp: new Date(),
      complexity: 4.2
    }
  ],
  currentState: {
    subjects: [subjectId1, subjectId2],
    keywords: [keywordId1, keywordId2],
    summaries: [summaryId1],
    knowledgeGraph: {
      nodes: [...],
      edges: [...] 
    },
    emergentProperties: ['clustering', 'hierarchical_structure'],
    clusters: [...]
  },
  totalComplexity: 6.7,
  assembler: personId
})
```

## Assembly Theory Utilities

### Calculate Assembly Index

```typescript
import { calculateAssemblyIndex } from '@refinio/one.knowledge'

const index = calculateAssemblyIndex(assembly.assemblySteps)
// Higher index = more complex construction history
console.log('Assembly complexity:', index)
```

### Measure Emergence

```typescript
import { measureEmergence } from '@refinio/one.knowledge'

const emergence = measureEmergence(assembly)
// Measures properties not predictable from parts
console.log('Emergent properties score:', emergence)
```

## Platform Integration

### Mobile (lama)
```typescript
// Extract knowledge from mobile conversations
knowledge.onMessageReceived.listen(async (message) => {
  await knowledge.processMessage(message)
})
```

### Desktop (electron)
```typescript
// Full knowledge assembly and visualization
const assemblyUI = new AssemblyVisualization(knowledge)
assemblyUI.showKnowledgeGraph()
assemblyUI.showAssemblySteps()
```

### Server (replicant)  
```typescript
// Background processing and assembly
knowledge.startBackgroundProcessing({
  interval: 60000, // Process every minute
  batchSize: 100
})
```

### Web (one.leute)
```typescript
// Query and browse assembled knowledge
const results = await knowledge.search({
  query: 'machine learning',
  types: ['Subject', 'Keyword'],
  minConfidence: 0.7
})
```

## Configuration

```typescript
const knowledge = new KnowledgeAssembly(topicModel, leuteModel, {
  // Extraction settings
  subjectExtractionThreshold: 0.7,
  keywordMinFrequency: 3,
  summaryCompressionRatio: 0.3,
  
  // Assembly settings
  maxAssemblyDepth: 10,
  emergenceThreshold: 0.5,
  
  // Federation settings
  syncInterval: 300000, // 5 minutes
  maxFederatedObjects: 10000,
  
  // Performance settings
  processingBatchSize: 50,
  cacheSize: 1000
})
```

## Events

The system emits various events for real-time updates:

```typescript
// Knowledge extraction events
knowledge.onSubjectExtracted.listen(subject => { ... })
knowledge.onKeywordIdentified.listen(keyword => { ... })
knowledge.onSummaryGenerated.listen(summary => { ... })

// Assembly events  
knowledge.onAssemblyStarted.listen(assemblyId => { ... })
knowledge.onAssemblyStepCompleted.listen((assemblyId, step) => { ... })
knowledge.onAssemblyComplete.listen(assembly => { ... })

// Graph events
knowledge.onGraphUpdated.listen(graph => { ... })
knowledge.onClusterDetected.listen(cluster => { ... })
knowledge.onEmergenceDetected.listen((assembly, properties) => { ... })

// Federation events
knowledge.onSyncStarted.listen(() => { ... })
knowledge.onObjectsSynced.listen(count => { ... })
knowledge.onSyncCompleted.listen(stats => { ... })
```

## API Reference

### Classes

- **KnowledgeAssembly** - Main orchestration class
- **Subject** - Recipe for coherent topics
- **Keyword** - Recipe for semantic terms
- **Summary** - Recipe for condensed knowledge
- **Assembly** - Recipe for knowledge assemblies

### Types

- **SubjectData** - Subject data interface
- **KeywordData** - Keyword data interface  
- **SummaryData** - Summary data interface
- **AssemblyData** - Assembly data interface
- **AssemblyStep** - Individual assembly step
- **KnowledgeContext** - Context for knowledge operations

### Utilities

- **calculateAssemblyIndex()** - Calculate assembly complexity
- **measureEmergence()** - Measure emergent properties

## Advanced Usage

### Custom Knowledge Processors

```typescript
import { KnowledgeAssembly } from '@refinio/one.knowledge'

class CustomProcessor extends KnowledgeAssembly {
  async processSpecializedContent(content: any) {
    // Custom processing logic
    const subjects = await this.extractSubjects(content)
    const assembly = await this.createAssembly(subjects)
    return assembly
  }
}
```

### Knowledge Graph Queries

```typescript
// Complex graph queries
const results = await knowledge.queryGraph({
  startNodes: [subjectId1],
  relationships: ['related', 'broader'],
  maxDepth: 3,
  filters: {
    confidence: { min: 0.7 },
    types: ['Subject', 'Keyword']
  }
})
```

### Federation Policies

```typescript
// Configure cross-platform sharing
knowledge.setFederationPolicy({
  allowCrossPlatform: true,
  shareSubjects: true,
  shareKeywords: true, 
  shareSummaries: false, // Keep summaries local
  shareAssemblies: true,
  encryptSensitive: true
})
```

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
- **@refinio/one.discovery** - Supply and demand matching system
- **@refinio/one.trust** - Chain of trust and social graphs
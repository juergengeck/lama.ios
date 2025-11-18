/**
 * @refinio/one.knowledge
 * Knowledge Assembly System for ONE Platform
 *
 * Implements Assembly Theory for federated knowledge management across platforms
 */
// Core recipes
export { Subject } from './recipes/Subject.js';
export { Keyword } from './recipes/Keyword.js';
export { Summary } from './recipes/Summary.js';
export { Assembly } from './recipes/Assembly.js';
export { Supply, canAccessSupply, isSupplyValid } from './recipes/Supply.js';
export { Demand, calculateMatchScore, isDemandValid } from './recipes/Demand.js';
// Models
export { KnowledgeAssembly } from './models/KnowledgeAssembly.js';
export { AssemblyManager } from './models/AssemblyManager.js';
// Re-export AI components when they're moved here
// export { AIAssistant } from './models/AIAssistant'
// export { LLMManager } from './models/LLMManager'
/**
 * Knowledge Assembly System
 *
 * This package provides a semantic knowledge layer on top of ONE's Topic/Message system.
 * It implements Assembly Theory where knowledge objects are defined by their construction history.
 *
 * Key Concepts:
 *
 * 1. **Subject** - Coherent topics extracted from conversations
 * 2. **Keyword** - Significant terms and entities with semantic relationships
 * 3. **Summary** - Condensed knowledge at various abstraction levels
 * 4. **Assembly** - The object-with-context, including full construction history
 *
 * Features:
 *
 * - Automatic subject extraction from Topics
 * - Keyword and entity recognition
 * - Multi-level summarization
 * - Knowledge graph construction
 * - Assembly index calculation (complexity metric)
 * - Cross-platform synchronization via ONE
 *
 * Usage:
 *
 * ```typescript
 * import { KnowledgeAssembly } from '@refinio/one.knowledge'
 *
 * const knowledge = new KnowledgeAssembly(topicModel, leuteModel)
 * await knowledge.init()
 *
 * // Listen for extracted knowledge
 * knowledge.onSubjectExtracted.listen(subject => {
 *   console.log('New subject:', subject.title)
 * })
 *
 * knowledge.onAssemblyComplete.listen(assembly => {
 *   console.log('Assembly complexity:', assembly.totalComplexity)
 *   console.log('Knowledge graph:', assembly.currentState.knowledgeGraph)
 * })
 * ```
 *
 * Platform Integration:
 *
 * - **Mobile (lama)** - Extract knowledge from mobile conversations
 * - **Desktop (electron)** - Full knowledge assembly and visualization
 * - **Server (replicant)** - Background processing and assembly
 * - **Web (one.leute)** - Query and browse assembled knowledge
 *
 * All platforms share the same Assembly objects, creating a federated knowledge base.
 */
// Assembly Theory utilities
export function calculateAssemblyIndex(steps) {
    /**
     * Calculate the assembly index based on Assembly Theory
     * Higher index = more complex construction history
     */
    let index = 0;
    const uniqueOperations = new Set();
    for (const step of steps) {
        // Each step adds to complexity
        index += step.complexity;
        // Novel operations add more complexity
        const opKey = `${step.type}:${step.operation}`;
        if (!uniqueOperations.has(opKey)) {
            index += 1;
            uniqueOperations.add(opKey);
        }
        // Dependencies increase complexity
        index += Math.log(1 + step.sourceIds.length);
    }
    return index;
}
export function measureEmergence(assembly) {
    /**
     * Measure emergent properties in the assembly
     * Emergence = properties not predictable from individual parts
     */
    const nodeCount = assembly.currentState.knowledgeGraph.nodes.length;
    const edgeCount = assembly.currentState.knowledgeGraph.edges.length;
    const clusterCount = assembly.currentState.clusters.length;
    // Simple emergence metric: connectivity beyond random
    const expectedEdges = nodeCount * Math.log(nodeCount);
    const emergence = edgeCount / expectedEdges;
    // Cluster formation indicates emergence
    const clusterEmergence = clusterCount > 0 ?
        Math.log(1 + clusterCount) / Math.log(1 + nodeCount) : 0;
    return (emergence + clusterEmergence) / 2;
}

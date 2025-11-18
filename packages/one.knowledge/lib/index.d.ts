/**
 * @refinio/one.knowledge
 * Knowledge Assembly System for ONE Platform
 *
 * Implements Assembly Theory for federated knowledge management across platforms
 */
export { Subject, type SubjectData } from './recipes/Subject.js';
export { Keyword, type KeywordData } from './recipes/Keyword.js';
export { Summary, type SummaryData } from './recipes/Summary.js';
export { Assembly, type AssemblyData, type AssemblyStep } from './recipes/Assembly.js';
export { Supply, type SupplyData, type TrustLevel, type VerifiableCredential, canAccessSupply, isSupplyValid } from './recipes/Supply.js';
export { Demand, type DemandData, type MatchResult, calculateMatchScore, isDemandValid } from './recipes/Demand.js';
import type { SubjectData } from './recipes/Subject.js';
import type { KeywordData } from './recipes/Keyword.js';
import type { SummaryData } from './recipes/Summary.js';
import type { AssemblyData, AssemblyStep } from './recipes/Assembly.js';
import type { SupplyData } from './recipes/Supply.js';
import type { DemandData } from './recipes/Demand.js';
export { KnowledgeAssembly, type KnowledgeContext } from './models/KnowledgeAssembly.js';
export { AssemblyManager, type AssemblyManagerConfig } from './models/AssemblyManager.js';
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
export declare function calculateAssemblyIndex(steps: AssemblyStep[]): number;
export declare function measureEmergence(assembly: AssemblyData): number;
export type KnowledgeObject = SubjectData | KeywordData | SummaryData | AssemblyData | SupplyData | DemandData;
//# sourceMappingURL=index.d.ts.map
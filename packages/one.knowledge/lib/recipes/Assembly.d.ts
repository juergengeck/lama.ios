/**
 * Assembly Recipe
 * Based on Assembly Theory - objects are defined by their construction history
 * The assembly index represents the complexity and history of knowledge construction
 */
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
export interface AssemblyStep {
    type: 'subject' | 'keyword' | 'summary' | 'connection' | 'insight';
    targetId: SHA256IdHash<any>;
    sourceIds: SHA256IdHash<any>[];
    operation: 'extract' | 'merge' | 'derive' | 'infer' | 'synthesize';
    timestamp: Date;
    agentId: SHA256IdHash<any>;
    method: string;
    complexity: number;
    confidence: number;
    evidence: Array<{
        type: 'message' | 'pattern' | 'frequency' | 'correlation';
        reference: string;
        weight: number;
    }>;
}
export interface AssemblyData {
    assemblyId: string;
    steps: AssemblyStep[];
    currentState: {
        subjectIds: SHA256IdHash<any>[];
        keywordIds: SHA256IdHash<any>[];
        summaryIds: SHA256IdHash<any>[];
        knowledgeGraph: {
            nodes: Array<{
                id: SHA256IdHash<any>;
                type: 'subject' | 'keyword' | 'concept';
                label: string;
                weight: number;
            }>;
            edges: Array<{
                source: SHA256IdHash<any>;
                target: SHA256IdHash<any>;
                relationship: string;
                strength: number;
            }>;
        };
        clusters: Array<{
            id: string;
            label: string;
            memberIds: SHA256IdHash<any>[];
            coherence: number;
        }>;
    };
    totalComplexity: number;
    assemblyDepth: number;
    redundancy: number;
    emergence: number;
    createdAt: Date;
    lastAssembled: Date;
    assemblyCount: number;
    version: number;
    algorithms: string[];
    predictions?: {
        nextLikelySubjects: Array<{
            title: string;
            probability: number;
        }>;
        expectedComplexityGrowth: number;
        saturationPoint: number;
    };
    supplyId?: SHA256IdHash<any>;
    demandIds?: SHA256IdHash<any>[];
    storyRef?: string;
}
export declare const Assembly: {
    $type$: "Recipe";
    assemblyId: string;
    steps: {
        type: string;
        targetId: string;
        sourceIds: string[];
        operation: string;
        timestamp: string;
        agentId: string;
        method: string;
        complexity: string;
        confidence: string;
        evidence: {
            type: string;
            reference: string;
            weight: string;
        }[];
    }[];
    currentState: {
        subjectIds: string[];
        keywordIds: string[];
        summaryIds: string[];
        knowledgeGraph: {
            nodes: {
                id: string;
                type: string;
                label: string;
                weight: string;
            }[];
            edges: {
                source: string;
                target: string;
                relationship: string;
                strength: string;
            }[];
        };
        clusters: {
            id: string;
            label: string;
            memberIds: string[];
            coherence: string;
        }[];
    };
    totalComplexity: string;
    assemblyDepth: string;
    redundancy: string;
    emergence: string;
    createdAt: string;
    lastAssembled: string;
    assemblyCount: string;
    version: string;
    algorithms: string[];
    predictions: {
        $type$: string;
        type: {
            nextLikelySubjects: {
                title: string;
                probability: string;
            }[];
            expectedComplexityGrowth: string;
            saturationPoint: string;
        };
    };
    supplyId: {
        $type$: string;
        type: string;
    };
    demandIds: {
        $type$: string;
        type: string[];
    };
    storyRef: {
        $type$: string;
        type: string;
    };
};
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
//# sourceMappingURL=Assembly.d.ts.map
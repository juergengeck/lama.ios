/**
 * Assembly Recipe
 * Based on Assembly Theory - objects are defined by their construction history
 * The assembly index represents the complexity and history of knowledge construction
 */
export const Assembly = {
    $type$: 'Recipe',
    assemblyId: 'string',
    steps: [{
            type: 'string',
            targetId: 'SHA256IdHash',
            sourceIds: ['SHA256IdHash'],
            operation: 'string',
            timestamp: 'Date',
            agentId: 'SHA256IdHash',
            method: 'string',
            complexity: 'number',
            confidence: 'number',
            evidence: [{
                    type: 'string',
                    reference: 'string',
                    weight: 'number'
                }]
        }],
    currentState: {
        subjectIds: ['SHA256IdHash'],
        keywordIds: ['SHA256IdHash'],
        summaryIds: ['SHA256IdHash'],
        knowledgeGraph: {
            nodes: [{
                    id: 'SHA256IdHash',
                    type: 'string',
                    label: 'string',
                    weight: 'number'
                }],
            edges: [{
                    source: 'SHA256IdHash',
                    target: 'SHA256IdHash',
                    relationship: 'string',
                    strength: 'number'
                }]
        },
        clusters: [{
                id: 'string',
                label: 'string',
                memberIds: ['SHA256IdHash'],
                coherence: 'number'
            }]
    },
    totalComplexity: 'number',
    assemblyDepth: 'number',
    redundancy: 'number',
    emergence: 'number',
    createdAt: 'Date',
    lastAssembled: 'Date',
    assemblyCount: 'number',
    version: 'number',
    algorithms: ['string'],
    predictions: {
        $type$: 'optional',
        type: {
            nextLikelySubjects: [{
                    title: 'string',
                    probability: 'number'
                }],
            expectedComplexityGrowth: 'number',
            saturationPoint: 'number'
        }
    },
    supplyId: {
        $type$: 'optional',
        type: 'SHA256IdHash'
    },
    demandIds: {
        $type$: 'optional',
        type: ['SHA256IdHash']
    },
    storyRef: {
        $type$: 'optional',
        type: 'string'
    }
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

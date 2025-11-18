/**
 * Summary Recipe
 * Represents condensed knowledge extracted from Topics and Subjects
 */
export const Summary = {
    $type$: 'Recipe',
    title: 'string',
    content: 'string',
    abstractLevel: 'string',
    sourceTopicIds: ['SHA256IdHash'],
    sourceSubjectIds: ['SHA256IdHash'],
    messageCount: 'number',
    periodStart: 'Date',
    periodEnd: 'Date',
    type: 'string',
    length: 'string',
    audience: 'string',
    completeness: 'number',
    coherence: 'number',
    informativeness: 'number',
    keyPoints: ['string'],
    conclusions: {
        $type$: 'optional',
        type: ['string']
    },
    questions: {
        $type$: 'optional',
        type: ['string']
    },
    parentSummaryId: {
        $type$: 'optional',
        type: 'SHA256IdHash'
    },
    childSummaryIds: ['SHA256IdHash'],
    generatedAt: 'Date',
    generatedBy: 'SHA256IdHash',
    method: 'string',
    modelUsed: {
        $type$: 'optional',
        type: 'string'
    },
    version: 'number',
    previousVersionId: {
        $type$: 'optional',
        type: 'SHA256IdHash'
    },
    changeNotes: {
        $type$: 'optional',
        type: 'string'
    }
};

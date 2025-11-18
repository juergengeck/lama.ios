/**
 * Keyword Recipe
 * Represents extracted keywords and tags from conversations
 */
export const Keyword = {
    $type$: 'Recipe',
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
};

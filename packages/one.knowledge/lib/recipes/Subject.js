/**
 * Subject Recipe
 * Represents a coherent topic or theme extracted from conversations
 */
export const Subject = {
    $type$: 'Recipe',
    title: 'string',
    description: 'string',
    topicIds: ['SHA256IdHash'],
    parentSubjectId: {
        $type$: 'optional',
        type: 'SHA256IdHash'
    },
    childSubjectIds: ['SHA256IdHash'],
    firstMentioned: 'Date',
    lastMentioned: 'Date',
    mentionCount: 'number',
    relevanceScore: 'number',
    contextSnippets: [{
            topicId: 'SHA256IdHash',
            messageId: 'string',
            snippet: 'string',
            timestamp: 'Date'
        }],
    aiInsights: {
        $type$: 'optional',
        type: {
            category: 'string',
            sentiment: 'string',
            importance: 'string',
            suggestedActions: {
                $type$: 'optional',
                type: ['string']
            }
        }
    }
};

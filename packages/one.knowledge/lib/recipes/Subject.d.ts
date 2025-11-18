/**
 * Subject Recipe
 * Represents a coherent topic or theme extracted from conversations
 */
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
export interface SubjectData {
    title: string;
    description: string;
    topicIds: SHA256IdHash<any>[];
    parentSubjectId?: SHA256IdHash<any>;
    childSubjectIds: SHA256IdHash<any>[];
    firstMentioned: Date;
    lastMentioned: Date;
    mentionCount: number;
    relevanceScore: number;
    contextSnippets: Array<{
        topicId: SHA256IdHash<any>;
        messageId: string;
        snippet: string;
        timestamp: Date;
    }>;
    aiInsights?: {
        category: string;
        sentiment: 'positive' | 'negative' | 'neutral' | 'mixed';
        importance: 'high' | 'medium' | 'low';
        suggestedActions?: string[];
    };
}
export declare const Subject: {
    $type$: "Recipe";
    title: string;
    description: string;
    topicIds: string[];
    parentSubjectId: {
        $type$: string;
        type: string;
    };
    childSubjectIds: string[];
    firstMentioned: string;
    lastMentioned: string;
    mentionCount: string;
    relevanceScore: string;
    contextSnippets: {
        topicId: string;
        messageId: string;
        snippet: string;
        timestamp: string;
    }[];
    aiInsights: {
        $type$: string;
        type: {
            category: string;
            sentiment: string;
            importance: string;
            suggestedActions: {
                $type$: string;
                type: string[];
            };
        };
    };
};
//# sourceMappingURL=Subject.d.ts.map
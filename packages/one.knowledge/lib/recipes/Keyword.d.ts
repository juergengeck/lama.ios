/**
 * Keyword Recipe
 * Represents extracted keywords and tags from conversations
 */
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
export interface KeywordData {
    keyword: string;
    normalizedForm: string;
    type: 'entity' | 'concept' | 'action' | 'attribute' | 'other';
    category?: string;
    subjectIds: SHA256IdHash<any>[];
    relatedKeywordIds: SHA256IdHash<any>[];
    synonymIds: SHA256IdHash<any>[];
    frequency: number;
    tfidf?: number;
    contexts: Array<{
        topicId: SHA256IdHash<any>;
        messageId: string;
        position: number;
        surroundingText: string;
    }>;
    language: string;
    extractedAt: Date;
    lastUpdated: Date;
    embeddings?: number[];
    definition?: string;
    wikipediaUrl?: string;
}
export declare const Keyword: {
    $type$: "Recipe";
    keyword: string;
    normalizedForm: string;
    type: string;
    category: {
        $type$: string;
        type: string;
    };
    subjectIds: string[];
    relatedKeywordIds: string[];
    synonymIds: string[];
    frequency: string;
    tfidf: {
        $type$: string;
        type: string;
    };
    contexts: {
        topicId: string;
        messageId: string;
        position: string;
        surroundingText: string;
    }[];
    language: string;
    extractedAt: string;
    lastUpdated: string;
    embeddings: {
        $type$: string;
        type: string[];
    };
    definition: {
        $type$: string;
        type: string;
    };
    wikipediaUrl: {
        $type$: string;
        type: string;
    };
};
//# sourceMappingURL=Keyword.d.ts.map
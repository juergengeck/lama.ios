/**
 * Summary Recipe
 * Represents condensed knowledge extracted from Topics and Subjects
 */
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
export interface SummaryData {
    title: string;
    content: string;
    abstractLevel: 'concrete' | 'conceptual' | 'abstract';
    sourceTopicIds: SHA256IdHash<any>[];
    sourceSubjectIds: SHA256IdHash<any>[];
    messageCount: number;
    periodStart: Date;
    periodEnd: Date;
    type: 'chronological' | 'thematic' | 'analytical' | 'extractive' | 'abstractive';
    length: 'brief' | 'standard' | 'detailed';
    audience: 'self' | 'team' | 'public';
    completeness: number;
    coherence: number;
    informativeness: number;
    keyPoints: string[];
    conclusions?: string[];
    questions?: string[];
    parentSummaryId?: SHA256IdHash<any>;
    childSummaryIds: SHA256IdHash<any>[];
    generatedAt: Date;
    generatedBy: SHA256IdHash<any>;
    method: 'manual' | 'ai-generated' | 'hybrid';
    modelUsed?: string;
    version: number;
    previousVersionId?: SHA256IdHash<any>;
    changeNotes?: string;
}
export declare const Summary: {
    $type$: "Recipe";
    title: string;
    content: string;
    abstractLevel: string;
    sourceTopicIds: string[];
    sourceSubjectIds: string[];
    messageCount: string;
    periodStart: string;
    periodEnd: string;
    type: string;
    length: string;
    audience: string;
    completeness: string;
    coherence: string;
    informativeness: string;
    keyPoints: string[];
    conclusions: {
        $type$: string;
        type: string[];
    };
    questions: {
        $type$: string;
        type: string[];
    };
    parentSummaryId: {
        $type$: string;
        type: string;
    };
    childSummaryIds: string[];
    generatedAt: string;
    generatedBy: string;
    method: string;
    modelUsed: {
        $type$: string;
        type: string;
    };
    version: string;
    previousVersionId: {
        $type$: string;
        type: string;
    };
    changeNotes: {
        $type$: string;
        type: string;
    };
};
//# sourceMappingURL=Summary.d.ts.map
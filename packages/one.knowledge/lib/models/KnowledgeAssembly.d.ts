/**
 * KnowledgeAssembly Model
 * Implements Assembly Theory for knowledge management
 * An Assembly is an object together with its complete context and construction history
 */
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type TopicModel from '@refinio/one.models/lib/models/Chat/TopicModel.js';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel.js';
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
export interface KnowledgeContext {
    timeWindow: {
        start: Date;
        end: Date;
        granularity: 'minute' | 'hour' | 'day' | 'week' | 'month';
    };
    participants: SHA256IdHash<any>[];
    activeParticipant?: SHA256IdHash<any>;
    activeTopics: SHA256IdHash<any>[];
    activeSubjects: SHA256IdHash<any>[];
    language: string;
    formality: 'formal' | 'informal' | 'mixed';
    complexity: 'simple' | 'moderate' | 'complex';
    abstractionLevel: number;
}
export declare class KnowledgeAssembly {
    private topicModel;
    private leuteModel;
    private assemblies;
    private subjects;
    private keywords;
    private summaries;
    private currentContext;
    private currentAssembly;
    private assemblySteps;
    readonly onSubjectExtracted: OEvent<(subject: any) => void>;
    readonly onKeywordExtracted: OEvent<(keyword: any) => void>;
    readonly onSummaryGenerated: OEvent<(summary: any) => void>;
    readonly onAssemblyComplete: OEvent<(assembly: any) => void>;
    readonly onKnowledgeGraphUpdated: OEvent<(graph: any) => void>;
    constructor(topicModel: TopicModel, leuteModel: LeuteModel);
    init(): Promise<void>;
    /**
     * Process new messages in a topic to extract knowledge
     */
    processTopicUpdate(topicId: SHA256IdHash<any>): Promise<void>;
    /**
     * Extract subjects from messages
     */
    private extractSubjects;
    /**
     * Extract keywords from messages
     */
    private extractKeywords;
    /**
     * Build knowledge graph from current state
     */
    private buildKnowledgeGraph;
    /**
     * Record an assembly step
     */
    private recordAssemblyStep;
    /**
     * Calculate complexity of an assembled object
     */
    private calculateComplexity;
    /**
     * Helper to extract noun phrases (simplified)
     */
    private extractNounPhrases;
    /**
     * Update context based on current activity
     */
    private updateContext;
    private generateSummary;
    private createOrUpdateAssembly;
    private updateIndices;
    private loadExistingAssemblies;
}
export default KnowledgeAssembly;
//# sourceMappingURL=KnowledgeAssembly.d.ts.map
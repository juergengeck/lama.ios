/**
 * KnowledgeAssembly Model
 * Implements Assembly Theory for knowledge management
 * An Assembly is an object together with its complete context and construction history
 */
import { OEvent } from '@refinio/one.models/lib/misc/OEvent.js';
export class KnowledgeAssembly {
    constructor(topicModel, leuteModel) {
        // Assembled knowledge
        this.assemblies = new Map();
        this.subjects = new Map();
        this.keywords = new Map();
        this.summaries = new Map();
        // Current context
        this.currentContext = null;
        // Assembly in progress
        this.currentAssembly = null;
        this.assemblySteps = [];
        // Events
        this.onSubjectExtracted = new OEvent();
        this.onKeywordExtracted = new OEvent();
        this.onSummaryGenerated = new OEvent();
        this.onAssemblyComplete = new OEvent();
        this.onKnowledgeGraphUpdated = new OEvent();
        this.topicModel = topicModel;
        this.leuteModel = leuteModel;
    }
    async init() {
        try {
            // Load existing assemblies
            await this.loadExistingAssemblies();
            // Set up topic monitoring
            // TODO: Hook into topic message events when available
            // this.topicModel.onMessagesUpdated.listen(async (topicId: SHA256IdHash<any>) => {
            //   await this.processTopicUpdate(topicId)
            // })
        }
        catch (error) {
            console.error('[KnowledgeAssembly] Initialization failed:', error);
            throw error;
        }
    }
    /**
     * Process new messages in a topic to extract knowledge
     */
    async processTopicUpdate(topicId) {
        try {
            console.log(`[KnowledgeAssembly] Processing topic: ${topicId}`);
            // Get topic messages
            const topicRoom = await this.topicModel.enterTopicRoom(topicId);
            const messages = await topicRoom.retrieveAllMessages();
            console.log(`[KnowledgeAssembly] Found ${messages.length} messages in topic`);
            // Create basic assembly for this topic
            // This is a minimal implementation - full knowledge extraction will be added later
            const assembly = {
                id: `assembly-${topicId}`,
                topicId: topicId,
                title: `Knowledge Assembly for ${topicId}`,
                description: `Automatically created assembly for chat topic`,
                createdAt: new Date(),
                updatedAt: new Date(),
                steps: [],
                keywords: [],
                subjects: [],
                messageCount: messages.length
            };
            console.log('[KnowledgeAssembly] Created assembly:', assembly.id);
            // Fire completion event so AssemblyManager can create Supply
            this.onAssemblyComplete.emit(assembly);
            console.log('[KnowledgeAssembly] Assembly complete event emitted');
        }
        catch (error) {
            console.error('[KnowledgeAssembly] Processing failed:', error);
            throw error;
        }
    }
    /**
     * Extract subjects from messages
     */
    async extractSubjects(messages, topicId) {
        const subjects = [];
        // Use AI to identify subjects (simplified for now)
        // In production, this would use NLP/LLM to identify coherent topics
        const subjectMap = new Map();
        for (const message of messages) {
            // Simple keyword-based subject extraction
            const words = message.content.split(/\s+/);
            const nounPhrases = this.extractNounPhrases(words);
            for (const phrase of nounPhrases) {
                if (!subjectMap.has(phrase)) {
                    subjectMap.set(phrase, {
                        title: phrase,
                        description: `Discussion about ${phrase}`,
                        topicIds: [topicId],
                        childSubjectIds: [],
                        firstMentioned: message.timestamp,
                        lastMentioned: message.timestamp,
                        mentionCount: 1,
                        relevanceScore: 0.5,
                        contextSnippets: [{
                                topicId,
                                messageId: message.id,
                                snippet: message.content.substring(0, 200),
                                timestamp: message.timestamp
                            }]
                    });
                }
                else {
                    const existing = subjectMap.get(phrase);
                    existing.mentionCount++;
                    existing.lastMentioned = message.timestamp;
                    existing.relevanceScore = Math.min(1, existing.relevanceScore + 0.1);
                }
            }
        }
        // Create Subject objects
        for (const [title, data] of subjectMap) {
            if (data.mentionCount > 2) { // Only subjects mentioned multiple times
                // TODO: Use createVersionedObject from ONE.core to create actual Subject objects
                const subject = { ...data, id: `subject-${Date.now()}` };
                subjects.push(subject);
                this.subjects.set(subject.id, subject);
                this.onSubjectExtracted.emit(subject);
            }
        }
        return subjects;
    }
    /**
     * Extract keywords from messages
     */
    async extractKeywords(messages, topicId) {
        const keywords = [];
        // Simplified keyword extraction
        const keywordFrequency = new Map();
        for (const message of messages) {
            const words = message.content.toLowerCase().split(/\W+/);
            for (const word of words) {
                if (word.length > 4) { // Simple filter
                    keywordFrequency.set(word, (keywordFrequency.get(word) || 0) + 1);
                }
            }
        }
        // Create Keyword objects for frequent terms
        for (const [word, frequency] of keywordFrequency) {
            if (frequency > 3) {
                const keywordData = {
                    keyword: word,
                    normalizedForm: word.toLowerCase(),
                    type: 'concept',
                    subjectIds: [],
                    relatedKeywordIds: [],
                    synonymIds: [],
                    frequency,
                    contexts: [],
                    language: 'en',
                    extractedAt: new Date(),
                    lastUpdated: new Date()
                };
                // TODO: Use createVersionedObject from ONE.core to create actual Keyword objects
                const keyword = { ...keywordData, id: `keyword-${Date.now()}` };
                keywords.push(keyword);
                this.keywords.set(keyword.id, keyword);
                this.onKeywordExtracted.emit(keyword);
            }
        }
        return keywords;
    }
    /**
     * Build knowledge graph from current state
     */
    buildKnowledgeGraph() {
        const nodes = [];
        const edges = [];
        // Add subjects as nodes
        for (const [id, subject] of this.subjects) {
            nodes.push({
                id,
                type: 'subject',
                label: subject.title,
                weight: subject.relevanceScore
            });
            // Add edges between related subjects
            for (const childId of subject.childSubjectIds) {
                edges.push({
                    source: id,
                    target: childId,
                    relationship: 'parent-child',
                    strength: 0.8
                });
            }
        }
        // Add keywords as nodes
        for (const [id, keyword] of this.keywords) {
            nodes.push({
                id,
                type: 'keyword',
                label: keyword.keyword,
                weight: keyword.frequency / 100
            });
            // Connect keywords to subjects
            for (const subjectId of keyword.subjectIds) {
                edges.push({
                    source: id,
                    target: subjectId,
                    relationship: 'describes',
                    strength: 0.6
                });
            }
        }
        return { nodes, edges };
    }
    /**
     * Record an assembly step
     */
    recordAssemblyStep(step) {
        this.assemblySteps.push(step);
    }
    /**
     * Calculate complexity of an assembled object
     */
    calculateComplexity(object) {
        // Simplified complexity calculation
        // In practice, this would use Assembly Theory metrics
        let complexity = 1;
        if ('mentionCount' in object) {
            complexity += Math.log(object.mentionCount);
        }
        if ('childSubjectIds' in object) {
            complexity += object.childSubjectIds.length * 0.5;
        }
        return complexity;
    }
    /**
     * Helper to extract noun phrases (simplified)
     */
    extractNounPhrases(words) {
        const phrases = [];
        // Very simple bigram extraction
        for (let i = 0; i < words.length - 1; i++) {
            if (words[i].length > 3 && words[i + 1].length > 3) {
                phrases.push(`${words[i]} ${words[i + 1]}`);
            }
        }
        return phrases;
    }
    /**
     * Update context based on current activity
     */
    updateContext(topicId, messages) {
        const now = new Date();
        const earliest = messages[0]?.timestamp || now;
        this.currentContext = {
            timeWindow: {
                start: earliest,
                end: now,
                granularity: 'hour'
            },
            participants: [...new Set(messages.map(m => m.author))],
            activeTopics: [topicId],
            activeSubjects: Array.from(this.subjects.keys()).slice(-5),
            language: 'en',
            formality: 'informal',
            complexity: 'moderate',
            abstractionLevel: 0.5
        };
    }
    // Additional methods would include:
    // - generateSummary()
    // - createOrUpdateAssembly()
    // - updateIndices()
    // - loadExistingAssemblies()
    // - queryKnowledge()
    // - getRelatedSubjects()
    // - predictNextSubjects()
    async generateSummary(topicId, subjects) {
        // Placeholder for summary generation
        console.log('[KnowledgeAssembly] Would generate summary for topic:', topicId);
    }
    async createOrUpdateAssembly(topicId, knowledgeGraph) {
        // Placeholder for assembly creation
        console.log('[KnowledgeAssembly] Would create/update assembly for topic:', topicId);
    }
    async updateIndices() {
        // Placeholder for index updates
        console.log('[KnowledgeAssembly] Would update indices');
    }
    async loadExistingAssemblies() {
        // Placeholder for loading existing assemblies
        console.log('[KnowledgeAssembly] Would load existing assemblies');
    }
}
export default KnowledgeAssembly;

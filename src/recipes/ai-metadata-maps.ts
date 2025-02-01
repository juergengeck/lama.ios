/**
 * Reverse maps for AI metadata
 * These maps allow efficient lookup of AI models by various properties
 */

// Reverse maps for AIMetadata
export const AIMetadataReverseMap = new Map([
    ['AIMetadata', new Set([
        'personId',    // Track models by person
        'someoneId',   // Track models by AI identity
        'modelType',   // Track local vs cloud models
        'architecture', // Track models by architecture
        'filename',    // Track models by filename
        'deleted'      // Track deleted models
    ])]
]);

// Reverse maps for ID objects
export const AIMetadataIdReverseMap = new Map([
    ['AIMetadata', new Set([
        'name'  // Track models by name (ID property)
    ])]
]); 
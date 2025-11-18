/**
 * Cube Type Definitions
 *
 * TypeScript interfaces for all cube.core entities using ONE.core branded types
 * for type safety. These correspond to the recipes defined in src/recipes/.
 */

import type {SHA256Hash, SHA256IdHash} from '@refinio/one.core/lib/util/type-checks.js';

// ============================================================================
// Foundational Matching Primitives
// ============================================================================

/**
 * Trust levels for filtering supply
 *
 * Trust is verified through identity and verifiable credentials, not arbitrary labels.
 * - "me": Private - owner only
 * - "trusted": Verified through credentials
 * - "group": Group membership verified
 * - "public": No restrictions
 */
export type TrustLevel = 'me' | 'trusted' | 'group' | 'public';

/**
 * Verifiable Credential reference
 *
 * Cryptographic proof of claims (identity, group membership, capabilities, etc.)
 * Credentials are verified during matching against Demand requirements.
 */
export interface VerifiableCredential {
    /** Type of credential (e.g., "GroupMembership", "Identity", "Capability") */
    type: string;

    /** Credential data hash or reference */
    credentialHash: string;  // SHA256Hash

    /** Issuer identity */
    issuer: string;  // SHA256IdHash<Person>

    /** Issuance timestamp */
    issued: number;

    /** Optional expiration timestamp */
    expires?: number;
}

/**
 * Supply - What is offered/available
 *
 * Domain-agnostic structure representing capabilities, knowledge, or resources.
 * Provides credentials that prove identity and capabilities for trust-based matching.
 *
 * Examples by domain:
 * - "conversation": Past conversation knowledge (Subject ID hashes)
 * - "capability": LLM model capabilities, tool availability
 * - "memory": Stored memories, learned patterns
 * - "tool": MCP tool capabilities
 * - "identity": Trust relationships, credentials
 *
 * Trust is proven through:
 * - ownerId: Who created/owns this supply
 * - verifiableCredentials: Cryptographic proof of claims
 */
export interface Supply {
    /** Domain identifier - what type of supply/demand this is */
    domain: string;

    /** Thematic keyword combinations (e.g., "climate-policy") - SHA256 hashes */
    subjects: string[];  // Array of SHA256Hash strings

    /** Atomic concepts for matching (denormalized) - SHA256 hashes */
    keywords: string[];  // Array of SHA256Hash strings

    /** Optional: Owner/creator of this supply */
    ownerId?: string;  // SHA256IdHash<Person>

    /** Optional: Verifiable credentials proving identity/capabilities */
    verifiableCredentials?: VerifiableCredential[];
}

/**
 * Demand - What is needed/requested
 *
 * Domain-agnostic structure representing requirements or needs.
 * Specifies requirements that Supply must meet through credential verification.
 *
 * Trust-aware matching rules:
 * - Demand specifies requirements (trustLevel, groupHash)
 * - Supply provides credentials to prove it meets requirements
 * - Matching verifies Supply credentials against Demand requirements
 *
 * Filtering logic:
 * 1. domain must match
 * 2. If groupHash specified, verify Supply owner is in that group
 * 3. If trustLevel specified, verify Supply credentials meet that level
 * 4. Keyword overlap (Jaccard similarity)
 */
export interface Demand {
    /** Domain identifier - must match Supply.domain for matching */
    domain: string;

    /** Keywords for matching available supply - SHA256 hashes */
    keywords: string[];  // Array of SHA256Hash strings

    /** Optional: Required trust level for supply */
    trustLevel?: TrustLevel;

    /** Optional: Filter to specific group (verify owner is member) */
    groupHash?: string;  // SHA256IdHash<Group>
}

// ============================================================================
// Core Entities
// ============================================================================

/**
 * CubeObject - Associates a ONE object with dimensional metadata
 *
 * Links a data object (oneObjectHash) with dimensional values (who/where/when/custom).
 * Versioned entity with ID = oneObjectHash.
 */
export interface CubeObject {
    $type$: 'CubeObject';
    oneObjectHash: SHA256Hash; // The "what" - the data object
    dimensionValues: SHA256Hash<DimensionValue>[]; // All dimension values
    created: number; // Unix timestamp
    creator?: SHA256IdHash; // Person who created (optional)
}

/**
 * Dimension - Defines a dimension (standard or custom)
 *
 * Defines the schema and properties of a dimension. Standard dimensions
 * (who/where/when) are provided by dimensional packages. Custom dimensions
 * are created at runtime.
 */
export interface Dimension {
    $type$: 'Dimension';
    name: string; // e.g., "who", "where", "when", "project"
    dataType: DimensionDataType; // Value type
    standard: boolean; // True for who/where/when
    shared: boolean; // Whether to sync via CHUM
    packageName?: string; // e.g., "someone.core"
}

/**
 * DimensionValue - Stores a specific value for a dimension
 *
 * Represents a concrete value for a dimension. Each CubeObject has one
 * DimensionValue per dimension.
 */
export interface DimensionValue {
    $type$: 'DimensionValue';
    dimensionHash: SHA256Hash<Dimension>; // Which dimension
    value: any; // The actual value (type matches dimension.dataType)
    valueHash?: SHA256Hash; // Content hash for complex values
    created: number; // Unix timestamp
}

// ============================================================================
// Dimension Data Types
// ============================================================================

/**
 * Valid data types for dimension values
 */
export type DimensionDataType = 'string' | 'number' | 'boolean' | 'hash' | 'object';

// ============================================================================
// Query Types
// ============================================================================

/**
 * Query criteria for multi-dimensional queries
 */
export interface QueryCriteria {
    [dimensionName: string]: DimensionCriterion;
}

/**
 * Criterion for a single dimension
 */
export interface DimensionCriterion {
    operator: QueryOperator;
    value?: any;
    start?: any;
    end?: any;
    center?: {lat: number; lng: number};
    radiusMeters?: number;
    pattern?: string;
}

/**
 * Query operators
 */
export type QueryOperator =
    | 'equals' // Exact match
    | 'range' // Numeric/time range
    | 'contains' // Substring/array membership
    | 'wildcard' // Pattern matching
    | 'proximity'; // Spatial queries

/**
 * Query result (return value from queries)
 */
export interface QueryResult {
    objects: CubeObject[];
    count: number;
    executionTimeMs: number;
}

/**
 * StoredQueryResult - Persisted query execution as a ONE object
 *
 * Stores the query criteria, results, and execution metadata as a versioned
 * ONE object. Enables query result reuse, caching, and history tracking.
 * Also tracks index enrichment performed during query execution.
 *
 * Versioned entity with ID computed from queryCriteria.
 */
export interface StoredQueryResult {
    $type$: 'QueryResult';
    queryCriteria: string; // JSON-serialized query criteria (stable ID)
    resultHashes: SHA256Hash<CubeObject>[]; // Matching CubeObject hashes
    resultCount: number; // Number of results
    executionTime: number; // Execution duration in milliseconds
    timestamp: number; // Unix timestamp when executed
    enrichedNodes?: SHA256Hash[]; // Nodes created during enrichment
    dimensionsQueried: string[]; // Dimension names used in query
}

// ============================================================================
// Dimension Instance Interface
// ============================================================================

/**
 * Interface that all dimension implementations must provide
 *
 * This allows cube.core to work with any dimension (time, person, space, custom)
 * in a uniform way.
 */
export interface DimensionInstance {
    /**
     * Initialize the dimension (register recipes, etc.)
     */
    init(): Promise<void>;

    /**
     * Get the dimension's hash
     */
    getDimensionHash(): Promise<SHA256Hash<Dimension>>;

    /**
     * Index an object with a value for this dimension
     */
    index(objectHash: SHA256Hash, value: any): Promise<SHA256Hash<DimensionValue>>;

    /**
     * Query objects by this dimension
     */
    query(criterion: DimensionCriterion): Promise<SHA256Hash[]>;

    /**
     * Get dimension value hash for a specific value
     */
    getValueHash(value: any): Promise<SHA256Hash<DimensionValue>>;
}

// ============================================================================
// Storage Configuration
// ============================================================================

/**
 * Configuration for CubeStorage
 */
export interface CubeStorageConfig {
    dimensions?: {
        [name: string]: DimensionInstance;
    };
    autoCapture?: string[]; // Dimensions to auto-capture (e.g., ['when', 'who'])
    matchThreshold?: number; // For matching (0.0-1.0, default 0.7)
}

/**
 * Dimensional metadata for storing objects
 */
export interface DimensionalMetadata {
    [dimensionName: string]: any;
}

// ============================================================================
// Cost Estimation
// ============================================================================

/**
 * Cost estimate for a dimension query
 */
export interface QueryCost {
    dimension: string;
    estimatedResultCount: number;
    selectivity: number; // 0.0 (not selective) to 1.0 (very selective)
}

/**
 * Query execution plan
 */
export interface QueryPlan {
    orderedCriteria: DimensionCriterion[];
    costs: QueryCost[];
    strategy: 'sequential' | 'parallel';
}

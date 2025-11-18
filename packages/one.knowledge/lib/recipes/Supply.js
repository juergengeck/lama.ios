/**
 * Supply Recipe
 * Represents information/capabilities offered to the network with trust-based filtering
 * Based on the Assembly Design: Supply and Demand Infrastructure
 */
export const Supply = {
    $type$: 'Recipe',
    ownerId: 'SHA256IdHash',
    trustLevel: 'string',
    domain: 'string',
    subjects: ['SHA256IdHash'],
    keywords: ['SHA256IdHash'],
    description: {
        $type$: 'optional',
        type: 'string'
    },
    verifiableCredentials: {
        $type$: 'optional',
        type: [{
                type: 'string',
                issuer: 'string',
                issued: 'number',
                expires: {
                    $type$: 'optional',
                    type: 'number'
                },
                claims: 'any',
                proof: {
                    type: 'string',
                    created: 'number',
                    proofValue: 'string'
                }
            }]
    },
    reputationScore: {
        $type$: 'optional',
        type: 'number'
    },
    allowedIdentities: {
        $type$: 'optional',
        type: ['SHA256IdHash']
    },
    blockedIdentities: {
        $type$: 'optional',
        type: ['SHA256IdHash']
    },
    createdAt: 'Date',
    updatedAt: 'Date',
    expiresAt: {
        $type$: 'optional',
        type: 'Date'
    },
    accessCount: {
        $type$: 'optional',
        type: 'number'
    },
    matchCount: {
        $type$: 'optional',
        type: 'number'
    },
    version: 'number',
    status: 'string'
};
/**
 * Helper functions for Supply
 */
/**
 * Check if an identity can access this supply based on trust level
 */
export function canAccessSupply(supply, requesterId, requesterTrustLevel) {
    // Check blocklist
    if (supply.blockedIdentities?.includes(requesterId)) {
        return false;
    }
    // Check whitelist (if present, only whitelisted can access)
    if (supply.allowedIdentities && supply.allowedIdentities.length > 0) {
        return supply.allowedIdentities.includes(requesterId);
    }
    // Trust level hierarchy: me > high > medium > low
    const trustHierarchy = {
        me: 4,
        high: 3,
        medium: 2,
        low: 1
    };
    // Requester must have equal or higher trust
    return trustHierarchy[requesterTrustLevel] >= trustHierarchy[supply.trustLevel];
}
/**
 * Check if supply is valid (not expired, active status)
 */
export function isSupplyValid(supply) {
    if (supply.status !== 'active') {
        return false;
    }
    if (supply.expiresAt && supply.expiresAt < new Date()) {
        return false;
    }
    return true;
}

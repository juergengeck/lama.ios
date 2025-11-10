/**
 * HTTP Transport Adapter - Browser/Node.js HTTP Client
 *
 * Client-side adapter for HTTP transport.
 * Uses fetch API to communicate with HTTPTransportPlan server.
 *
 * Key features:
 * - Works in browser and Node.js (with node-fetch polyfill)
 * - Bearer token authentication
 * - Request/response validation
 * - Automatic retries (optional)
 * - Timeout support
 *
 * Usage:
 * ```typescript
 * const adapter = new HTTPTransportAdapter('http://localhost:3000/api', {
 *   authToken: 'your-token-here'
 * });
 *
 * const result = await adapter.invoke('chat:exportHistory', {
 *   topicId: 'topic-123',
 *   format: 'json'
 * });
 * ```
 */

import type { TransportAdapter, OperationResponse } from './TransportAdapter';

/**
 * HTTP Transport Adapter Configuration
 */
export interface HTTPTransportAdapterConfig {
    /** Base URL of the API server (e.g., 'http://localhost:3000/api') */
    baseUrl: string;

    /** Auth token for Bearer authentication */
    authToken?: string;

    /** Request timeout in milliseconds (default: 30000) */
    timeout?: number;

    /** Enable automatic retries on network errors (default: false) */
    retries?: number;

    /** Custom headers to include in all requests */
    headers?: Record<string, string>;

    /** Custom fetch implementation (for testing or Node.js) */
    fetch?: typeof fetch;
}

/**
 * HTTP Transport Adapter
 *
 * Implements TransportAdapter interface using HTTP/fetch.
 */
export class HTTPTransportAdapter implements TransportAdapter {
    private config: Required<Omit<HTTPTransportAdapterConfig, 'authToken' | 'headers'>> & {
        authToken?: string;
        headers?: Record<string, string>;
    };

    constructor(config: HTTPTransportAdapterConfig | string) {
        // Allow string shorthand for just baseUrl
        if (typeof config === 'string') {
            config = { baseUrl: config };
        }

        this.config = {
            baseUrl: config.baseUrl.replace(/\/$/, ''), // Remove trailing slash
            authToken: config.authToken,
            timeout: config.timeout ?? 30000,
            retries: config.retries ?? 0,
            headers: config.headers,
            fetch: config.fetch ?? globalThis.fetch
        };

        if (!this.config.fetch) {
            throw new Error(
                'fetch is not available. Please provide a fetch implementation or use a polyfill.'
            );
        }
    }

    /**
     * Invoke an operation through HTTP
     */
    async invoke<TRequest = any, TResponse = any>(
        operation: string,
        request: TRequest
    ): Promise<OperationResponse<TResponse>> {
        const url = `${this.config.baseUrl}/operations/${operation}`;

        let lastError: Error | null = null;

        // Retry loop
        for (let attempt = 0; attempt <= this.config.retries; attempt++) {
            try {
                const response = await this.fetchWithTimeout(url, {
                    method: 'POST',
                    headers: this.buildHeaders(),
                    body: JSON.stringify(request)
                });

                const data = await response.json();

                // If HTTP error status, the response should still be a valid OperationResponse
                return data as OperationResponse<TResponse>;
            } catch (error) {
                lastError = error as Error;

                // Don't retry on last attempt
                if (attempt < this.config.retries) {
                    // Exponential backoff: 100ms, 200ms, 400ms, etc.
                    const delay = 100 * Math.pow(2, attempt);
                    await this.sleep(delay);
                    continue;
                }
            }
        }

        // All retries failed
        return {
            success: false,
            error: {
                code: 'NETWORK_ERROR',
                message: lastError?.message || 'Network request failed',
                details: {
                    url,
                    attempts: this.config.retries + 1
                }
            }
        };
    }

    /**
     * Subscribe to events (not supported in HTTP transport)
     */
    on(event: string, callback: (data: any) => void): () => void {
        console.warn('[HTTPTransportAdapter] Event subscriptions not supported in HTTP transport');
        // Return no-op unsubscribe
        return () => {};
    }

    /**
     * Get base URL for this adapter
     */
    getBaseUrl(): string {
        return this.config.baseUrl;
    }

    /**
     * Set auth token
     */
    setAuthToken(token: string | undefined): void {
        this.config.authToken = token;
    }

    /**
     * Fetch list of available operations
     */
    async listOperations(): Promise<Array<{ operation: string; description?: string }>> {
        const url = `${this.config.baseUrl}/operations`;

        try {
            const response = await this.fetchWithTimeout(url, {
                method: 'GET',
                headers: this.buildHeaders()
            });

            const data = await response.json();
            return data.operations || [];
        } catch (error) {
            console.error('[HTTPTransportAdapter] Failed to fetch operations:', error);
            return [];
        }
    }

    /**
     * Fetch OpenAPI schema
     */
    async getOpenAPISchema(): Promise<any> {
        const url = `${this.config.baseUrl}/openapi.json`;

        try {
            const response = await this.fetchWithTimeout(url, {
                method: 'GET',
                headers: this.buildHeaders()
            });

            return await response.json();
        } catch (error) {
            console.error('[HTTPTransportAdapter] Failed to fetch OpenAPI schema:', error);
            return null;
        }
    }

    /**
     * Health check
     */
    async healthCheck(): Promise<{ status: string; timestamp: string } | null> {
        const url = `${this.config.baseUrl}/health`;

        try {
            const response = await this.fetchWithTimeout(url, {
                method: 'GET',
                headers: this.buildHeaders()
            });

            return await response.json();
        } catch (error) {
            console.error('[HTTPTransportAdapter] Health check failed:', error);
            return null;
        }
    }

    /**
     * Build request headers
     */
    private buildHeaders(): Record<string, string> {
        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            ...this.config.headers
        };

        if (this.config.authToken) {
            headers['Authorization'] = `Bearer ${this.config.authToken}`;
        }

        return headers;
    }

    /**
     * Fetch with timeout
     */
    private async fetchWithTimeout(url: string, options: RequestInit): Promise<Response> {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.config.timeout);

        try {
            const response = await this.config.fetch(url, {
                ...options,
                signal: controller.signal
            });

            return response;
        } catch (error: any) {
            if (error.name === 'AbortError') {
                throw new Error(`Request timeout after ${this.config.timeout}ms`);
            }
            throw error;
        } finally {
            clearTimeout(timeoutId);
        }
    }

    /**
     * Sleep helper for retries
     */
    private sleep(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }
}

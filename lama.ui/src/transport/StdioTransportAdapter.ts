/**
 * Stdio Transport Adapter - Child Process Communication
 *
 * Client-side adapter that spawns a child process and communicates via stdio.
 * Useful for automation scripts and programmatic CLI usage.
 *
 * Key features:
 * - Spawns CLI process on demand
 * - Line-delimited JSON protocol
 * - Request/response correlation via requestId
 * - Automatic process lifecycle management
 * - Error handling and timeout support
 *
 * Usage:
 * ```typescript
 * const adapter = new StdioTransportAdapter({
 *   command: 'node',
 *   args: ['dist/cli.js'],
 *   development: true
 * });
 *
 * const result = await adapter.invoke('chat:exportHistory', {
 *   topicId: 'topic-123',
 *   format: 'json'
 * });
 * ```
 */

import { spawn, ChildProcess } from 'child_process';
import * as readline from 'readline';
import type { TransportAdapter, OperationResponse } from './TransportAdapter';

/**
 * Stdio Transport Adapter Configuration
 */
export interface StdioTransportAdapterConfig {
    /** Command to execute (e.g., 'node', 'lama-cli') */
    command: string;

    /** Arguments to pass to command (e.g., ['dist/cli.js', '--development']) */
    args?: string[];

    /** Working directory for child process */
    cwd?: string;

    /** Environment variables */
    env?: Record<string, string>;

    /** Auth token to pass to CLI */
    authToken?: string;

    /** Request timeout in milliseconds (default: 30000) */
    timeout?: number;

    /** Auto-restart process on error (default: false) */
    autoRestart?: boolean;

    /** Development mode (passed to CLI) */
    development?: boolean;
}

/**
 * Pending request tracker
 */
interface PendingRequest {
    requestId: string;
    resolve: (response: OperationResponse<any>) => void;
    reject: (error: Error) => void;
    timeout: NodeJS.Timeout;
}

/**
 * Stdio Transport Adapter
 *
 * Communicates with CLI process via stdin/stdout.
 */
export class StdioTransportAdapter implements TransportAdapter {
    private config: Required<Omit<StdioTransportAdapterConfig, 'cwd' | 'env' | 'authToken'>> & {
        cwd?: string;
        env?: Record<string, string>;
        authToken?: string;
    };

    private process?: ChildProcess;
    private rl?: readline.Interface;
    private pendingRequests = new Map<string, PendingRequest>();
    private requestCounter = 0;
    private isStarting = false;

    constructor(config: StdioTransportAdapterConfig) {
        this.config = {
            command: config.command,
            args: config.args ?? [],
            cwd: config.cwd,
            env: config.env,
            authToken: config.authToken,
            timeout: config.timeout ?? 30000,
            autoRestart: config.autoRestart ?? false,
            development: config.development ?? false
        };

        // Add development flag if enabled
        if (this.config.development && !this.config.args.includes('--development')) {
            this.config.args.push('--development');
        }
    }

    /**
     * Invoke an operation through CLI process
     */
    async invoke<TRequest = any, TResponse = any>(
        operation: string,
        request: TRequest
    ): Promise<OperationResponse<TResponse>> {
        // Ensure process is started
        if (!this.process || this.process.killed) {
            await this.start();
        }

        // Generate unique request ID
        const requestId = `req-${++this.requestCounter}-${Date.now()}`;

        // Build stdio request
        const stdioRequest = {
            operation,
            request,
            requestId,
            authToken: this.config.authToken
        };

        // Create promise for response
        return new Promise<OperationResponse<TResponse>>((resolve, reject) => {
            // Setup timeout
            const timeout = setTimeout(() => {
                this.pendingRequests.delete(requestId);
                reject(new Error(`Request timeout after ${this.config.timeout}ms`));
            }, this.config.timeout);

            // Track pending request
            this.pendingRequests.set(requestId, {
                requestId,
                resolve,
                reject,
                timeout
            });

            // Send request to stdin
            try {
                this.process!.stdin!.write(JSON.stringify(stdioRequest) + '\n');
            } catch (error) {
                clearTimeout(timeout);
                this.pendingRequests.delete(requestId);
                reject(error);
            }
        });
    }

    /**
     * Subscribe to events (not supported in stdio transport)
     */
    on(event: string, callback: (data: any) => void): () => void {
        console.warn('[StdioTransportAdapter] Event subscriptions not supported in stdio transport');
        return () => {};
    }

    /**
     * Start the CLI process
     */
    private async start(): Promise<void> {
        if (this.isStarting) {
            // Wait for existing start to complete
            await new Promise(resolve => setTimeout(resolve, 100));
            return this.start();
        }

        if (this.process && !this.process.killed) {
            return; // Already running
        }

        this.isStarting = true;

        try {
            // Spawn child process
            this.process = spawn(this.config.command, this.config.args, {
                cwd: this.config.cwd,
                env: { ...process.env, ...this.config.env },
                stdio: ['pipe', 'pipe', 'pipe']
            });

            // Setup readline for stdout
            this.rl = readline.createInterface({
                input: this.process.stdout!,
                terminal: false
            });

            // Handle responses
            this.rl.on('line', (line) => {
                this.handleResponse(line);
            });

            // Handle stderr (for debugging)
            this.process.stderr!.on('data', (data) => {
                // Log stderr to console (CLI logs go here)
                if (process.env.STDIO_ADAPTER_DEBUG) {
                    console.error('[CLI stderr]', data.toString());
                }
            });

            // Handle process exit
            this.process.on('exit', (code, signal) => {
                console.error('[StdioTransportAdapter] Process exited:', { code, signal });

                // Reject all pending requests
                for (const pending of this.pendingRequests.values()) {
                    clearTimeout(pending.timeout);
                    pending.reject(new Error(`Process exited with code ${code}`));
                }
                this.pendingRequests.clear();

                // Auto-restart if enabled
                if (this.config.autoRestart && code !== 0) {
                    console.log('[StdioTransportAdapter] Auto-restarting process...');
                    setTimeout(() => this.start(), 1000);
                }
            });

            // Handle process errors
            this.process.on('error', (error) => {
                console.error('[StdioTransportAdapter] Process error:', error);

                // Reject all pending requests
                for (const pending of this.pendingRequests.values()) {
                    clearTimeout(pending.timeout);
                    pending.reject(error);
                }
                this.pendingRequests.clear();
            });
        } finally {
            this.isStarting = false;
        }
    }

    /**
     * Stop the CLI process
     */
    async stop(): Promise<void> {
        if (!this.process || this.process.killed) {
            return;
        }

        // Close stdin to signal end of input
        this.process.stdin!.end();

        // Wait for process to exit
        await new Promise<void>((resolve) => {
            this.process!.once('exit', () => resolve());

            // Force kill after timeout
            setTimeout(() => {
                if (this.process && !this.process.killed) {
                    this.process.kill('SIGKILL');
                }
                resolve();
            }, 5000);
        });

        this.process = undefined;
        this.rl = undefined;
    }

    /**
     * Handle response from stdout
     */
    private handleResponse(line: string): void {
        if (!line.trim()) {
            return;
        }

        let response: any;

        try {
            response = JSON.parse(line);
        } catch (error) {
            console.error('[StdioTransportAdapter] Failed to parse response:', line);
            return;
        }

        // Find pending request by requestId
        const requestId = response.requestId;
        if (!requestId) {
            // Response without requestId (shouldn't happen, but handle gracefully)
            console.warn('[StdioTransportAdapter] Response without requestId:', response);
            return;
        }

        const pending = this.pendingRequests.get(requestId);
        if (!pending) {
            // Response for unknown request (probably timed out)
            console.warn('[StdioTransportAdapter] Response for unknown request:', requestId);
            return;
        }

        // Clear timeout and resolve
        clearTimeout(pending.timeout);
        this.pendingRequests.delete(requestId);
        pending.resolve(response);
    }

    /**
     * Get process status
     */
    isRunning(): boolean {
        return !!this.process && !this.process.killed;
    }

    /**
     * Get pending request count
     */
    getPendingCount(): number {
        return this.pendingRequests.size;
    }

    /**
     * Set auth token
     */
    setAuthToken(token: string | undefined): void {
        this.config.authToken = token;
    }
}

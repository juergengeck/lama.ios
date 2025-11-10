# Quickstart Guide: Unified Plan System Architecture

**Feature**: 008-unified-plan-system
**Date**: 2025-11-07

## Overview

This guide shows you how to work with the Unified Plan System Architecture - creating plans, registering them, and using them across different platforms.

---

## 1. Create a New Atomic Plan

Atomic plans are single-purpose business logic classes in `*.core` packages.

**File**: `chat.core/plans/ExportPlan.ts`

```typescript
import type { SHA256IdHash } from '@refinio/one.core';
import { PlanError } from '@refinio/api/errors';
import { z } from 'zod';

// Define request/response schemas
export const ExportHistoryRequestSchema = z.object({
  topicId: z.string(),
  format: z.enum(['json', 'markdown', 'html'])
});

export type ExportHistoryRequest = z.infer<typeof ExportHistoryRequestSchema>;

export const ExportHistoryResponseSchema = z.object({
  data: z.string(), // Exported content
  filename: z.string()
});

export type ExportHistoryResponse = z.infer<typeof ExportHistoryResponseSchema>;

// Implement the plan
export class ExportPlan {
  constructor(private oneCore: any) {}

  async exportHistory(
    request: ExportHistoryRequest,
    context?: PlanContext
  ): Promise<ExportHistoryResponse> {
    const topic = await this.oneCore.getTopic(request.topicId);

    if (!topic) {
      throw new PlanError(`Topic not found: ${request.topicId}`, 'TOPIC_NOT_FOUND');
    }

    // Get messages
    const messages = await this.oneCore.getMessages(request.topicId);

    // Format based on requested format
    let data: string;
    switch (request.format) {
      case 'json':
        data = JSON.stringify(messages, null, 2);
        break;
      case 'markdown':
        data = messages.map(m => `## ${m.author}\n${m.content}\n`).join('\n');
        break;
      case 'html':
        data = `<html><body>${messages.map(m => `<div><b>${m.author}</b>: ${m.content}</div>`).join('')}</body></html>`;
        break;
    }

    return {
      data,
      filename: `export-${request.topicId}.${request.format}`
    };
  }
}
```

---

## 2. Register the Plan

Plans are registered at platform initialization.

**File**: `lama.electron/main/index.ts`

```typescript
import { PlanRegistry } from '@refinio/api';
import { ExportPlan, ExportHistoryRequestSchema, ExportHistoryResponseSchema } from '@chat/core/plans/ExportPlan';
import { ChatPlan, SendMessageRequestSchema, SendMessageResponseSchema } from '@chat/core/plans/ChatPlan';

// Initialize registry
const registry = new PlanRegistry();

// Create plan instances
const chatPlan = new ChatPlan(nodeOneCore);
const exportPlan = new ExportPlan(nodeOneCore);

// Register operations
registry.register({
  domain: 'chat',
  method: 'sendMessage',
  plan: chatPlan,
  requestSchema: SendMessageRequestSchema,
  responseSchema: SendMessageResponseSchema,
  version: '1.0.0',
  requiredCapability: 'chat:send',
  description: 'Send a message to a topic'
});

registry.register({
  domain: 'chat',
  method: 'exportHistory',
  plan: exportPlan,
  requestSchema: ExportHistoryRequestSchema,
  responseSchema: ExportHistoryResponseSchema,
  version: '1.0.0',
  requiredCapability: 'chat:read',
  description: 'Export topic history in various formats'
});
```

---

## 3. Set Up Transport (Electron IPC Example)

**File**: `lama.electron/main/index.ts` (continued)

```typescript
import { IPCTransportPlan } from '@refinio/api/transports/IPCTransportPlan';

// Initialize IPC transport
const ipcTransport = new IPCTransportPlan(registry);
await ipcTransport.start();
```

**File**: `packages/refinio.api/src/transports/IPCTransportPlan.ts`

```typescript
import { ipcMain } from 'electron';
import { TransportPlan } from '../TransportPlan';

export class IPCTransportPlan extends TransportPlan {
  async start(): Promise<void> {
    // Register universal IPC handler
    ipcMain.handle('plan:invoke', async (event, operation: string, request: any) => {
      try {
        // Extract auth from Electron session
        const auth = this.extractAuthFromSession(event);

        const context = {
          auth,
          requestId: Math.random().toString(36),
          timestamp: Date.now()
        };

        const result = await this.registry.invoke(operation, request, context);

        return { success: true, result };
      } catch (error) {
        return { success: false, error: this.formatError(error) };
      }
    });
  }

  async stop(): Promise<void> {
    ipcMain.removeHandler('plan:invoke');
  }

  protected async extractAuthFromSession(event: any): Promise<AuthContext> {
    // Get user from Electron session
    // ...
  }
}
```

---

## 4. Use in Renderer (React)

**File**: `lama.ui/src/hooks/useLamaClient.tsx`

```typescript
import React, { createContext, useContext } from 'react';
import type { TransportAdapter } from '../transport/TransportAdapter';

const TransportContext = createContext<TransportAdapter | null>(null);

export function TransportProvider({
  adapter,
  children
}: {
  adapter: TransportAdapter;
  children: React.ReactNode;
}) {
  return (
    <TransportContext.Provider value={adapter}>
      {children}
    </TransportContext.Provider>
  );
}

export function useLamaClient() {
  const adapter = useContext(TransportContext);

  if (!adapter) {
    throw new Error('useLamaClient must be used within TransportProvider');
  }

  return {
    chat: {
      sendMessage: (request: SendMessageRequest) =>
        adapter.invoke<SendMessageRequest, SendMessageResponse>('chat:sendMessage', request),

      exportHistory: (request: ExportHistoryRequest) =>
        adapter.invoke<ExportHistoryRequest, ExportHistoryResponse>('chat:exportHistory', request)
    }
  };
}
```

**File**: `lama.electron/renderer/src/main.tsx`

```typescript
import { TransportProvider } from '@lama/ui/hooks/useLamaClient';
import { IPCTransportAdapter } from '@lama/ui/transport/IPCTransportAdapter';
import { App } from '@lama/ui/App';

const adapter = new IPCTransportAdapter();

root.render(
  <TransportProvider adapter={adapter}>
    <App />
  </TransportProvider>
);
```

**File**: `lama.ui/src/transport/IPCTransportAdapter.ts`

```typescript
export class IPCTransportAdapter implements TransportAdapter {
  async invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<TResponse> {
    const response = await window.electronAPI.invoke('plan:invoke', operation, request);

    if (!response.success) {
      throw new Error(response.error.message);
    }

    return response.result;
  }
}
```

**File**: `lama.ui/src/components/ChatExport.tsx`

```typescript
import { useLamaClient } from '../hooks/useLamaClient';

export function ChatExport({ topicId }: { topicId: string }) {
  const client = useLamaClient();

  const handleExport = async (format: 'json' | 'markdown' | 'html') => {
    const result = await client.chat.exportHistory({ topicId, format });

    // Download file
    const blob = new Blob([result.data], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.filename;
    a.click();
  };

  return (
    <div>
      <button onClick={() => handleExport('json')}>Export JSON</button>
      <button onClick={() => handleExport('markdown')}>Export Markdown</button>
      <button onClick={() => handleExport('html')}>Export HTML</button>
    </div>
  );
}
```

---

## 5. Write Unit Tests

**File**: `chat.core/plans/ExportPlan.test.ts`

```typescript
import { describe, it, expect, vi } from 'vitest';
import { ExportPlan } from './ExportPlan';

describe('ExportPlan', () => {
  it('should export history as JSON', async () => {
    const mockOneCore = {
      getTopic: vi.fn().mockResolvedValue({ id: 'topic-123' }),
      getMessages: vi.fn().mockResolvedValue([
        { author: 'Alice', content: 'Hello' },
        { author: 'Bob', content: 'Hi there' }
      ])
    };

    const exportPlan = new ExportPlan(mockOneCore);

    const result = await exportPlan.exportHistory({
      topicId: 'topic-123',
      format: 'json'
    });

    expect(result.filename).toBe('export-topic-123.json');
    expect(JSON.parse(result.data)).toEqual([
      { author: 'Alice', content: 'Hello' },
      { author: 'Bob', content: 'Hi there' }
    ]);
  });

  it('should throw when topic not found', async () => {
    const mockOneCore = {
      getTopic: vi.fn().mockResolvedValue(null)
    };

    const exportPlan = new ExportPlan(mockOneCore);

    await expect(
      exportPlan.exportHistory({ topicId: 'missing', format: 'json' })
    ).rejects.toThrow('Topic not found');
  });
});
```

---

## 6. Write Integration Tests

**File**: `test/integration/008-unified-plan-system/test-export-plan.js`

```javascript
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { PlanRegistry } from '../../../packages/refinio.api/src/PlanRegistry.js';
import { ExportPlan } from '../../../chat.core/plans/ExportPlan.js';
import { createOneInstance, shutdownOneInstance } from '../helpers/one-instance.js';

describe('ExportPlan Integration', () => {
  let oneInstance;
  let registry;

  before(async () => {
    oneInstance = await createOneInstance({ tmpDir: '/tmp/test-export' });
    registry = new PlanRegistry();

    const exportPlan = new ExportPlan(oneInstance);

    registry.register({
      domain: 'chat',
      method: 'exportHistory',
      plan: exportPlan,
      requestSchema: ExportHistoryRequestSchema,
      responseSchema: ExportHistoryResponseSchema,
      version: '1.0.0'
    });

    // Create test topic and messages
    await oneInstance.createTopic('test-topic');
    await oneInstance.addMessage('test-topic', { author: 'Test', content: 'Message 1' });
    await oneInstance.addMessage('test-topic', { author: 'Test', content: 'Message 2' });
  });

  after(async () => {
    await shutdownOneInstance(oneInstance);
  });

  it('should export via registry', async () => {
    const result = await registry.invoke('chat:exportHistory', {
      topicId: 'test-topic',
      format: 'json'
    });

    assert.ok(result.data);
    assert.strictEqual(result.filename, 'export-test-topic.json');

    const messages = JSON.parse(result.data);
    assert.strictEqual(messages.length, 2);
    assert.strictEqual(messages[0].content, 'Message 1');
  });
});
```

---

## 7. Create a Coordination Plan

Coordination plans orchestrate multiple atomic plans.

**File**: `packages/refinio.api/src/coordination/ConversationPlan.ts`

```typescript
import { CoordinationPlan } from '../CoordinationPlan';

export class ConversationPlan extends CoordinationPlan {
  async sendWithAnalysis(
    request: ConversationRequest,
    context: PlanContext
  ): Promise<ConversationResponse> {
    // Step 1: Send message
    const chatResult = await this.api.invoke('chat:sendMessage', {
      topicId: request.topicId,
      content: request.content
    }, context);

    // Step 2: Analyze for keywords
    const analysis = await this.api.invoke('topicAnalysis:analyze', {
      topicId: request.topicId,
      messageId: chatResult.messageId
    }, context);

    // Step 3: Optionally trigger AI response
    if (request.triggerAI) {
      await this.api.invoke('ai:generateResponse', {
        topicId: request.topicId,
        context: analysis
      }, context);
    }

    return { chatResult, analysis };
  }
}
```

Register as a plan:

```typescript
registry.register({
  domain: 'conversation',
  method: 'sendWithAnalysis',
  plan: conversationPlan,
  requestSchema: ConversationRequestSchema,
  responseSchema: ConversationResponseSchema,
  version: '1.0.0',
  requiredCapability: 'chat:send'
});
```

Use in UI:

```typescript
const client = useLamaClient();

await client.conversation.sendWithAnalysis({
  topicId: 'abc',
  content: 'Hello',
  triggerAI: true
});
```

---

## 8. Add a New Transport (HTTP Example)

**File**: `packages/refinio.api/src/transports/HTTPTransportPlan.ts`

```typescript
import express from 'express';
import { TransportPlan } from '../TransportPlan';

export class HTTPTransportPlan extends TransportPlan {
  private app = express();
  private server: any;

  async start(config: { port: number }): Promise<void> {
    this.app.use(express.json());

    // POST /api/:operation
    this.app.post('/api/:operation', async (req, res) => {
      try {
        const auth = await this.extractAuthFromHeader(req);

        const context = {
          auth,
          requestId: req.headers['x-request-id'] || Math.random().toString(36),
          timestamp: Date.now()
        };

        const result = await this.registry.invoke(req.params.operation, req.body, context);

        res.json({ success: true, result });
      } catch (error) {
        const formattedError = this.formatError(error);

        const statusCode = error.code === 'FORBIDDEN' ? 403 :
                          error.code === 'UNAUTHORIZED' ? 401 :
                          error.code?.includes('NOT_FOUND') ? 404 : 400;

        res.status(statusCode).json({ success: false, error: formattedError });
      }
    });

    // GET /api/operations (introspection)
    this.app.get('/api/operations', (req, res) => {
      res.json(this.registry.list());
    });

    this.server = this.app.listen(config.port);
    console.log(`HTTP transport listening on port ${config.port}`);
  }

  async stop(): Promise<void> {
    if (this.server) {
      this.server.close();
    }
  }

  protected async extractAuthFromHeader(req: any): Promise<AuthContext> {
    const token = req.headers.authorization?.replace('Bearer ', '');

    if (!token) {
      throw new PlanError('Missing auth token', 'UNAUTHORIZED');
    }

    // Validate JWT token...
    const decoded = await validateToken(token);

    return {
      userId: decoded.userId,
      sessionId: decoded.sessionId,
      capabilities: decoded.capabilities
    };
  }
}
```

**Use**:

```typescript
// Server
const httpTransport = new HTTPTransportPlan(registry);
await httpTransport.start({ port: 3000 });

// Client (browser)
const adapter = new HTTPTransportAdapter('http://localhost:3000');

await adapter.invoke('chat:sendMessage', {
  topicId: 'abc',
  content: 'Hello from HTTP'
});
```

---

## 9. Debug and Introspect

List all operations:

```typescript
const operations = registry.list();

console.log(operations);
// [
//   { operation: 'chat:sendMessage', version: '1.0.0', ... },
//   { operation: 'chat:exportHistory', version: '1.0.0', ... }
// ]
```

Get metrics:

```typescript
const metrics = registry.getMetrics('chat:sendMessage');

console.log(metrics);
// {
//   count: 150,
//   avgTime: 24.5,
//   p95: 45,
//   successCount: 148,
//   failureCount: 2
// }
```

CLI introspection:

```bash
$ refinio-api list-operations
chat:sendMessage (v1.0.0)
chat:exportHistory (v1.0.0)
conversation:sendWithAnalysis (v1.0.0)

$ refinio-api describe chat:sendMessage
Operation: chat:sendMessage
Version: 1.0.0
Streaming: false
Required Capability: chat:send

Request:
  topicId (string, required)
  content (string, required)

Response:
  messageId (string)
  timestamp (number)
```

---

## 10. Hot Reload (Development)

**File**: `lama.electron/main/index.ts` (dev mode)

```typescript
if (process.env.NODE_ENV === 'development') {
  const chokidar = require('chokidar');

  chokidar.watch('../chat.core/plans/**/*.ts').on('change', async (path) => {
    console.log(`Plan changed: ${path}`);

    // Clear cache and re-import
    delete require.cache[require.resolve(path)];
    const { ExportPlan } = await import(path);

    // Re-register
    const exportPlan = new ExportPlan(nodeOneCore);
    registry.register({
      domain: 'chat',
      method: 'exportHistory',
      plan: exportPlan,
      requestSchema: ExportHistoryRequestSchema,
      responseSchema: ExportHistoryResponseSchema,
      version: '1.0.0'
    });

    console.log('Plan reloaded: chat:exportHistory');
  });
}
```

---

## Common Patterns

### Error Handling in Plans

```typescript
async sendMessage(request: SendMessageRequest, context: PlanContext): Promise<SendMessageResponse> {
  // Fail fast - throw immediately
  if (!request.content.trim()) {
    throw new PlanError('Message content cannot be empty', 'INVALID_REQUEST');
  }

  const topic = await this.oneCore.getTopic(request.topicId);

  if (!topic) {
    throw new PlanError(`Topic not found: ${request.topicId}`, 'TOPIC_NOT_FOUND');
  }

  const hasAccess = await this.oneCore.hasAccess(context.auth.userId, topic);

  if (!hasAccess) {
    throw new PlanError(`Access denied to topic: ${request.topicId}`, 'ACCESS_DENIED');
  }

  // Business logic...
}
```

### Streaming Responses

```typescript
async *generateResponse(request: GenerateRequest): AsyncIterableIterator<string> {
  const stream = await this.llmManager.streamCompletion(request.prompt);

  for await (const chunk of stream) {
    yield chunk.content;
  }
}

// HTTP transport adapts to SSE
app.get('/api/stream/:operation', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');

  const stream = this.registry.invoke(req.params.operation, req.query);

  for await (const chunk of stream) {
    res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  }

  res.end();
});
```

### Capability Checks

```typescript
// In plan registration
registry.register({
  domain: 'admin',
  method: 'deleteUser',
  plan: adminPlan,
  requiredCapability: 'admin:users:delete', // Enforced by registry
  // ...
});

// In plan implementation (additional logic checks)
async deleteUser(request: DeleteUserRequest, context: PlanContext): Promise<void> {
  // Registry already checked 'admin:users:delete' capability

  // Additional business logic check
  if (request.userId === context.auth.userId) {
    throw new PlanError('Cannot delete your own account', 'FORBIDDEN');
  }

  // Proceed with deletion...
}
```

---

## Next Steps

1. Implement your plan in `*.core/plans/YourPlan.ts`
2. Define Zod schemas for request/response
3. Register in platform initialization (e.g., `lama.electron/main/index.ts`)
4. Write unit tests with mocked ONE.core
5. Write integration tests with real ONE.core
6. Use in UI via `useLamaClient()` hook
7. Profile with `registry.getMetrics()` and optimize if needed

---

**Status**: Phase 1 Quickstart Complete ✅

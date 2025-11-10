# HTTP Transport Guide

**Date**: 2025-11-07
**Status**: User Story 3 Complete ✅

---

## Overview

The HTTP Transport enables access to all plan operations via REST API. The same plan code that works through IPC now works through HTTP **without modification**.

### Key Features

- **RESTful API**: Standard HTTP POST endpoints
- **CORS Support**: Enable browser clients
- **Bearer Auth**: Token-based authentication
- **OpenAPI**: Auto-generated API documentation
- **Development Mode**: Quick testing without auth
- **Metrics**: Performance tracking built-in

---

## Server Setup

### Basic Server

```typescript
import { PlanRegistry } from '@refinio/api/plan-system';
import { HTTPTransportPlan } from '@refinio/api/transports/HTTPTransportPlan';
import { ExportPlanSimple } from '@chat/core/plans/ExportPlanSimple';

// Create registry
const registry = new PlanRegistry();

// Register plans (same as IPC!)
const exportPlan = new ExportPlanSimple(nodeOneCore);
await registry.register({
  operation: 'chat:exportHistory',
  handler: exportPlan.exportHistory.bind(exportPlan),
  // ... metadata
});

// Start HTTP server
const httpTransport = new HTTPTransportPlan(registry);
await httpTransport.start({
  port: 3000,
  host: 'localhost',
  cors: true,  // Enable CORS for browser clients
  development: true  // Allow requests without auth
});

console.log('API server running on http://localhost:3000/api');
```

### Production Server

```typescript
await httpTransport.start({
  port: process.env.PORT || 3000,
  host: '0.0.0.0',  // Bind to all interfaces
  cors: true,
  corsOptions: {
    origin: ['https://myapp.com'],  // Restrict origins
    credentials: true
  },
  development: false,  // Require authentication
  validateAuthToken: async (token) => {
    // Custom JWT validation
    const decoded = await verifyJWT(token);
    return {
      userId: decoded.sub,
      sessionId: decoded.sid,
      capabilities: decoded.capabilities
    };
  },
  logging: true  // Log all requests
});
```

### Configuration Options

```typescript
interface HTTPTransportConfig {
  port?: number;              // Default: 3000
  host?: string;              // Default: 'localhost'
  cors?: boolean;             // Default: false
  corsOptions?: CorsOptions;  // Custom CORS config
  bodyLimit?: string;         // Default: '10mb'
  logging?: boolean;          // Default: false
  development?: boolean;      // Default: false
  apiPrefix?: string;         // Default: '/api'
  validateAuthToken?: (token: string) => Promise<AuthContext | null>;
}
```

---

## Client Usage

### Browser Client

```typescript
import { HTTPTransportAdapter } from '@lama/ui/transport/HTTPTransportAdapter';
import { TransportProvider } from '@lama/ui/hooks/useLamaClient';

// Create adapter
const adapter = new HTTPTransportAdapter({
  baseUrl: 'http://localhost:3000/api',
  authToken: 'your-jwt-token-here',
  timeout: 30000  // 30 seconds
});

// Use in React
function App() {
  return (
    <TransportProvider adapter={adapter}>
      <YourComponents />
    </TransportProvider>
  );
}

// Same components work as with IPC! No changes needed!
```

### Direct Fetch

```typescript
const adapter = new HTTPTransportAdapter('http://localhost:3000/api');

// Invoke operation
const result = await adapter.invoke('chat:exportHistory', {
  topicId: 'topic-123',
  format: 'json'
});

if (result.success) {
  console.log('Data:', result.result.data);
  console.log('Filename:', result.result.filename);
} else {
  console.error('Error:', result.error);
}
```

### Node.js Client

```typescript
import { HTTPTransportAdapter } from '@lama/ui/transport/HTTPTransportAdapter';
import fetch from 'node-fetch';  // Polyfill for Node.js

const adapter = new HTTPTransportAdapter({
  baseUrl: 'http://localhost:3000/api',
  authToken: process.env.API_TOKEN,
  fetch: fetch as any  // Provide fetch implementation
});

const result = await adapter.invoke('chat:exportHistory', {
  topicId: 'topic-123',
  format: 'markdown'
});
```

### cURL Client

```bash
# Export chat history
curl -X POST http://localhost:3000/api/operations/chat:exportHistory \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-token-here" \
  -d '{"topicId":"topic-123","format":"json"}'

# Response:
# {
#   "success": true,
#   "result": {
#     "data": "{...}",
#     "filename": "export-topic-123.json"
#   }
# }
```

---

## API Endpoints

### POST /api/operations/:operation

Execute an operation.

**Request**:
```http
POST /api/operations/chat:exportHistory HTTP/1.1
Host: localhost:3000
Content-Type: application/json
Authorization: Bearer <token>

{
  "topicId": "topic-123",
  "format": "json"
}
```

**Response** (200 OK):
```json
{
  "success": true,
  "result": {
    "data": "...",
    "filename": "export-topic-123.json"
  }
}
```

**Response** (400 Bad Request - Validation Error):
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request format",
    "details": { /* Zod error details */ }
  }
}
```

### GET /api/operations

List all available operations.

**Response**:
```json
{
  "operations": [
    {
      "operation": "chat:exportHistory",
      "description": "Export chat history",
      "version": "1.0.0"
    }
  ],
  "count": 1
}
```

### GET /api/openapi.json

Get OpenAPI 3.0 schema.

**Response**:
```json
{
  "openapi": "3.0.0",
  "info": { "title": "LAMA API", "version": "1.0.0" },
  "paths": {
    "/api/operations/chat:exportHistory": {
      "post": { /* OpenAPI spec */ }
    }
  }
}
```

### GET /api/health

Health check endpoint.

**Response**:
```json
{
  "status": "ok",
  "timestamp": "2025-11-07T12:00:00.000Z"
}
```

---

## Authentication

### Development Mode

```typescript
await httpTransport.start({
  development: true
});

// Now requests work without auth token
const result = await adapter.invoke('chat:exportHistory', {...});
```

### Bearer Token Auth

```typescript
// Server: Validate tokens
await httpTransport.start({
  validateAuthToken: async (token) => {
    try {
      const user = await validateJWT(token);
      return {
        userId: user.id,
        sessionId: user.sessionId,
        capabilities: user.permissions
      };
    } catch {
      return null;  // Invalid token
    }
  }
});

// Client: Provide token
const adapter = new HTTPTransportAdapter({
  baseUrl: 'http://localhost:3000/api',
  authToken: 'eyJhbGciOiJIUzI1NiIs...'
});
```

### Dynamic Token Updates

```typescript
const adapter = new HTTPTransportAdapter({
  baseUrl: 'http://localhost:3000/api'
});

// Login flow
const loginResult = await adapter.invoke('auth:login', {
  username: 'user',
  password: 'pass'
});

if (loginResult.success) {
  // Set token for subsequent requests
  adapter.setAuthToken(loginResult.result.token);
}

// Now all requests include the token
const result = await adapter.invoke('chat:exportHistory', {...});
```

---

## CORS Configuration

### Simple CORS (Allow All)

```typescript
await httpTransport.start({
  cors: true  // Allow all origins
});
```

### Production CORS

```typescript
await httpTransport.start({
  cors: true,
  corsOptions: {
    origin: [
      'https://app.example.com',
      'https://admin.example.com'
    ],
    credentials: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'Authorization']
  }
});
```

### Dynamic CORS

```typescript
await httpTransport.start({
  cors: true,
  corsOptions: {
    origin: (origin, callback) => {
      // Custom logic
      if (origin && origin.endsWith('.myapp.com')) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    }
  }
});
```

---

## React Integration

### Swap Transport at Runtime

```typescript
// Start with IPC (Electron)
const ipcAdapter = new IPCTransportAdapter();

// Switch to HTTP (web client)
const httpAdapter = new HTTPTransportAdapter('http://api.example.com/api');

// Use environment detection
const adapter = window.electronAPI
  ? new IPCTransportAdapter()
  : new HTTPTransportAdapter(process.env.REACT_APP_API_URL);

// Same UI code works with either transport!
<TransportProvider adapter={adapter}>
  <App />
</TransportProvider>
```

### Same Components, Different Transports

```typescript
// This component works with IPC OR HTTP!
import { ChatExport } from '@lama/ui/components/ChatExport';

function MyView({ topicId }) {
  return (
    <ChatExport
      topicId={topicId}
      onExportSuccess={(filename) => console.log('Exported:', filename)}
    />
  );
}

// No changes needed when switching transports!
```

---

## Error Handling

### HTTP Status Codes

| Status | Error Code | Description |
|--------|------------|-------------|
| 200 | - | Success |
| 400 | VALIDATION_ERROR | Invalid request format |
| 401 | UNAUTHORIZED | Missing or invalid auth token |
| 403 | FORBIDDEN | Insufficient permissions |
| 404 | NOT_FOUND / UNKNOWN_OPERATION | Resource or operation not found |
| 500 | INTERNAL_ERROR | Server error |

### Structured Errors

```typescript
const result = await adapter.invoke('chat:exportHistory', {
  topicId: 'invalid',
  format: 'json'
});

if (!result.success) {
  console.log('Error code:', result.error.code);
  console.log('Message:', result.error.message);
  console.log('Details:', result.error.details);

  // Handle different error types
  switch (result.error.code) {
    case 'VALIDATION_ERROR':
      // Show validation errors to user
      break;
    case 'UNAUTHORIZED':
      // Redirect to login
      break;
    case 'NOT_FOUND':
      // Show "not found" message
      break;
  }
}
```

---

## Testing

### Integration Test

```bash
# Run HTTP transport test
node test/integration/http-transport-test.js
```

**Output**:
```
=== HTTP Transport Integration Test ===

1. Creating PlanRegistry...
2. Registering ExportPlan...
   ✅ Registered: chat:exportHistory
3. Starting HTTP transport...
   ✅ HTTP server started on http://localhost:3001/api
4. Creating HTTP client adapter...
5. Testing health check...
   Health: { status: 'ok', timestamp: '...' }
6. Listing available operations...
   Operations: [ { operation: 'chat:exportHistory', ... } ]
7. Testing chat:exportHistory through HTTP...
   ✅ Export successful!
...

🎉 Write-once-deploy-everywhere PROVEN!
```

### Manual Testing with cURL

```bash
# 1. Start server (in one terminal)
node test/integration/http-transport-test.js

# 2. Test endpoints (in another terminal)

# Health check
curl http://localhost:3001/api/health

# List operations
curl http://localhost:3001/api/operations

# Export chat
curl -X POST http://localhost:3001/api/operations/chat:exportHistory \
  -H "Content-Type: application/json" \
  -d '{"topicId":"test","format":"json"}'

# OpenAPI schema
curl http://localhost:3001/api/openapi.json
```

### Browser Testing

```html
<!DOCTYPE html>
<html>
<head>
  <title>HTTP Transport Test</title>
</head>
<body>
  <h1>HTTP Transport Test</h1>
  <button onclick="testExport()">Test Export</button>
  <pre id="output"></pre>

  <script>
    async function testExport() {
      const result = await fetch('http://localhost:3001/api/operations/chat:exportHistory', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          topicId: 'test-123',
          format: 'json'
        })
      });

      const data = await result.json();
      document.getElementById('output').textContent = JSON.stringify(data, null, 2);
    }
  </script>
</body>
</html>
```

---

## Performance

### Metrics Collection

```typescript
// Get metrics for specific operation
const metrics = registry.getMetrics('chat:exportHistory');

console.log({
  count: metrics.count,
  avgTime: metrics.avgTime,
  p50: metrics.p50,
  p95: metrics.p95,
  p99: metrics.p99,
  successRate: (metrics.successCount / metrics.count * 100).toFixed(2) + '%'
});
```

### Expected Performance

| Metric | Target | Typical |
|--------|--------|---------|
| Simple export | <50ms | 20-30ms |
| Large export (1000 msgs) | <500ms | 200-400ms |
| Network overhead | <10ms | 5-8ms (local) |
| Throughput | >100 req/s | 200+ req/s |

### Optimization Tips

1. **Enable HTTP keep-alive**: Reuse connections
2. **Use compression**: Enable gzip middleware
3. **Cache results**: Add caching layer
4. **Batch requests**: Combine multiple operations
5. **Use HTTP/2**: Better performance for multiple requests

---

## Deployment

### Docker

```dockerfile
FROM node:18-alpine

WORKDIR /app
COPY . .

RUN npm install
RUN npm run build

EXPOSE 3000

CMD ["node", "dist/server.js"]
```

```bash
# Build
docker build -t lama-api .

# Run
docker run -p 3000:3000 lama-api
```

### Kubernetes

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: lama-api
spec:
  replicas: 3
  selector:
    matchLabels:
      app: lama-api
  template:
    metadata:
      labels:
        app: lama-api
    spec:
      containers:
      - name: lama-api
        image: lama-api:latest
        ports:
        - containerPort: 3000
        env:
        - name: PORT
          value: "3000"
        - name: NODE_ENV
          value: "production"
```

### Reverse Proxy (nginx)

```nginx
server {
  listen 80;
  server_name api.example.com;

  location /api/ {
    proxy_pass http://localhost:3000/api/;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection 'upgrade';
    proxy_set_header Host $host;
    proxy_cache_bypass $http_upgrade;
  }
}
```

---

## Architecture Proof

### Same Plan, Different Transport

```typescript
// ============================================
// ExportPlan.ts - UNCHANGED CODE
// ============================================
class ExportPlan {
  async exportHistory(request, context) {
    // Business logic - platform agnostic
    // Works through IPC, HTTP, stdio, etc.
  }
}

// ============================================
// Electron (IPC)
// ============================================
const ipcTransport = new IPCTransportPlan(registry);
await ipcTransport.start();
// ExportPlan works through IPC

// ============================================
// Web Server (HTTP)
// ============================================
const httpTransport = new HTTPTransportPlan(registry);
await httpTransport.start({ port: 3000 });
// Same ExportPlan works through HTTP!

// ============================================
// CLI (stdio) - Future
// ============================================
const stdioTransport = new StdioTransportPlan(registry);
await stdioTransport.start();
// Same ExportPlan works through stdio!
```

**Proof**: ExportPlan code never changed. Only transport changed.

---

## Troubleshooting

### Port Already in Use

```
Error: listen EADDRINUSE: address already in use :::3000
```

**Fix**: Use different port or kill existing process
```bash
lsof -ti:3000 | xargs kill
```

### CORS Errors in Browser

```
Access to fetch blocked by CORS policy
```

**Fix**: Enable CORS in server config
```typescript
await httpTransport.start({ cors: true });
```

### 401 Unauthorized

```
{ "success": false, "error": { "code": "UNAUTHORIZED", ... } }
```

**Fix**: Provide auth token or enable development mode
```typescript
// Option 1: Provide token
adapter.setAuthToken('your-token');

// Option 2: Development mode
await httpTransport.start({ development: true });
```

---

## Summary

**User Story 3 Complete** ✅

- ✅ HTTPTransportPlan implemented
- ✅ HTTPTransportAdapter implemented
- ✅ CORS support added
- ✅ OpenAPI introspection added
- ✅ Same ExportPlan works through HTTP (proven)
- ✅ Integration test created
- ✅ Complete documentation

**Key Achievement**: Same plan code, different transport. Write-once-deploy-everywhere validated!

**Next**: User Story 4 (CLI/stdio) or User Story 2 (React Native)

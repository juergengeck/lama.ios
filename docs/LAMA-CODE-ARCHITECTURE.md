# lama.code Architecture

Based on connection.core test pattern: `chat-core-test-server.js`

## Overview

**lama.code** is a standalone Node.js service that runs code.core with full ONE.core integration, enabling P2P remote access from lama mobile/browser/desktop.

## Architecture Pattern (From connection.core test)

```typescript
// Pattern from chat-core-test-server.js:

1. Initialize ONE.core instance
   └─ initInstance({ name, email, directory, recipes })

2. Initialize Models
   ├─ LeuteModel (people/contacts)
   ├─ ChannelManager (messaging)
   ├─ ConnectionsModel (P2P with pairing)
   └─ TopicModel (conversations)

3. Initialize Business Logic
   └─ ChatHandler / TopicGroupManager
      └─ Uses models via nodeOneCore object

4. Expose APIs
   ├─ HTTP API (for local/testing)
   └─ MCP over P2P (for remote access)

5. Handle Connections
   ├─ Create invitations (pairing)
   ├─ Accept invitations (pairing)
   └─ Auto-sync with trusted devices
```

## lama.code Implementation

```
lama.code/
├── src/
│   ├── server.ts                    # Main server (follows chat-core-test-server pattern)
│   │   ├── Initialize ONE.core
│   │   ├── Initialize LeuteModel, ChannelManager
│   │   ├── Initialize ConnectionsModel (P2P pairing)
│   │   ├── Initialize CodeAssistantHandler
│   │   └── Expose HTTP + MCP APIs
│   │
│   ├── adapters/
│   │   ├── NodeFileSystemAdapter.ts  # Node.js fs implementation
│   │   └── NodeCommandExecutor.ts    # Node.js child_process
│   │
│   ├── cli.ts                       # CLI commands
│   │   ├── start --workspace <path>
│   │   ├── stop
│   │   ├── status
│   │   └── exec <tool> [args]
│   │
│   └── routes/
│       ├── identity.ts              # GET /identity
│       ├── connect.ts               # POST /connect (pairing)
│       ├── connections.ts           # GET /connections
│       └── tools.ts                 # Tool execution endpoints
│
├── test/
│   └── integration/
│       └── code-server.test.js      # Integration tests
│
└── package.json
```

## Key Components

### 1. Server Initialization (server.ts)

```typescript
// Following chat-core-test-server.js pattern:

import '@refinio/one.core/lib/system/load-nodejs.js';
import { initInstance, getInstanceIdHash } from '@refinio/one.core/lib/instance.js';
import ChannelManager from '@refinio/one.models/lib/models/ChannelManager.js';
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';
import { CodeAssistantHandler } from '@code/core/handlers/CodeAssistantHandler.js';

async function startServer(config) {
    // 1. Initialize ONE.core
    await initInstance({
        name: config.instanceName,
        email: config.instanceEmail,
        directory: config.storageDir,
        wipeStorage: false,
        initialRecipes: [...RecipesStable, ...RecipesExperimental]
    });

    // 2. Initialize models
    const leuteModel = new LeuteModel();
    await leuteModel.init();

    const channelManager = new ChannelManager();
    await channelManager.init();

    const connectionsModel = new ConnectionsModel(leuteModel, {
        commServerUrl: config.commServerUrl,
        acceptIncomingConnections: true,
        allowPairing: true,  // Enable pairing for remote access
        establishOutgoingConnections: true
    });
    await connectionsModel.init();

    // 3. Create nodeOneCore object (same as chat-core-test-server)
    const nodeOneCore = {
        initialized: true,
        channelManager,
        leuteModel,
        ownerId: getInstanceOwnerIdHash()
    };

    // 4. Initialize CodeAssistantHandler
    const codeAssistant = new CodeAssistantHandler(
        new NodeFileSystemAdapter(),
        new NodeCommandExecutor(),
        config.workspaceRoot,
        config.securityPolicy
    );
    await codeAssistant.init();

    // 5. Expose HTTP API (same pattern as chat-core-test-server)
    await startHttpApi(codeAssistant, connectionsModel, leuteModel);

    console.log('🚀 lama.code server ready!');
    console.log(`   Workspace: ${config.workspaceRoot}`);
    console.log(`   HTTP API: ${httpPort}`);
}
```

### 2. HTTP API Routes (Same Pattern)

```typescript
// Following chat-core-test-server.js HTTP API pattern:

// GET /identity - Get instance identity
{
    personId: leuteModel.me.personId,
    name: config.instanceName,
    email: config.instanceEmail
}

// POST /connect - Create or accept pairing invitation
// No invitation = create invitation
{
    success: true,
    invitation: "..."
}

// With invitation = accept invitation
{
    invitation: "..."
}
→ Response: { success: true }

// GET /connections - List connected devices
{
    connections: [
        { personId: "...", name: "Mobile Phone" },
        { personId: "...", name: "Browser" }
    ]
}

// POST /tools/:toolName - Execute code tool
{
    arguments: { path: "src/index.ts" }
}
→ Response: { success: true, data: {...} }

// GET /tools - List available tools
{
    tools: [...CODE_TOOLS]
}

// GET /workspace/info - Get workspace info
{
    workspaceRoot: "/path/to/workspace",
    stats: {...}
}
```

### 3. Connection Flow (Same as chat.core test)

```typescript
// Desktop (lama.code server):
const invitation = await POST('/connect');  // Create invitation
// → Returns invitation code

// Mobile (lama app):
const result = await POST('/connect', { invitation });  // Accept invitation
// → Pairing complete, devices now connected via P2P

// Now mobile can:
// 1. Execute tools via HTTP (if on same network)
// 2. Execute tools via MCP/P2P (from anywhere)
```

### 4. Tool Execution (New - Code Specific)

```typescript
// Execute tool via HTTP API
POST /tools/search_code
{
    pattern: "authenticate",
    file_glob: "**/*.ts"
}

// Execute tool via MCP (P2P)
// Mobile sends MCP request to desktop via ONE.core channel
mcpRequest: {
    method: "tools/call",
    params: {
        name: "search_code",
        arguments: { pattern: "authenticate" }
    }
}

// Desktop executes and responds via same channel
```

## Usage Patterns

### Pattern 1: Local Development

```bash
# Start server
$ lama-code start --workspace ~/projects/myapp
> lama.code server started
> Workspace: /Users/you/projects/myapp
> HTTP API: http://localhost:3001
> Ready for connections

# Use CLI
$ lama-code exec search_code --pattern "authenticate"
> Found 15 matches...

$ lama-code exec run_tests
> Running tests...
> All tests passed ✅

# Stop server
$ lama-code stop
> Server stopped
```

### Pattern 2: Remote Access from Mobile

```typescript
// On mobile lama app:

// 1. Discover code servers
const servers = await discoverCodeServers();
// Shows: ["Desktop - lama.code (online)"]

// 2. Connect (if not already paired)
if (!isPaired(desktopPersonId)) {
    // Scan QR code or enter invitation code
    await acceptInvitation(invitationCode);
}

// 3. Execute tools
const result = await mcpClient.executeTool({
    name: 'search_code',
    arguments: { pattern: 'authenticate' },
    targetPerson: desktopPersonId
});

// 4. Display results in chat
displayInChat(result.data.results);
```

### Pattern 3: Browser Access

```typescript
// On browser (lama.browser):

// 1. Discover via local network (mDNS) or P2P
const localServers = await mcpClient.discoverLocalServers();
// OR via P2P if paired:
const remoteServers = await mcpClient.discoverRemoteServers();

// 2. Connect
await mcpClient.connect(serverId);

// 3. Execute tools (same as mobile)
const result = await mcpClient.executeTool({...});
```

## Security (Following lama patterns)

### Pairing (via ConnectionsModel)
```typescript
// Desktop creates invitation
const invitation = await connectionsModel.pairing.createInvitation();
// Display as QR code

// Mobile scans and accepts
await connectionsModel.pairing.connectUsingInvitation(invitation);

// Now mobile's personId is in desktop's trusted list
// Mobile can execute tools on desktop
```

### Tool Execution Security
```typescript
// Code.core already has SecurityPolicy
const securityPolicy = {
    allowedCommands: ['npm', 'git', 'node', 'tsc'],
    allowedPaths: [workspaceRoot],
    maxExecutionTime: 60000,
    allowFileWrite: true,
    allowFileDelete: true  // Can be disabled
};

// Plus ONE.core trust model:
// Only trusted devices can execute tools
```

## Comparison with chat.core test

| Feature | chat-core-test-server | lama.code |
|---------|----------------------|-----------|
| **ONE.core** | ✅ Same pattern | ✅ Same pattern |
| **LeuteModel** | ✅ People/contacts | ✅ People/contacts |
| **ChannelManager** | ✅ Messages | ✅ Tool requests/responses |
| **ConnectionsModel** | ✅ P2P pairing | ✅ P2P pairing |
| **Business Logic** | ChatHandler | CodeAssistantHandler |
| **HTTP API** | Group chat operations | Code tool operations |
| **P2P Protocol** | CHUM sync | MCP tool calls |
| **Use Case** | Test group chat | Production code server |

## Integration with lama

### lama.electron Integration
```typescript
// lama.electron can:
// 1. Discover lama.code on localhost
const localCodeServers = await mcpClient.discoverLocalServers();

// 2. Connect automatically (same machine)
if (localCodeServers.includes('lama-code')) {
    await mcpClient.connect('localhost', 'lama-code');
}

// 3. Expose to mobile/browser via P2P
// Mobile connects to lama.electron
// lama.electron proxies to lama.code
```

### lama (mobile) Integration
```typescript
// lama mobile can:
// 1. Pair with desktop (via QR code)
await pairWithDesktop(qrCode);

// 2. Discover lama.code servers
const servers = await discoverCodeServers();

// 3. Send tool requests via P2P
const result = await executeTool('search_code', {...}, desktopPersonId);

// 4. Display in chat UI
<CodeSearchResults results={result.data.results} />
```

## Benefits of This Architecture

1. ✅ **Follows proven pattern** - Same as chat.core test
2. ✅ **Full P2P integration** - Uses ONE.core's connection infrastructure
3. ✅ **Secure by default** - Trust model + pairing protocol
4. ✅ **Standalone service** - Doesn't bloat lama
5. ✅ **Works everywhere** - Desktop, mobile, browser can all connect
6. ✅ **No cloud required** - All P2P, all local-first
7. ✅ **Simple deployment** - `npm install -g @lama/code && lama-code start`

## Next Steps

1. Create lama.code package structure
2. Implement server.ts (following chat-core-test-server pattern)
3. Implement Node.js adapters
4. Create CLI
5. Write integration tests (following group-chat.test pattern)
6. Test with real mobile/desktop pairing
7. Document pairing flow for users

This architecture is **battle-tested** (from chat.core tests) and ready to implement!

# lama.core/ui - Platform-Agnostic UI Infrastructure

**Platform-agnostic React components, contexts, types, and utilities for building LAMA applications across Web, React Native, Electron, and CLI platforms.**

## Overview

This directory contains the **UI infrastructure layer** of lama.core - code that works across all React-based platforms (Web, React Native/Expo, Electron) but has no platform-specific dependencies (no DOM, no Node.js, no native modules).

## Directory Structure

```
ui/
├── contexts/           # React Contexts for dependency injection
│   └── PlansContext.tsx
├── types/              # TypeScript interfaces and types
│   ├── llm.ts          # LLM configuration and operations types
│   └── plans.ts        # LAMAPlans interface (all Plan types)
├── transport/          # Transport adapters for cross-process communication
│   ├── TransportAdapter.ts       # Base interface
│   ├── HTTPTransportAdapter.ts   # Fetch API (works in RN)
│   ├── IPCTransportAdapter.ts    # Electron IPC
│   └── StdioTransportAdapter.ts  # CLI stdin/stdout
└── routing/            # Platform-agnostic routing infrastructure
    ├── RouterContext.tsx         # Routing context and hooks
    ├── types.ts                  # Route types
    ├── index.ts                  # Exports
    └── adapters/
        ├── BrowserHistoryAdapter.ts    # Web browser history
        └── README-ReactNative.md        # RN implementation guide
```

## Key Principles

### 1. **Platform Agnostic**
- No DOM dependencies (no `document`, `window`, etc.)
- No Node.js dependencies (no `fs`, `path`, etc.)
- No platform-specific imports
- Uses React primitives only (Context, hooks, components)

### 2. **Dependency Injection**
All platform-specific behavior is injected at runtime:

```typescript
// Platform provides Plans
const plans: LAMAPlans = {
  ai: aiPlan,
  chat: chatPlan,
  // ... all plans
}

<PlansProvider plans={plans}>
  <App />
</PlansProvider>
```

### 3. **Transport Abstraction**
UI components don't know if they're talking to:
- Electron main process (IPC)
- HTTP backend server
- React Native bridge
- CLI stdin/stdout

## Usage

### In Web Applications (lama.ui, lama.browser)

```typescript
import { PlansProvider, usePlans } from '@lama/core/ui/contexts/PlansContext'
import type { LAMAPlans } from '@lama/core/ui/types/plans'
import { HTTPTransportAdapter } from '@lama/core/ui/transport/HTTPTransportAdapter'

// Create transport
const transport = new HTTPTransportAdapter({
  baseUrl: 'https://api.example.com'
})

// Create Plans (browser-specific)
const plans: LAMAPlans = createBrowserPlans(transport)

// Provide to app
<PlansProvider plans={plans}>
  <App />
</PlansProvider>

// Use in components
function ChatView() {
  const { chat } = usePlans()
  const messages = await chat.getMessages({ topicId })
  // ...
}
```

### In Electron (lama.cube)

```typescript
import { PlansProvider } from '@lama/core/ui/contexts/PlansContext'
import { IPCTransportAdapter } from '@lama/core/ui/transport/IPCTransportAdapter'

// Use IPC transport (talks to main process)
const transport = new IPCTransportAdapter()
const plans: LAMAPlans = createElectronPlans(transport)

<PlansProvider plans={plans}>
  <App />
</PlansProvider>
```

### In React Native / Expo (lama.native - future)

```typescript
import { PlansProvider } from '@lama/core/ui/contexts/PlansContext'
import { HTTPTransportAdapter } from '@lama/core/ui/transport/HTTPTransportAdapter'

// Use HTTP transport or create native bridge adapter
const transport = new HTTPTransportAdapter({
  baseUrl: 'http://localhost:3000'
})

const plans: LAMAPlans = createNativePlans(transport)

<PlansProvider plans={plans}>
  <App />
</PlansProvider>
```

## What's Included

### ✅ **Included** (Platform-Agnostic)

- **React Contexts** - PlansContext for dependency injection
- **TypeScript Types** - All Plan interfaces, LLM types
- **Transport Adapters** - IPC, HTTP, Stdio (using standard APIs)
- **Routing Infrastructure** - Platform-agnostic router context
- **Utilities** - Pure JavaScript utilities with no platform deps

### ❌ **NOT Included** (Platform-Specific)

- **UI Components** - Stay in platform packages (lama.ui, lama.native)
- **Styles** - CSS/Tailwind (Web), StyleSheet (RN)
- **DOM Operations** - Browser-specific code
- **Node.js Code** - File system, crypto, etc.
- **Native Modules** - Platform-specific bindings

## Transport Adapters

All transport adapters implement the `TransportAdapter` interface:

```typescript
interface TransportAdapter {
  invoke<TRequest, TResponse>(
    operation: string,
    request: TRequest
  ): Promise<OperationResponse<TResponse>>

  subscribe?(
    event: string,
    callback: (data: any) => void
  ): (() => void) | void
}
```

### Return Type Pattern

All adapters return `OperationResponse<T>` with structured error handling:

```typescript
interface OperationResponse<T> {
  success: boolean
  result?: T
  error?: {
    code: string
    message: string
    details?: Record<string, any>
    stack?: string
  }
}
```

**Why?** Consistent error handling across all platforms without throwing exceptions.

## Migration from lama.ui

**Before (lama.ui only):**
```typescript
import { usePlans } from '../contexts/PlansContext'
import type { LAMAPlans } from '../types/plans'
```

**After (cross-platform):**
```typescript
import { usePlans } from '@lama/core/ui/contexts/PlansContext'
import type { LAMAPlans } from '@lama/core/ui/types/plans'
```

**Benefits:**
- ✅ Works in React Native / Expo
- ✅ Works in Electron renderer
- ✅ Works in Web browsers
- ✅ Single source of truth for types
- ✅ Testable with standard React testing tools

## Development

### Building

```bash
cd lama.core
npm run build   # Compiles TypeScript including ui/
npm run watch   # Watch mode
```

Output: `dist/ui/` contains compiled JavaScript and `.d.ts` files

### Type Checking

```bash
npm run typecheck  # Type-check without emitting
```

### Dependencies

- **React** (peer dependency) - Core React library
- **@types/react** (dev dependency) - TypeScript types

No other dependencies - keeps bundle size minimal.

## Examples

### Complete Web App Setup

```typescript
// App.tsx (Web)
import { StrictMode } from 'react'
import { PlansProvider } from '@lama/core/ui/contexts/PlansContext'
import { RouterProvider } from '@lama/core/ui/routing'
import { BrowserHistoryAdapter } from '@lama/core/ui/routing/adapters/BrowserHistoryAdapter'
import { createBrowserPlans } from './browser-plans'
import { ChatLayout } from '@lama/ui'  // Web UI components

const plans = createBrowserPlans()
const router = new BrowserHistoryAdapter()

function App() {
  return (
    <StrictMode>
      <PlansProvider plans={plans}>
        <RouterProvider adapter={router}>
          <ChatLayout />
        </RouterProvider>
      </PlansProvider>
    </StrictMode>
  )
}
```

### Complete Electron App Setup

```typescript
// App.tsx (Electron Renderer)
import { PlansProvider } from '@lama/core/ui/contexts/PlansContext'
import { IPCTransportAdapter } from '@lama/core/ui/transport/IPCTransportAdapter'
import { ChatLayout } from '@lama/ui'  // Web UI components (work in Electron)

// IPC transport talks to main process
const transport = new IPCTransportAdapter()

// Create plan wrappers
const plans: LAMAPlans = {
  chat: {
    getMessages: (req) => transport.invoke('chat:getMessages', req),
    sendMessage: (req) => transport.invoke('chat:sendMessage', req),
    // ... all methods wrapped
  },
  // ... all plans
}

function App() {
  return (
    <PlansProvider plans={plans}>
      <ChatLayout />
    </PlansProvider>
  )
}
```

## Architecture Diagram

```
┌─────────────────────────────────────────────────────┐
│               Platform Implementations              │
│                                                     │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐         │
│  │ lama.ui  │  │lama.cube │  │lama.native│         │
│  │  (Web)   │  │(Electron)│  │  (Expo)   │         │
│  └────┬─────┘  └────┬─────┘  └────┬──────┘         │
│       │             │              │                │
│       └─────────────┼──────────────┘                │
│                     │                               │
└─────────────────────┼───────────────────────────────┘
                      │
         ┌────────────▼────────────┐
         │   lama.core/ui/         │
         │ (Platform-Agnostic)     │
         │                         │
         │ • PlansContext          │
         │ • LAMAPlans types       │
         │ • Transport adapters    │
         │ • Routing context       │
         └────────────┬────────────┘
                      │
         ┌────────────▼────────────┐
         │   lama.core/plans/      │
         │ (Business Logic)        │
         │                         │
         │ • AIPlan                │
         │ • ChatPlan (chat.core)  │
         │ • ConnectionPlan        │
         │ • etc.                  │
         └─────────────────────────┘
```

## Contributing

When adding new UI infrastructure:

1. **Ask: Is this platform-agnostic?**
   - Does it use only React primitives?
   - No DOM? No Node.js? No native modules?

2. **Use dependency injection**
   - Platform-specific behavior via props/context
   - Never import platform code directly

3. **Export from index**
   - Add to `@lama/core` package.json exports
   - Document in this README

4. **Test cross-platform**
   - Verify works in Web (Vite)
   - Verify works in Electron
   - Verify types work in RN project (future)

## See Also

- [lama.core Architecture](../CLAUDE.md) - Overall lama.core structure
- [lama.ui](../../lama.ui/README.md) - Web-specific UI components
- [Plans Pattern](../plans/README.md) - Business logic layer
- [Transport Adapters](./transport/README.md) - Deep dive on transports
- [Routing](./routing/README.md) - Platform-agnostic routing

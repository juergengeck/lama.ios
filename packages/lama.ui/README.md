# @lama/ui

Shared UI components for LAMA Browser and Cube platforms.

## Overview

This package contains platform-agnostic React components that are shared between:
- **lama.browser** - Browser-based implementation (IndexedDB storage, no Electron)
- **lama.cube** - Electron desktop application (Node.js + IPC)

## Architecture

### Component Categories

1. **UI Primitives** (`components/ui/*`)
   - shadcn/ui components (Button, Card, Dialog, etc.)
   - 100% platform-agnostic
   - No state, only styling

2. **Chat Components** (`components/chat/*`)
   - ChatHeader, MessageBubble, MessageInput
   - Context-aware but platform-agnostic
   - Use ChatContext for state management

3. **Journal Components** (`components/journal/*`)
   - ConversationCard, ConversationList, ChatExport
   - Conversation and journal entry management
   - Export functionality

4. **Device Components** (`components/device/*`)
   - UnifiedDevicesView, AssemblySupplyView
   - AuditTrailView, ChainOfTrustView
   - Device and supply chain management

5. **Settings Components** (`components/settings/*`)
   - LLMSettings, ModelOnboarding, OllamaCorsHelp
   - Configuration and onboarding flows
   - AI model and system settings

6. **Presentational Components** (`components/*`)
   - MessageView, ParticipantAvatars, ProposalCard
   - Receive data via props
   - No platform-specific logic

## Usage

### Install in your platform package

```json
{
  "dependencies": {
    "@lama/ui": "file:../../lama.ui"
  }
}
```

### Import components

```typescript
import { Button, Card } from '@lama/ui'
import { ChatHeader, MessageView } from '@lama/ui'
```

### Configure TypeScript paths (optional)

```json
{
  "compilerOptions": {
    "paths": {
      "@lama/ui": ["../../lama.ui/src"],
      "@lama/ui/*": ["../../lama.ui/src/*"]
    }
  }
}
```

### Include in Tailwind content

```javascript
export default {
  content: [
    "./src/**/*.{ts,tsx}",
    "../../lama.ui/src/**/*.{ts,tsx}" // Include shared components
  ]
}
```

## Styling

This package uses:
- **Tailwind CSS** for utility classes
- **shadcn/ui** design system
- **CSS Modules** for component-specific styles (`.css` files)

### Theme Variables

Ensure your platform defines these CSS variables:

```css
:root {
  --background: 0 0% 100%;
  --foreground: 222.2 84% 4.9%;
  --primary: 222.2 47.4% 11.2%;
  --primary-foreground: 210 40% 98%;
  /* ... see tailwind.config.js for full list */
}
```

## Development

### Type Checking

```bash
npm run typecheck
```

### Linting

```bash
npm run lint
```

## Platform Integration

### Browser Platform

Uses the Model pattern from lama.core with IndexedDB storage:

```typescript
import { ChatView } from '@lama/ui'
import { useModel } from '@/model'

function App() {
  const model = useModel()

  return <ChatView conversationId="topic-1" />
}
```

### Electron Platform

Uses IPC to communicate with Node.js main process:

```typescript
import { ChatView } from '@lama/ui'
import { useIPCMessages } from '@/hooks/useIPCMessages'

function App() {
  return <ChatView conversationId="topic-1" />
}
```

## File Structure

```
lama.ui/
├── src/
│   ├── components/
│   │   ├── ui/              # shadcn/ui primitives
│   │   ├── chat/            # Chat-specific components
│   │   ├── journal/         # Journal/conversation components
│   │   ├── device/          # Device and supply chain components
│   │   ├── settings/        # Settings and configuration components
│   │   ├── KeywordDetail/   # Keyword detail panel
│   │   ├── TopicSummary/    # Topic summary components
│   │   └── *.tsx            # Presentational components
│   ├── lib/
│   │   └── utils.ts         # cn() utility
│   └── index.ts             # Public exports
├── package.json
├── tsconfig.json
└── tailwind.config.js
```

## Contributing

When adding new components:

1. **Keep them platform-agnostic** - No Electron IPC or browser-specific APIs
2. **Use props for data** - Components receive data, don't fetch it
3. **Export from index.ts** - Make components publicly available
4. **Document props** - Use TypeScript interfaces with JSDoc
5. **Style with Tailwind** - Prefer utility classes over custom CSS

## License

MIT

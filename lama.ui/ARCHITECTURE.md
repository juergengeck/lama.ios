# lama.ui Architecture

## Purpose

`lama.ui` is a **platform-agnostic UI component library** containing pure React components that can be used across all LAMA platforms (browser, Electron, React Native, etc.).

## What belongs in lama.ui

### YES - Pure UI Components
- React components that receive data as props
- UI state management (local component state, form state)
- Styling and layout
- Type definitions for props interfaces
- UI utilities (formatting, validation, etc.)

### NO - Platform-Specific Code
- NO transport layers or IPC abstractions
- NO data fetching hooks
- NO ONE.core integration
- NO Electron/Node.js APIs
- NO browser-specific APIs (unless via dependency injection)
- NO business logic

## Architecture Pattern

Components in lama.ui follow a **controlled component pattern** where data and callbacks flow down from parent platforms:

```typescript
// ✅ CORRECT - Component receives props
interface MessageViewProps {
  messages: Message[];
  currentUser: string;
  onSendMessage: (content: string) => Promise<void>;
  onDeleteMessage: (id: string) => Promise<void>;
}

export function MessageView({
  messages,
  currentUser,
  onSendMessage,
  onDeleteMessage
}: MessageViewProps) {
  const [inputValue, setInputValue] = useState('');

  const handleSend = async () => {
    await onSendMessage(inputValue);
    setInputValue('');
  };

  return (
    <div>
      {messages.map(msg => (
        <div key={msg.id}>
          {msg.content}
          {msg.senderId === currentUser && (
            <button onClick={() => onDeleteMessage(msg.id)}>Delete</button>
          )}
        </div>
      ))}
      <input
        value={inputValue}
        onChange={e => setInputValue(e.target.value)}
      />
      <button onClick={handleSend}>Send</button>
    </div>
  );
}
```

```typescript
// ❌ WRONG - Component fetches data itself
export function MessageView() {
  const [messages, setMessages] = useState([]);
  const client = useLamaClient(); // NO! Platform-specific

  useEffect(() => {
    client.getMessages().then(setMessages); // NO! Data fetching
  }, []);

  const handleSend = async (content: string) => {
    await client.sendMessage(content); // NO! Platform-specific
  };

  return <div>...</div>;
}
```

## Platform Integration

Platforms (lama.browser, lama.cube) are responsible for:
1. Creating plan instances with platform-specific dependencies
2. Fetching data from plans
3. Managing application state
4. Providing data and callbacks to lama.ui components

### lama.browser Example

```typescript
// browser-ui/src/App.tsx
import { MessageView } from '@lama/ui';
import { chatPlan } from './plans/chat';

function App() {
  const [messages, setMessages] = useState([]);

  useEffect(() => {
    // Direct plan access in browser
    chatPlan.getMessages({ topicId: 'abc' }).then(setMessages);
  }, []);

  const handleSend = async (content: string) => {
    await chatPlan.sendMessage({ topicId: 'abc', content });
    // Refresh messages
    const updated = await chatPlan.getMessages({ topicId: 'abc' });
    setMessages(updated);
  };

  return (
    <MessageView
      messages={messages}
      currentUser="user-123"
      onSendMessage={handleSend}
      onDeleteMessage={() => {}}
    />
  );
}
```

### lama.cube Example

```typescript
// electron-ui/src/App.tsx
import { MessageView } from '@lama/ui';

function App() {
  const [messages, setMessages] = useState([]);

  useEffect(() => {
    // IPC call to main process
    window.electronAPI.invoke('chat:getMessages', { topicId: 'abc' })
      .then(setMessages);
  }, []);

  const handleSend = async (content: string) => {
    await window.electronAPI.invoke('chat:sendMessage', {
      topicId: 'abc',
      content
    });
    // Refresh messages
    const updated = await window.electronAPI.invoke('chat:getMessages', {
      topicId: 'abc'
    });
    setMessages(updated);
  };

  return (
    <MessageView
      messages={messages}
      currentUser="user-123"
      onSendMessage={handleSend}
      onDeleteMessage={() => {}}
    />
  );
}
```

## Benefits

1. **Reusability**: Components work on any platform without modification
2. **Testability**: Easy to test with mock props
3. **Simplicity**: No complex abstractions or transport layers
4. **Performance**: Platforms can optimize data fetching for their environment
5. **Type Safety**: Full TypeScript support with prop types
6. **Maintainability**: Clear separation between UI and business logic

## Directory Structure

```
lama.ui/
├── src/
│   ├── components/       # React components
│   │   ├── chat/         # Chat-related components
│   │   ├── settings/     # Settings components
│   │   ├── ui/           # Base UI components
│   │   └── ...
│   ├── hooks/            # UI-only hooks (useLocalStorage, etc.)
│   ├── lib/              # UI utilities
│   ├── styles/           # CSS/styling
│   └── types/            # Type definitions
├── package.json
├── tsconfig.json
└── ARCHITECTURE.md       # This file
```

## Migration Notes

**Removed files** (platform-specific):
- `src/transport/` - Transport abstractions don't belong in UI
- `src/bridge/` - Platform bridge abstractions
- `src/hooks/useLamaClient.tsx` - Data fetching hooks
- `src/services/word-cloud-settings-service.ts` - Uses window.electronAPI

**Kept files**:
- `src/services/attachments/AttachmentService.ts` - Pure browser ONE.core implementation (for browser platform)

## See Also

- `/docs/PLAN-BASED-ARCHITECTURE.md` - Overall architecture documentation
- `lama.browser/` - Browser platform implementation
- `lama.cube/` - Electron platform implementation

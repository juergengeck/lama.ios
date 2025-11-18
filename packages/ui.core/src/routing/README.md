# Platform-Agnostic Routing for LAMA

This routing system provides a unified API that works across both web (React) and mobile (React Native/Expo) platforms.

## Features

✅ **Platform-Agnostic**: Same API works on web and mobile
✅ **Type-Safe**: Full TypeScript support with route params
✅ **Browser Back/Forward**: Proper history navigation on web
✅ **Deep Linking**: Support for direct URLs and mobile app links
✅ **Named Routes**: Navigate by route name with params
✅ **Query Parameters**: Parse and access URL query params
✅ **Hash Support**: Handle URL fragments (for invitations)

## Quick Start (Web/Browser)

```typescript
import { RouterProvider, BrowserHistoryAdapter, LAMA_ROUTES } from '@lama/ui/routing';

// Create adapter once at app root
const adapter = new BrowserHistoryAdapter(LAMA_ROUTES);

function App() {
  return (
    <RouterProvider adapter={adapter}>
      <YourAppContent />
    </RouterProvider>
  );
}
```

## Using Navigation Hooks

```typescript
import { useNavigate, useParams, useQuery, useLocation } from '@lama/ui/routing';

function ChatScreen() {
  const navigate = useNavigate();
  const params = useParams<{ conversationId: string }>();
  const query = useQuery();
  const location = useLocation();

  // Navigate to a path
  const handleOpenSettings = () => {
    navigate('/settings');
  };

  // Navigate with route params
  const handleOpenChat = (id: string) => {
    navigate(`/chat/${id}`);
  };

  // Go back
  const { goBack, canGoBack } = useNavigationActions();
  if (canGoBack) {
    goBack();
  }

  return (
    <div>
      <h1>Chat: {params.conversationId}</h1>
      <p>Current path: {location.pathname}</p>
      {query.invited && <p>Invitation mode: {query.invited}</p>}
    </div>
  );
}
```

## Named Routes

Instead of hardcoding paths, use named routes:

```typescript
import { useRouter } from '@lama/ui/routing';

function Component() {
  const { navigateToRoute } = useRouter();

  // Navigate to chat with ID
  navigateToRoute('chat', { conversationId: 'abc123' });

  // Navigate to settings section
  navigateToRoute('settings-section', { section: 'llm' });
}
```

## Available Routes

Default LAMA routes (from `LAMA_ROUTES`):

| Route Name | Path | Params |
|------------|------|--------|
| `root` | `/` | - |
| `login` | `/login` | - |
| `onboarding` | `/onboarding` | - |
| `chats` | `/chats` | - |
| `chat` | `/chat/:conversationId` | `conversationId` |
| `journal` | `/journal` | - |
| `contacts` | `/contacts` | - |
| `contact` | `/contact/:personId` | `personId` |
| `devices` | `/devices` | - |
| `settings` | `/settings` | - |
| `settings-section` | `/settings/:section` | `section` |
| `purchase` | `/purchase` | - |
| `invite-device` | `/invites/inviteDevice` | - |
| `invite-partner` | `/invites/invitePartner` | - |
| `verification` | `/v/:shortCode` | `shortCode` |

## Navigation Options

```typescript
// Replace current history entry (no back button)
navigate('/login', { replace: true });

// Pass state to next route
navigate('/chat/abc', { state: { fromInvite: true } });
```

## Browser Back/Forward Support

The routing system automatically handles browser back/forward buttons:

```typescript
function NavigationControls() {
  const { goBack, goForward, canGoBack, canGoForward } = useNavigationActions();

  return (
    <div>
      <button onClick={goBack} disabled={!canGoBack}>Back</button>
      <button onClick={goForward} disabled={!canGoForward}>Forward</button>
    </div>
  );
}
```

## Deep Linking

### Web
Direct URLs work automatically:
- `https://lama.one/chat/abc123` → Opens chat with ID abc123
- `https://lama.one/settings/llm` → Opens LLM settings section

### React Native
See `./adapters/README-ReactNative.md` for mobile deep linking setup.

## Custom Route Definitions

You can define your own routes:

```typescript
import type { RouteDefinition } from '@lama/ui/routing';

const MY_ROUTES: RouteDefinition[] = [
  {
    path: '/dashboard',
    name: 'dashboard',
  },
  {
    path: '/profile/:userId',
    name: 'profile',
  },
  {
    path: '/admin',
    name: 'admin',
    children: [
      { path: '/admin/users', name: 'admin-users' },
      { path: '/admin/settings', name: 'admin-settings' },
    ],
  },
];

const adapter = new BrowserHistoryAdapter(MY_ROUTES);
```

## React Native Usage

See `./adapters/README-ReactNative.md` for complete React Native/Expo implementation guide.

## Advanced: Custom Adapter

To support other platforms, implement the `RouterAdapter` interface:

```typescript
import type { RouterAdapter, RouteLocation } from '@lama/ui/routing';

class MyCustomAdapter implements RouterAdapter {
  getLocation(): RouteLocation {
    // Return current route location
  }

  navigate(path: string, options?: NavigationOptions): void {
    // Navigate to path
  }

  // ... implement other methods
}
```

## Migration from Manual State Management

**Before** (manual useState):
```typescript
const [activeTab, setActiveTab] = useState('chats');
const [selectedId, setSelectedId] = useState<string>();

<button onClick={() => {
  setActiveTab('chat');
  setSelectedId('abc123');
}}>
  Open Chat
</button>
```

**After** (routing):
```typescript
const navigate = useNavigate();
const params = useParams();

// URL automatically reflects state: /chat/abc123
<button onClick={() => navigate('/chat/abc123')}>
  Open Chat
</button>
```

**Benefits**:
- ✅ Browser back button works
- ✅ Direct links work (bookmark, share)
- ✅ Browser history tracks navigation
- ✅ State persists across page refreshes
- ✅ No manual state management needed

## Testing

```typescript
import { BrowserHistoryAdapter } from '@lama/ui/routing';

test('navigation works', () => {
  const adapter = new BrowserHistoryAdapter(LAMA_ROUTES);

  // Navigate to chat
  adapter.navigateToRoute('chat', { conversationId: 'test123' });

  // Check location
  const location = adapter.getLocation();
  expect(location.pathname).toBe('/chat/test123');
  expect(location.params.conversationId).toBe('test123');
});
```

## Architecture

```
┌─────────────────────────────────────┐
│   Your React Components             │
│   (use navigation hooks)            │
└────────────┬────────────────────────┘
             │
             ▼
┌─────────────────────────────────────┐
│   RouterContext (lama.ui)           │
│   Platform-agnostic hooks & state   │
└────────────┬────────────────────────┘
             │
             ▼
┌─────────────────────────────────────┐
│   RouterAdapter Interface           │
│   (abstraction layer)               │
└────────────┬────────────────────────┘
             │
      ┌──────┴──────┐
      ▼             ▼
┌──────────┐  ┌──────────────┐
│ Browser  │  │ Expo Router  │
│ History  │  │ (React Nat.) │
│ API      │  │              │
└──────────┘  └──────────────┘
```

## Troubleshooting

**Problem**: "useRouter must be used within RouterProvider"
- **Solution**: Wrap your app in `<RouterProvider>`

**Problem**: Browser back button doesn't update UI
- **Solution**: Use `useLocation()` to trigger re-renders on route changes

**Problem**: Direct URLs don't work
- **Solution**: Configure your web server to serve index.html for all routes (SPA routing)

**Problem**: Route params are empty
- **Solution**: Ensure route pattern matches (e.g., `/chat/:id` not `/chat/:conversationId`)

## Examples

See:
- Web: `/lama.browser/browser-ui/src/AppWithRouting.tsx`
- React Native: `./adapters/README-ReactNative.md`

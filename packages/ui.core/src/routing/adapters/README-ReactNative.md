# React Native / Expo Router Adapter

This document describes how to implement a RouterAdapter for React Native platforms using Expo Router.

## Overview

React Native apps use different navigation libraries:
- **Expo Router** (recommended for new Expo apps)
- **React Navigation** (more mature, more control)

The RouterAdapter interface allows lama.ui components to work with either.

## Expo Router Implementation

Expo Router uses file-based routing similar to Next.js. Here's how to implement the adapter:

```typescript
// ExpoRouterAdapter.ts
import { router, usePathname, useGlobalSearchParams } from 'expo-router';
import type { RouterAdapter, RouteLocation, RouteParams, NavigationOptions } from '@lama/ui/routing';

export class ExpoRouterAdapter implements RouterAdapter {
  private listeners: Set<(location: RouteLocation) => void> = new Set();

  getLocation(): RouteLocation {
    // Expo Router provides hooks - we need to store these in adapter
    // This is called outside React, so we cache the last known location
    return this.cachedLocation;
  }

  navigate(path: string, options: NavigationOptions = {}): void {
    if (options.replace) {
      router.replace(path);
    } else {
      router.push(path);
    }
  }

  navigateToRoute(name: string, params: RouteParams = {}, options: NavigationOptions = {}): void {
    // Build path from route name and params
    const route = this.routes.find(r => r.name === name);
    if (!route) {
      console.error(`Route not found: ${name}`);
      return;
    }

    // Convert "/chat/:conversationId" + { conversationId: "abc" } => "/chat/abc"
    let path = route.path;
    Object.entries(params).forEach(([key, value]) => {
      path = path.replace(`:${key}`, value);
    });

    this.navigate(path, options);
  }

  goBack(): void {
    router.back();
  }

  goForward(): void {
    // Expo Router doesn't support forward navigation
    console.warn('Forward navigation not supported in Expo Router');
  }

  canGoBack(): boolean {
    return router.canGoBack();
  }

  canGoForward(): boolean {
    return false;
  }

  onRouteChange(listener: (location: RouteLocation) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
```

## Expo Router App Structure

```
lama.mobile/
  app/
    _layout.tsx          # Root layout with RouterProvider
    index.tsx            # Home/Login screen
    (tabs)/              # Tab navigator group
      _layout.tsx        # Tab layout
      chats.tsx          # /chats
      journal.tsx        # /journal
      contacts.tsx       # /contacts
      settings.tsx       # /settings
    chat/
      [conversationId].tsx  # /chat/:conversationId
    invites/
      inviteDevice.tsx      # /invites/inviteDevice
      invitePartner.tsx     # /invites/invitePartner
```

### Root Layout (_layout.tsx)

```typescript
import { RouterProvider } from '@lama/ui/routing';
import { ExpoRouterAdapter } from './adapters/ExpoRouterAdapter';
import { Slot } from 'expo-router';

const adapter = new ExpoRouterAdapter(LAMA_ROUTES);

export default function RootLayout() {
  return (
    <RouterProvider adapter={adapter}>
      <Slot />
    </RouterProvider>
  );
}
```

### Using Navigation in Components

```typescript
import { useNavigate, useParams, useQuery } from '@lama/ui/routing';

function ChatScreen() {
  const navigate = useNavigate();
  const { conversationId } = useParams<{ conversationId: string }>();
  const query = useQuery();

  const handleOpenSettings = () => {
    navigate('/settings');
  };

  return <View>...</View>;
}
```

## React Navigation Implementation

For apps using React Navigation (more manual setup):

```typescript
import { NavigationContainer, useNavigation, useRoute } from '@react-navigation/native';

export class ReactNavigationAdapter implements RouterAdapter {
  private navigationRef: any;

  constructor(navigationRef: any) {
    this.navigationRef = navigationRef;
  }

  navigate(path: string, options: NavigationOptions = {}): void {
    // Parse path and extract screen name
    const [screen, ...rest] = path.split('/').filter(Boolean);

    if (options.replace) {
      this.navigationRef.current?.replace(screen, { path: rest.join('/') });
    } else {
      this.navigationRef.current?.navigate(screen, { path: rest.join('/') });
    }
  }

  // ... implement other methods
}
```

## Key Differences: Web vs React Native

| Feature | Web (History API) | React Native (Expo Router) |
|---------|------------------|---------------------------|
| Route matching | Manual regex | File-based automatic |
| Back button | browser back button | Android hardware back |
| Deep linking | URL in browser | expo-linking configuration |
| Query params | URLSearchParams | useGlobalSearchParams() |
| Hash | window.location.hash | Not supported (use query params) |

## Deep Linking Configuration

For React Native, configure deep linking in app.json:

```json
{
  "expo": {
    "scheme": "lama",
    "web": {
      "bundler": "metro"
    },
    "plugins": [
      [
        "expo-router",
        {
          "origin": "https://lama.one"
        }
      ]
    ]
  }
}
```

This allows URLs like:
- `lama://chat/abc123` (custom scheme)
- `https://lama.one/chat/abc123` (universal link)

## Testing

```typescript
// Test navigation
const adapter = new ExpoRouterAdapter(LAMA_ROUTES);

// Navigate to chat
adapter.navigateToRoute('chat', { conversationId: 'abc123' });

// Check location
const location = adapter.getLocation();
expect(location.pathname).toBe('/chat/abc123');
expect(location.params.conversationId).toBe('abc123');
```

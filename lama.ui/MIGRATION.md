# Migration Guide: Using @lama/ui in lama.cube

This guide explains how to migrate lama.cube components to use the shared @lama/ui package.

## Setup Complete ✅

The following setup has already been completed:

1. **Package installed**: `@lama/ui` is in `electron-ui/package.json`
2. **Tailwind configured**: `tailwind.config.js` includes `../../lama.ui/src/**/*.{js,ts,jsx,tsx}`
3. **TypeScript paths**: `tsconfig.json` has `@lama/ui` and `@lama/ui/*` aliases
4. **Dependencies installed**: Run `npm install` in `electron-ui` to link the package

## How to Use @lama/ui Components

### Option 1: Direct Import (Recommended)

Import directly from the package:

```typescript
// Before
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

// After
import { Button, Card } from '@lama/ui'
```

### Option 2: Specific Import

For tree-shaking or explicit imports:

```typescript
import { Button } from '@lama/ui/components/ui/button'
import { ChatHeader } from '@lama/ui/components/chat/ChatHeader'
```

## Migration Examples

### Example 1: Simple Component

**Before** (`src/components/SettingsView.tsx`):
```typescript
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardContent } from '@/components/ui/card'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
```

**After**:
```typescript
import {
  Button,
  Card, CardHeader, CardContent,
  Tabs, TabsList, TabsTrigger, TabsContent
} from '@lama/ui'
```

### Example 2: Chat Components

**Before** (`src/components/ChatView.tsx`):
```typescript
import { MessageView } from '@/components/MessageView'
import { ChatHeader } from '@/components/chat/ChatHeader'
import { EnhancedMessageInput } from '@/components/chat/EnhancedMessageInput'
```

**After**:
```typescript
import {
  MessageView,
  ChatHeader,
  EnhancedMessageInput
} from '@lama/ui'
```

### Example 3: Mixed Local + Shared

Some components remain platform-specific:

```typescript
// Shared UI components from @lama/ui
import { Button, Card, ChatHeader } from '@lama/ui'

// Platform-specific components stay local
import { LoginDeploy } from '@/components/LoginDeploy'
import { SettingsView } from '@/components/SettingsView'
```

## What Components to Migrate

### ✅ MIGRATE THESE (Now in @lama/ui)

**UI Primitives**:
- All `components/ui/*` (Button, Card, Dialog, Input, etc.)

**Chat Components**:
- `ChatHeader`, `ChatContext`
- `EnhancedMessageBubble`, `EnhancedMessageInput`
- `FormattedMessageContent`
- `MessageHistory`, `MessageContextMenu`
- `KeywordDisplay`, `KeywordLine`

**Presentational Components**:
- `MessageView`
- `ParticipantAvatars`
- `ProposalCard`, `ProposalCarousel`

**Feature Components**:
- `KeywordDetail/*`
- `TopicSummary/*`

### ❌ KEEP THESE (Platform-specific to lama.cube)

- `LoginDeploy.tsx` - Uses Electron IPC
- `SettingsView.tsx` - Uses Electron-specific state
- `DeviceManager.tsx` - Electron-specific
- `ConnectionsView.tsx` - Uses Electron IPC
- `ContactsView.tsx` - Uses Electron IPC
- `ChatView.tsx` - Uses Electron hooks (but imports @lama/ui components)
- `ChatLayout.tsx` - Uses Electron hooks (but imports @lama/ui components)

## Step-by-Step Migration

### 1. Identify Imports

Find components importing from local paths:

```bash
cd electron-ui
grep -r "from '@/components/ui" src/
grep -r "from '@/components/chat" src/
```

### 2. Update Imports

Replace local imports with @lama/ui:

```typescript
// Find
import { Button } from '@/components/ui/button'

// Replace with
import { Button } from '@lama/ui'
```

### 3. Test the Component

```bash
npm run typecheck  # Check TypeScript errors
npm run dev        # Test in dev mode
```

### 4. Remove Duplicate Files (Optional)

Once migrated, you can remove duplicates:

```bash
# DON'T do this yet - keep for reference during migration
# rm src/components/ui/button.tsx
# rm src/components/chat/ChatHeader.tsx
```

## CSS and Styling

CSS files are included in @lama/ui:

**Before**:
```typescript
import './MessageView.css'
import { MessageView } from '@/components/MessageView'
```

**After**:
```typescript
// CSS is imported automatically by @lama/ui
import { MessageView } from '@lama/ui'
```

## Troubleshooting

### "Module not found: @lama/ui"

1. Check `package.json` has: `"@lama/ui": "file:../../lama.ui"`
2. Run: `npm install` in `electron-ui/`
3. Verify symlink: `ls -la node_modules/@lama/`

### TypeScript errors after import

1. Check `tsconfig.json` paths include `@lama/ui`
2. Run: `npm run typecheck`
3. Restart your IDE/TypeScript server

### Styles not applying

1. Check `tailwind.config.js` content includes `../../lama.ui/src/**/*.{js,ts,jsx,tsx}`
2. Rebuild: `npm run build`
3. Clear cache: `rm -rf .vite`

### Import resolution issues

Use explicit imports if tree-shaking fails:

```typescript
// Instead of
import { Button } from '@lama/ui'

// Use
import { Button } from '@lama/ui/components/ui/button'
```

## Migration Checklist

- [x] Package.json updated with @lama/ui dependency
- [x] npm install completed
- [x] Tailwind config includes lama.ui content
- [x] TypeScript paths configured
- [ ] Update SettingsView.tsx to use @lama/ui
- [ ] Update ChatView.tsx to use @lama/ui
- [ ] Update ChatLayout.tsx to use @lama/ui
- [ ] Update ContactsView.tsx to use @lama/ui
- [ ] Update DeviceSetup.tsx to use @lama/ui
- [ ] Test all migrated components
- [ ] Remove duplicate UI component files (optional)

## Next Steps

1. **Start small**: Migrate one component at a time
2. **Test thoroughly**: Run dev server after each migration
3. **Keep local copies**: Don't delete originals until fully tested
4. **Report issues**: If something doesn't work, check lama.ui/src for the latest version

## Benefits After Migration

- ✅ Single source of truth for UI components
- ✅ Shared updates benefit both browser and cube
- ✅ Smaller electron-ui bundle (no duplicates)
- ✅ Consistent styling across platforms
- ✅ Easier to maintain and update

## Getting Help

- Check `lama.ui/README.md` for component documentation
- See examples in `lama.browser/browser-ui/src/components` (already using @lama/ui)
- File structure: `lama.ui/src/components/` mirrors old structure

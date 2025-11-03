# Example: Using @lama/ui in lama.cube

This example shows how SettingsView.tsx was migrated to use @lama/ui.

## Before Migration

```typescript
import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Progress } from '@/components/ui/progress'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
```

**Problems:**
- 9 separate import statements for UI components
- Imports from local `@/components/ui/*` paths
- Hard to maintain - have to update each import individually
- Duplicates code across lama.browser and lama.cube

## After Migration

```typescript
import { useState, useEffect } from 'react'
import {
  Card, CardContent, CardHeader, CardTitle, CardDescription,
  Button,
  Input,
  Label,
  Badge,
  Separator,
  ScrollArea,
  Progress,
  Alert, AlertDescription,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@lama/ui'
```

**Benefits:**
- Single import statement for all UI components
- Imports from shared `@lama/ui` package
- Easy to add new components - just add to the import list
- Shared code means updates benefit both platforms

## Component Usage (Unchanged)

The component code doesn't change at all:

```typescript
export default function SettingsView({ onLogout, onNavigate }: SettingsViewProps) {
  return (
    <div className="flex h-full">
      <ScrollArea className="flex-1 p-6">
        <Card className="mb-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5" />
              Profile Settings
            </CardTitle>
            <CardDescription>
              Manage your account and preferences
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline">
              <Save className="mr-2 h-4 w-4" />
              Save Changes
            </Button>
          </CardContent>
        </Card>
      </ScrollArea>
    </div>
  )
}
```

## Migration Steps

1. **Identify imports**: Find all imports from `@/components/ui/*`
2. **Group imports**: Combine all UI components into one import from `@lama/ui`
3. **Test**: Run `npm run typecheck` and `npm run dev`
4. **Verify**: Check that styling and functionality work correctly

## Result

✅ **File location**: `lama.cube/electron-ui/src/components/SettingsView.tsx`
✅ **Import source**: `@lama/ui`
✅ **Lines saved**: 8 import statements → 1 import statement
✅ **Maintenance**: Future updates to UI components automatically available
✅ **Consistency**: Same components used in lama.browser and lama.cube

## Try It Yourself

Apply this same pattern to other components:

```bash
cd lama.cube/electron-ui

# Find components using local UI imports
grep -r "from '@/components/ui" src/components/

# Update each file following this example
# Test after each change
npm run typecheck
npm run dev
```

## Next Components to Migrate

Good candidates for migration:
- `ChatView.tsx` - Uses Button, Card, Badge
- `ChatLayout.tsx` - Uses Tabs, ScrollArea
- `ContactsView.tsx` - Uses Card, Button, Input
- `DeviceSetup.tsx` - Uses Card, Button, Progress

Platform-specific components (keep using local imports):
- `LoginDeploy.tsx` - Electron-specific IPC
- `InstancesView.tsx` - Electron-specific storage

# Integration Checklist: Unified Plan System MVP

**Status**: Ready for Integration
**Estimated Time**: 30-60 minutes

---

## Prerequisites

- [ ] All MVP files have been created (17 files)
- [ ] TypeScript builds without errors in affected packages
- [ ] lama.cube and lama.ui are buildable

---

## Phase 1: Build Verification (5 minutes)

### Step 1.1: Build Core Packages

```bash
# Build refinio.api
cd packages/refinio.api
npm run build

# Build chat.core
cd ../../chat.core
npm run build
```

**Verify**: No TypeScript errors, `.js` files created alongside `.ts` files

### Step 1.2: Build lama.ui

```bash
cd ../lama.ui
npm run build
```

**Verify**: Transport adapters and hooks compile successfully

---

## Phase 2: Main Process Integration (10 minutes)

### Step 2.1: Add Preload Script Exposure

**File**: `lama.cube/preload/electron-preload.ts` (or similar)

**Add**:
```typescript
import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('electronAPI', {
  invoke: (operation: string, request: any) =>
    ipcRenderer.invoke('plan:invoke', operation, request),

  on: (channel: string, callback: (data: any) => void) => {
    const listener = (_event: any, data: any) => callback(data);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  }
});
```

**Verify**:
- [ ] `window.electronAPI` type is defined
- [ ] Preload script is configured in BrowserWindow

### Step 2.2: Initialize Plan System in Main Process

**File**: `lama.cube/main/app.ts`

**Import**:
```typescript
import { initializeUnifiedPlanSystem } from './registry/unified-plan-system.js';
```

**In `initialize()` method, after node provisioning**:
```typescript
// After ONE.core initialization...

// Initialize Unified Plan System
try {
  console.log('[MainApp] Initializing Unified Plan System...');
  const planSystem = await initializeUnifiedPlanSystem({
    nodeOneCore: this.nodeOneCore,  // your ONE.core instance
    leuteModel: this.leuteModel      // optional, if available
  });
  console.log('[MainApp] Unified Plan System initialized successfully');
  console.log('[MainApp] Registered operations:', planSystem.registry.list());
} catch (error) {
  console.error('[MainApp] Failed to initialize Unified Plan System:', error);
  // Don't throw - allow app to continue with old IPC handlers
}
```

**Verify**:
- [ ] App starts without errors
- [ ] Console shows: "Unified Plan System initialized successfully"
- [ ] Console lists registered operations (should show `chat:exportHistory`)

---

## Phase 3: Renderer Process Integration (10 minutes)

### Step 3.1: Add TransportProvider to Root

**File**: `lama.cube/renderer/src/main.tsx` (or entry point)

**Import**:
```typescript
import { TransportProvider } from '@lama/ui/hooks/useLamaClient';
import { IPCTransportAdapter } from '@lama/ui/transport/IPCTransportAdapter';
```

**Wrap root component**:
```typescript
const adapter = new IPCTransportAdapter();

root.render(
  <React.StrictMode>
    <TransportProvider adapter={adapter}>
      <App />
    </TransportProvider>
  </React.StrictMode>
);
```

**Verify**:
- [ ] App renders without errors
- [ ] No console warnings about missing TransportProvider

### Step 3.2: Add ChatExport Component to UI

**Option A**: Add to existing conversation view

**File**: Your conversation/chat component (e.g., `ConversationView.tsx`)

```typescript
import { ChatExport } from '@lama/ui/components/ChatExport';

function ConversationView({ topicId }) {
  return (
    <div>
      {/* Existing conversation UI */}

      {/* Add export component */}
      <ChatExport
        topicId={topicId}
        onExportSuccess={(filename) => {
          console.log('Exported successfully:', filename);
          // Optional: Show toast notification
        }}
        onExportError={(error) => {
          console.error('Export failed:', error);
          // Optional: Show error notification
        }}
      />
    </div>
  );
}
```

**Option B**: Test in DevTools console first

Open DevTools in renderer process:
```javascript
// Test direct invocation
const result = await window.electronAPI.invoke('chat:exportHistory', {
  topicId: 'your-topic-id-here',
  format: 'json'
});
console.log('Export result:', result);
```

**Verify**:
- [ ] Export buttons appear in UI
- [ ] Clicking export doesn't crash
- [ ] Console shows export activity

---

## Phase 4: End-to-End Testing (15 minutes)

### Step 4.1: Test Direct IPC

Open renderer DevTools console:

```javascript
// Test that electronAPI is available
console.log('electronAPI:', window.electronAPI);

// Should show: { invoke: ƒ, on: ƒ }

// Test operation invocation
const result = await window.electronAPI.invoke('chat:exportHistory', {
  topicId: 'test-topic-123',
  format: 'json'
});

console.log('Result:', result);
// Should show: { success: true, result: { data: "...", filename: "..." } }
```

**Verify**:
- [ ] `electronAPI` is defined
- [ ] `invoke` returns a result
- [ ] Result has `success: true` and `result` object
- [ ] Main process console shows operation execution

### Step 4.2: Test Through React Hook

Create a test component or use existing one:

```typescript
import { useLamaClient } from '@lama/ui/hooks/useLamaClient';

function TestComponent() {
  const client = useLamaClient();

  const handleTest = async () => {
    try {
      const result = await client.chat.exportHistory({
        topicId: 'test-topic-123',
        format: 'json'
      });
      console.log('Export successful:', result);
      alert('Export worked! Check console for details.');
    } catch (error) {
      console.error('Export failed:', error);
      alert('Export failed: ' + error.message);
    }
  };

  return <button onClick={handleTest}>Test Export</button>;
}
```

**Verify**:
- [ ] Button click triggers export
- [ ] Success: Alert shows "Export worked!"
- [ ] Console shows result data
- [ ] Type safety: IDE autocompletes `client.chat.exportHistory`

### Step 4.3: Test ChatExport Component

1. Navigate to a conversation with real messages
2. Click "Export JSON"
3. Verify file downloads
4. Open downloaded JSON file
5. Verify it contains conversation data

**Verify**:
- [ ] Export JSON works and downloads file
- [ ] Export Markdown works and downloads file
- [ ] Export HTML works and downloads file
- [ ] Downloaded files contain expected data
- [ ] Filenames follow pattern: `export-{topicId}.{format}`

### Step 4.4: Verify Metrics Collection

In main process console or add debug output:

```typescript
// After some exports, check metrics
const metrics = planSystem.registry.getMetrics('chat:exportHistory');
console.log('Export metrics:', metrics);
```

Expected output:
```
{
  count: 5,
  successCount: 5,
  failureCount: 0,
  avgTime: 12.4,  // milliseconds
  p50: 10.5,
  p95: 18.2,
  p99: 18.2,
  // ...
}
```

**Verify**:
- [ ] `count` increases with each export
- [ ] `avgTime` is reasonable (<100ms for small chats)
- [ ] `successCount` matches number of successful exports
- [ ] `failureCount` is 0 (or expected for error tests)

---

## Phase 5: Error Handling Testing (10 minutes)

### Test 5.1: Invalid Topic ID

```javascript
// In DevTools console:
const result = await window.electronAPI.invoke('chat:exportHistory', {
  topicId: 'nonexistent-topic',
  format: 'json'
});

console.log('Error result:', result);
// Should show: { success: false, error: { code: 'NOT_FOUND', message: '...' } }
```

**Verify**:
- [ ] Error returned (not thrown)
- [ ] Error has structured format
- [ ] UI shows appropriate error message

### Test 5.2: Invalid Format

```javascript
const result = await window.electronAPI.invoke('chat:exportHistory', {
  topicId: 'valid-topic',
  format: 'invalid-format'  // Not 'json' | 'markdown' | 'html'
});

console.log('Validation error:', result);
// Should show: { success: false, error: { code: 'VALIDATION_ERROR', ... } }
```

**Verify**:
- [ ] Validation error returned
- [ ] Error mentions invalid format
- [ ] TypeScript should warn about invalid format (if typed)

### Test 5.3: Missing Parameters

```javascript
const result = await window.electronAPI.invoke('chat:exportHistory', {
  topicId: 'valid-topic'
  // format is required but missing
});

console.log('Validation error:', result);
```

**Verify**:
- [ ] Validation error returned
- [ ] Error mentions missing required field

---

## Phase 6: Performance Verification (5 minutes)

### Test Small Chat Export

```javascript
console.time('Small chat export');
const result = await window.electronAPI.invoke('chat:exportHistory', {
  topicId: 'small-chat',  // <10 messages
  format: 'json'
});
console.timeEnd('Small chat export');
```

**Target**: <20ms for small chats

### Test Large Chat Export

```javascript
console.time('Large chat export');
const result = await window.electronAPI.invoke('chat:exportHistory', {
  topicId: 'large-chat',  // 100+ messages
  format: 'json'
});
console.timeEnd('Large chat export');
```

**Target**: <200ms for large chats

**Verify**:
- [ ] Small chat: <20ms
- [ ] Large chat: <200ms
- [ ] No UI freezing during export
- [ ] Metrics reflect actual performance

---

## Troubleshooting

### Issue: "electronAPI is not defined"

**Cause**: Preload script not configured correctly

**Fix**:
1. Verify preload script path in BrowserWindow configuration
2. Check `contextBridge.exposeInMainWorld` is called
3. Restart app completely

### Issue: "Unknown operation: chat:exportHistory"

**Cause**: Plan not registered or initialization failed

**Fix**:
1. Check main process console for initialization errors
2. Verify `initializeUnifiedPlanSystem()` was called
3. Check `registry.list()` output includes operation
4. Verify ExportPlan import path is correct

### Issue: "Cannot read property 'chat' of undefined"

**Cause**: Missing TransportProvider

**Fix**:
1. Verify component is wrapped in `<TransportProvider>`
2. Check that adapter is created before rendering
3. Verify import paths are correct

### Issue: Export returns empty data

**Cause**: Topic has no messages or ONE.core not initialized

**Fix**:
1. Verify topic actually has messages
2. Check ONE.core instance is properly passed to initialization
3. Add debug logging in ExportPlan to trace execution

### Issue: TypeScript errors on `client.chat.exportHistory`

**Cause**: Type definitions not properly exported

**Fix**:
1. Rebuild `lama.ui` package
2. Verify `@lama/ui` types are being resolved
3. Check tsconfig paths configuration
4. Restart TypeScript server in IDE

---

## Success Criteria Checklist

- [ ] **Build**: All packages build without errors
- [ ] **Init**: Main process shows successful initialization
- [ ] **IPC**: Direct IPC invocation works in DevTools
- [ ] **Hook**: useLamaClient hook works in React components
- [ ] **UI**: ChatExport component renders and functions
- [ ] **Export**: All three formats (JSON, Markdown, HTML) work
- [ ] **Download**: Files download with correct content
- [ ] **Errors**: Invalid inputs return structured errors
- [ ] **Metrics**: Performance metrics are collected
- [ ] **Types**: Full TypeScript autocomplete works in IDE
- [ ] **Performance**: Exports complete in <200ms for typical chats

---

## Next Steps After Integration

### Immediate
1. Test with real conversation data
2. Gather user feedback on export functionality
3. Monitor performance metrics in production

### Short Term (User Story 3)
1. Implement HTTP transport
2. Test same ExportPlan through HTTP
3. Prove true transport portability

### Medium Term
1. Add more operations (send message, create group, etc.)
2. Implement coordination plans for multi-step workflows
3. Add stdio transport for CLI usage

---

## Rollback Plan (If Needed)

If integration causes issues and you need to roll back:

1. **Remove initialization**:
   - Comment out `initializeUnifiedPlanSystem()` call in app.ts
   - App continues with existing IPC handlers

2. **Remove UI components**:
   - Remove `<TransportProvider>` wrapper
   - Remove `<ChatExport>` component usage
   - UI returns to previous state

3. **Keep foundation**:
   - Leave all new packages/files in place
   - No need to delete anything
   - Can resume integration later

**Note**: The Unified Plan System is designed for coexistence with existing IPC handlers. No breaking changes required.

---

**Integration complete when all checkboxes are ✅ checked!**

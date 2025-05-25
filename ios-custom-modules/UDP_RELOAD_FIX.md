# UDP Module Reload Crash Fix

## Problem Description

The UDP module was crashing during React Native app reload due to a race condition between TurboModule cleanup and asynchronous socket operations.

### Root Cause

1. **App Reload Sequence**: When reloading the app, React Native invalidates TurboModules
2. **Async Cleanup**: The original `closeAllSockets()` method used `dispatch_async`, causing delayed socket cleanup
3. **Race Condition**: `GCDAsyncUdpSocket` delegate callbacks could fire **after** the C++ destructor completed
4. **Crash**: Delayed callbacks tried to access the destroyed C++ object

## Solution Implemented

### 1. Synchronous Socket Cleanup

Added `closeAllSocketsSynchronously()` method that:
- Runs on the delegate queue synchronously using `dispatch_sync`
- Immediately closes all sockets and cleans up data structures
- Prevents async delegate callbacks from accessing destroyed objects

### 2. Enhanced Destructor Safety

Updated `UDPDirectModuleCxxImpl::~UDPDirectModuleCxxImpl()` to:
- Use synchronous cleanup instead of async
- Drain the delegate queue to ensure all pending operations complete
- Prevent race conditions during app reload

### 3. Callback Validation

All socket manager callbacks already include safety checks:
```objc
if (!selfPtr || selfPtr->isBeingDestroyed_) {
    NSLog(@"[UDPDirectModuleCxxImpl] Callback called on destroyed module, skipping");
    return;
}
```

## Code Changes

### UDPDirectModuleCxxImpl.mm
- Modified destructor to use synchronous cleanup
- Added delegate queue draining to prevent race conditions

### UDPSocketManager.h
- Added `closeAllSocketsSynchronously` method declaration
- Exposed `delegateQueue` property for cleanup coordination

### UDPSocketManager.mm
- Implemented `closeAllSocketsSynchronously` method
- Added immediate cleanup without waiting for delegate callbacks

## Testing

To verify the fix:
1. Start the app and ensure UDP functionality works
2. Trigger app reload (Cmd+R in development)
3. Verify no crashes occur during reload
4. Confirm UDP functionality still works after reload

## Log Output

Look for these log messages during reload:
```
[UDPDirectModuleCxxImpl] Destructor called
[UDPDirectModuleCxxImpl] Callbacks cleared before socket cleanup
[UDPDirectModuleCxxImpl] All sockets closed synchronously on delegate queue
[UDPDirectModuleCxxImpl] Delegate queue drained of pending operations
[UDPDirectModuleCxxImpl] Socket manager safely released
```

## Future Considerations

This fix ensures safe cleanup during app reload while maintaining the async nature of normal UDP operations. The synchronous cleanup is only used during destruction to prevent race conditions. 
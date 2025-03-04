# QUIC Transport Architecture

## Updated Architecture

Based on the evaluation of the current system and best practices for maintainable code, we've implemented a cleaner architecture with:

1. **Platform-agnostic interface** in `one.core/src/system` - This defines the contract all implementations must follow
2. **Platform-specific implementation** in `src/system/expo` - The Expo-specific implementation of the QUIC transport
3. **Direct imports** of the needed implementation rather than complex factory patterns

### Key Changes

1. **Simplified Implementation**: 
   - Removed the redundant `MinimalQuicTransport`/`PassthroughQuicTransport` classes
   - Kept only the `ExpoQuicTransport` class which extends `EventEmitter` properly
   - Ensured all required EventEmitter methods are available

2. **Interface Compliance**:
   - Made sure `ExpoQuicTransport` implements all required methods
   - Added proper event handling for socket messages and errors
   - Implemented broadcast functionality for device discovery

3. **Type Safety**:
   - Added TypeScript augmentation for the `QuicTransport` interface
   - Ensures type safety when using EventEmitter methods

4. **Testing**:
   - Created a test script in `src/test-quic.js` to verify the implementation
   - Added a test button to the UDPDiagnostic component

## Implementation Details

### ExpoQuicTransport

The `ExpoQuicTransport` class in `one.core/lib/system/expo/quic-transport.js` now:
- Extends `EventEmitter` for proper event handling
- Implements all required methods for QUIC transport
- Includes proper event handling for socket messages and errors
- Provides a `sendBroadcast` method for device discovery

### QuicModel

The `QuicModel` class in `src/models/network/QuicModel.ts`:
- Imports and registers the platform-specific implementation
- Sets up proper event handlers
- Provides a clean API for QUIC transport functionality
- Has a diagnostic test function `runTransportTests()`

## Testing

To test the implementation:
1. Navigate to the UDPDiagnostic screen in the app
2. Click the "Test QUIC Transport" button
3. The test verifies:
   - The transport is an instance of EventEmitter
   - Required methods like `on()` and `emit()` are available
   - Event handling works correctly

## Next Steps

For future improvements:
1. Properly document the QuicTransport interface
2. Implement more robust error handling
3. Add more comprehensive tests
4. Create implementations for other platforms as needed 
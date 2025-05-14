# UDP Networking Modules

This directory contains custom UDP networking modules for React Native with a focus on simplicity and maintainability.

## Architecture Overview

The UDP networking implementation follows a clean layered architecture:

```
JavaScript Layer (TypeScript API)
        │
        ▼
React Native Bridge (.m files)
        │
        ▼
Native Socket Implementation (.m files)
        │
        ▼
iOS/BSD Sockets
```

### Modules

1. **UDPModule**
   - Pure Objective-C implementation
   - No C++ dependencies
   - Uses standard BSD socket APIs
   - Can be used independently of React Native

2. **UDPDirectModule**
   - Provides shared buffer support for improved performance
   - Minimal C++ dependencies

## Integration

These modules are automatically integrated via the Expo prebuild process, which:
1. Copies files from `ios-custom-modules` to the `ios` directory
2. Adds necessary pod references to the Podfile
3. Sets up the necessary Swift/Obj-C module registration

## Troubleshooting

If you encounter build issues:

1. **Clean your build folders**
   ```bash
   cd ios
   rm -rf build Pods
   pod install
   ```

2. **Simplified Dependencies**
   - We've removed all unnecessary dependencies
   - Each podspec is now much simpler with minimal configuration
   - If you still have issues, check your overall project configuration

## Benefits

1. **Simplicity**
   - No unnecessary dependencies
   - Clear separation of concerns
   - Clean interfaces

2. **Improved Build Performance**
   - Reduced rebuild times
   - Fewer dependencies to resolve
   - Smaller binary size

3. **Maintainability**
   - Each module has a clear purpose
   - Socket implementation isn't polluted with React Native dependencies
   - Easier to debug and update 
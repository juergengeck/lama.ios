# lama.one

A React Native/Expo mobile app for secure local-first AI chat, built on the ONE platform.

## Architecture

### Model Hierarchy

The app follows ONE platform's model hierarchy:

- **Core Models**
  - `MultiUser`: Instance lifecycle and authentication
  - `LeuteModel`: Identity and user profile management
  - `ChannelManager`: Communication and data sharing
  - `ConnectionsModel`: Network connections and pairing
  - `TopicModel`: Chat and messaging
  - `BlobCollectionModel`: File and binary data handling
  - `Notifications`: System notifications
  - `Settings`: Application configuration
  - `QuicModel`: QUIC transport and UDP socket management

### Platform Implementation

The app integrates with the ONE platform through carefully designed platform-specific implementations:

#### QUIC Transport and UDP Management

- **QuicModel**: Follows one.models pattern for consistent architecture
  - Centralizes initialization and management of QUIC transport
  - Provides event-based communication using OEvents
  - Handles proper lifecycle management with shutdown capabilities
  - Integrates with AppModel for consistent access
  - Prevents "QUIC transport already initialized" errors

- **UDPManager**: Manages UDP sockets with proper lifecycle handling
  - Provides socket creation and tracking
  - Implements event-based notifications for socket lifecycle events
  - Ensures proper cleanup of resources
  - Centralizes error handling and reporting

- **Integration with DeviceDiscoveryManager**:
  - Uses dependency injection for QuicModel access
  - Provides fallback mechanism for backward compatibility
  - Improves error handling and logging

#### UDP Module

The UDP module follows a clean integration with one.core:

- **Native Implementation**:
  - iOS: Network.framework-based implementation in `ios/UDPModule/`
  - Android: Java socket implementation in `android-custom-modules/`

- **JavaScript Interface Layers**:
  - `one.core/lib/system/UDPModule.js`: Core implementation used in production
  - `udp-module/`: Package that re-exports one.core's UDPModule for Expo/RN discoverability
  - `src/models/quic/UDPManager.ts`: Model-based wrapper for UDP functionality

- **Integration Strategy**:
  - Production code accesses UDP through `AppModel.createUdpSocket()` or `QuicModel.createUdpSocket()`
  - This ensures consistent usage of one.core's implementation
  - Prevents duplicate implementations and compatibility issues
  - Follows the principle of using one.models pattern for all components

### Initialization Process

The app follows ONE platform's three-phase initialization process:

1. **Platform Setup (minimal, no storage)**
   - Prepare initial platform
   - Load model definitions
   - Setup hashes and essential services
   - Initialize QUIC transport in the entry point

2. **MultiUser Creation and Login**
   - Create MultiUser instance with recipes
   - Handle registration/login
   - Verify logged_in state
   - Instance is managed by MultiUser

3. **Model Setup**
   - Initialize object events
   - Create and initialize models in sequence:
     1. Base models (LeuteModel, Settings)
     2. Core services (Channels, etc.)
     3. Communication and sharing (including QuicModel)
     4. Application models
   - Set up cross-model dependencies

### Trust Management

- Automatic key trust on successful pairing
- Trust levels:
  - Inner circle (local/remote keys of main identity)
  - Others (TrustKeysCertificate by inner circle)
- Key verification using tweetnacl
- Certificate management for trust relationships

### Chat System

The app includes a comprehensive chat system with the following features:

1. **Message Types**
   - Text messages with markdown support
   - Image attachments with thumbnails
   - File attachments
   - AI-assisted messaging

2. **UI Components**
   - `MessageBubble`: Displays individual messages with status indicators
   - `InputToolbar`: Message input with file attachment support
   - `MessageList`: Virtualized message list with pull-to-refresh
   - `ChatHeader`: Model selection and connection status
   - `ChatFileSelector`: File and image attachment handling
   - `ChatAiSelector`: AI model selection and interaction

3. **Integration**
   - Uses ONE's `TopicModel` for message storage
   - Real-time updates through `ChannelManager`
   - Local-first architecture with sync support
   - End-to-end encryption for messages
   - Support for offline messaging

4. **AI Integration**
   - Multiple LLM model support (GPT-4, GPT-3.5, Local LLM)
   - Image analysis capabilities
   - Context-aware responses
   - Local processing options

### Project Structure

```
app/
├── initialization/     # Initialization and setup logic
├── models/            # Application models
├── (auth)/            # Authentication routes
├── (screens)/         # Main application screens
├── (tabs)/            # Tab-based navigation
│   ├── _layout.tsx    # Tab configuration
│   ├── messages.tsx   # Chat interface
│   └── settings.tsx   # Settings interface
└── src/
    ├── components/    # Reusable components
    │   └── chat/      # Chat-specific components
    ├── hooks/         # Custom React hooks
    ├── models/        # Model implementations
    ├── platform/      # Platform-specific implementations
    │   ├── index.ts   # Platform initialization
    │   └── udp/       # UDP module implementation
    ├── types/         # TypeScript definitions
    └── utils/         # Utility functions
```

## Native Modules

### UDP Module

The app includes a custom UDP module implementation for React Native:

- **iOS Implementation**: Uses Apple's Network.framework for modern UDP socket handling
- **Android Implementation**: Uses Java sockets for UDP communication
- **JavaScript Interface**: Provides a Node.js-like UDP socket interface
- **Integration with one.core**: Compatible with one.core's UDPModule interface

#### Usage

```javascript
// Production usage (recommended)
import { useAppModel } from '@src/hooks/useAppModel';

// Using AppModel convenience method
const appModel = useAppModel();
const socket = appModel.createUdpSocket({ type: 'udp4' });

// Or directly from QuicModel
const quicModel = appModel.quicModel;
const socket = quicModel.createUdpSocket({ type: 'udp4' });

// Legacy approach (not recommended)
import UDPModule from '@lama/UDPModule';
const socket = UDPModule.createSocket({ type: 'udp4' });

// Basic UDP communication
socket.on('message', (msg, rinfo) => {
  console.log(`Message from ${rinfo.address}:${rinfo.port}: ${msg}`);
});
socket.bind(8080);
socket.send(data, port, address);
```

### Using UDP in your code

To use UDP in your application code, you should access it through the AppModel or QuicModel:

```typescript
// Using AppModel (recommended for application code)
const socket = await appModel.createUdpSocket({ type: 'udp4' });

// Using QuicModel directly (for lower-level access)
const socket = await quicModel.createUdpSocket({ type: 'udp4' });
```

## Development

### Prerequisites

- Node.js 18+
- Expo CLI
- iOS Simulator or Android Emulator
- Local LLM setup (optional)

### Setup

1. Clone the repository
```bash
git clone <repository-url>
cd lama.one
```

2. Install dependencies
```bash
npm install
```

3. Start the development server
```bash
npx expo start
```

### Building for Production

```bash
# iOS
npm run build:ios

# Android
npm run build:android
```

### Testing

```bash
# Run tests
npm test

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage
```

### Dependencies

1. **one.core**
   - Core recipe and instance management
   - Crypto system for encryption
   - Key management and trust verification
   - Access control and storage management
   - Object event system
   - Storage base implementation
   - QUIC transport implementation
   - UDP module interface

2. **one.models**
   - LeuteModel for profile operations
   - TrustedKeysManager for key trust
   - ConnectionsModel for connection management
   - ChannelManager for communication
   - TopicModel for chat functionality
   - DocumentModel for file handling

3. **External**
   - React Native/Expo for mobile platform
   - TypeScript for type safety
   - Metro for bundling

# Model State Management

## Overview
The application uses a state machine pattern for all models to ensure proper initialization and state management. This is critical for the correct operation of components that depend on these models.

## States
Models have three states:
- `Uninitialised`: Initial state
- `Initialising`: Model is in the process of setting up
- `Initialised`: Model is ready for use

## QuicModel State Management

The QuicModel follows the same state machine pattern but adds additional internal state tracking:

- **Initialization States**:
  - `_initialized`: Indicates if the model is fully initialized
  - `_initializing`: Prevents concurrent initialization attempts

- **Event Notifications**:
  - `onQuicReady`: Emitted when QUIC transport is ready
  - `onUdpReady`: Emitted when UDP manager is ready
  - `onQuicError`: Emitted when errors occur during initialization

- **Initialization Process**:
  1. Check if already initialized or initializing
  2. Initialize QUIC transport (retrieve existing instance)
  3. Initialize UDP manager
  4. Set initialization flags
  5. Emit appropriate events

- **Shutdown Process**:
  1. Shutdown UDP manager (close all sockets)
  2. Reset QUIC transport reference
  3. Reset initialization flags

This approach ensures proper resource management and prevents initialization issues that were previously encountered with the platform-specific implementation.

## Usage in Components
Components that use models must use the `useModelState` hook:

```typescript
import { useModelState } from '../hooks/useModelState';

function MyComponent({ model }) {
  const { isReady, error: modelError, isLoading } = useModelState(model, 'ModelName');

  // Only perform operations when model is ready
  React.useEffect(() => {
    if (!isReady) return;
    // ... model operations ...
  }, [isReady]);

  if (isLoading) {
    return <LoadingView />;
  }

  if (modelError) {
    return <ErrorView error={modelError} />;
  }

  return <MainView />;
}
```

## Best Practices
1. Always check `isReady` before performing model operations
2. Handle `modelError` appropriately in UI
3. Show loading states while `isLoading` is true
4. Separate model state errors from operation errors
5. Use consistent logging with component name prefixes

### Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

Copyright © 2024 Refinio. All rights reserved.

## Acknowledgments

Special thanks to the [fullmoon-ios](https://github.com/mainframecomputer/fullmoon-ios) project for pioneering local LLM integration on iOS with MLX. While we maintain our own implementation, their groundbreaking work in optimizing LLMs for Apple Silicon has been inspirational for our local-first AI approach.

## Llama.rn Integration

We use the official `llama.rn` npm package for local LLM capabilities. Setup happens during the build process:

1. `npm run setup-llama` - Patches the llama.rn podspec to avoid duplicate header issues
2. `npm run prebuild:clean` - Standard iOS/Android setup including the llama.rn module

If you encounter build issues with llama.rn:

```bash
# Try the emergency fix for build issues
npm run fix-llama-pod

# Build with the emergency fix applied
npm run build:ios:with-fix
```

See [docs/llama-rn-usage.md](docs/llama-rn-usage.md) for detailed integration documentation.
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

### Initialization Process

The app follows ONE platform's three-phase initialization process:

1. **Platform Setup (minimal, no storage)**
   - Prepare initial platform
   - Load model definitions
   - Setup hashes and essential services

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
     3. Communication and sharing
     4. Application models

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
    ├── types/         # TypeScript definitions
    └── utils/         # Utility functions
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
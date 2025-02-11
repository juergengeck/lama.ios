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

### Journal Integration

The app maintains a comprehensive journal of AI-related events:

1. **Model Events**
   - Model import/installation
   - Model initialization
   - Model updates and configuration changes

2. **Profile Events**
   - AI profile creation
   - Profile status updates
   - Profile configuration changes

3. **Topic Events**
   - AI chat topic creation
   - Topic configuration updates
   - Topic relationship changes

4. **Integration Flow**
   - When a new model is imported → Journal entry created
   - When model profile is created → Journal entry created
   - When model topic is created → Journal entry created

Each journal entry includes:
- Timestamp
- Event type
- Related IDs (model, profile, topic)
- Event-specific metadata
- Capabilities and configuration

This journal system provides:
- Complete audit trail of AI activities
- Historical record of model configurations
- Relationship tracking between models, profiles, and topics
- Integration with ONE platform's event system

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

## Known Issues & Troubleshooting

### Recipe Type Registration
The system uses both versioned and unversioned object types. Understanding the difference is crucial:

#### Versioned Objects
Objects that need version tracking and history:
- `LLM`: Core model metadata with versioning
- `LLMProviderConfig`: Provider configuration that changes over time

These require:
1. `$type$`, `$version$`, and `$id$` fields
2. Registration in `OneVersionedObjectInterfaces`
3. Registration in `RecipeTypes`
4. Full recipe definition with validation rules

#### Unversioned Objects
Transient or immutable objects:
- `LLMProcessingStatus`: Processing state information
- `LLMResponse`: Immutable response data
- `LocalLLMConfig`: Static configuration data

These require:
1. `$type$` field only
2. Registration in `OneUnversionedObjectInterfaces`
3. Recipe definition for validation

### Recipe Registration Order
The system follows a strict registration order:

1. Core recipes from one.core
2. Core recipes from one.models
3. Application recipes in order:
   - Core versioned types (LLM)
   - Provider configurations (LLMProviderConfig)
   - Supporting unversioned types
   - Communication types

### Common Issues

#### Type "undefined" not found in recipes
This error occurs when:
1. A type is not registered in the correct interface (versioned vs unversioned)
2. Recipe registration order is incorrect
3. Type definitions don't match recipe definitions

To resolve:
1. Check if the type should be versioned (has `$version$` and `$id$`)
2. Ensure registration in correct interface in `src/types/one.ts`
3. Verify recipe registration order in `src/recipes/index.ts`

### Recipe Type Error
When importing models, you may encounter the following error:
```
[Error: OR-GR1: Type "undefined" not found in recipes]
```

This occurs when:
1. The model metadata doesn't match the expected recipe format
2. The recipe type is not properly registered in the recipe collection
3. The model import process fails to properly type the metadata

To resolve:
1. Ensure all required recipe types are registered in `src/recipes/index.ts`
2. Verify model metadata matches the `LLM` type definition
3. Check recipe registration order in initialization

### Model Auto-Loading
The system attempts to auto-load the default model (tinyllama-1.1b-chat-v1.0.Q4_K_M). If this fails:
1. Check model file exists in the expected location
2. Verify model file permissions
3. Ensure model metadata is properly formatted

### Initialization Sequence
The app follows this initialization order:
1. Platform initialization
2. Recipe registration
3. LLMManager initialization
4. AI Assistant model initialization
5. Model loading

If initialization fails, check:
1. Recipe registration logs
2. Model manager state
3. File system permissions
4. Model metadata format

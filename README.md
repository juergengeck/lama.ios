# DigiOnko Mobile App

A React Native/Expo version of one.baypass for mobile platforms.

## Architecture

### Model Hierarchy

The app follows one.baypass's model hierarchy:

- **Core Models**
  - `MultiUser`: Instance lifecycle and authentication
  - `LeuteModel`: Identity and user profile management
  - `ChannelManager`: Communication and data sharing
  - `ConnectionsModel`: Network connections and pairing
  - `StudyShareModel`: Study data sharing and consent
  - `StudyParticipantModel`: Study workflow and data management
  - `QuestionnaireModel`: Form management and responses
  - `DocumentModel`: Document handling and storage
  - `JournalModel`: Activity tracking and history
  - `TopicModel`: Chat and messaging
  - `BlobCollectionModel`: File and binary data handling
  - `IoMManager`: IoM (Internet of Medicine) integration
  - `Notifications`: System notifications
  - `Settings`: Application configuration

- **Health Models**
  - `HealthKitAdapter`: Apple HealthKit integration
  - `Colmi02Model`: Colmi02 device integration
  - `AppleHealthService`: Native HealthKit access
  - `RingBLE`: BLE communication for Colmi02

### Initialization Process

The app follows one.baypass's three-phase initialization process:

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
     2. Study identity setup
     3. Core services (IoM, Channels, etc.)
     4. Communication and sharing
     5. Application models

### Study Questionnaires

The following questionnaires are registered during initialization:
- RegistrationQuestionnaireDE
- BasisfragebogenAppDe
- PraDigtBefunde
- PradigtMigrationshintergrund
- PraDigtRegistrierung
- PraDigtDEGS
- PraDigtUsabilitySUS
- PraDigtUserExperience
- PraDigtIPAQ
- PraDigtMEDASErnahrung
- PraDigtAkzeptanzBioproben
- PraDigtMikrobiom
- PraDigtSitemanCancerRisk
- PraDigtBOADICEAshort
- PraDigtVorsorgeBaseline

### Trust Management

- Automatic key trust on successful pairing
- Trust levels:
  - Inner circle (local/remote keys of main identity)
  - Others (TrustKeysCertificate by inner circle)
- Key verification using tweetnacl
- Certificate management for trust relationships

### Study Data Sharing

- Managed through StudyShareModel
- Groups for access control:
  - AllStudyCenters: tracks all study centers
  - ConsentedToStudyCenters: tracks centers with consent
- Consent management with file attachments and notes
- Access rights based on consent status

## Health Integration

### Overview

The health integration system provides a unified interface for collecting and managing health data from multiple sources:

1. **Data Sources**
   - Apple HealthKit for iOS devices
   - Colmi02 smart devices via BLE
   - Manual data entry

2. **Key Features**
   - Unified health data model
   - Multi-source data aggregation
   - Real-time synchronization
   - Fault-tolerant operation
   - Automatic reconnection
   - Battery optimization

3. **Health Metrics**
   - Heart rate monitoring
   - Step counting
   - Sleep tracking
   - Blood pressure
   - Body temperature
   - Weight measurements

### Implementation

1. **Architecture**
   ```
   app/
   ├── models/
   │   └── health/
   │       ├── HealthKitAdapter.ts     # HealthKit integration
   │       ├── Colmi02Model.ts         # Colmi02 device integration
   │       ├── ring/
   │       │   ├── ble.ts             # BLE communication
   │       │   └── storage.ts         # Device data storage
   │       └── events.ts              # Health events
   └── services/
       └── health/
           └── AppleHealthService.ts   # Native HealthKit access
   ```

2. **Data Flow**
   - Health data collection from multiple sources
   - Data transformation to ONE format
   - Storage using ONE recipes
   - Distribution through channels
   - Event-based updates

3. **Error Handling**
   - Graceful BLE unavailability
   - Source fallback mechanisms
   - Connection recovery
   - Data validation

4. **Security**
   - HealthKit permissions
   - BLE permissions
   - Secure data storage
   - Private channels

### Integration Points

1. **Study Integration**
   - Health data in study context
   - Consent management
   - Data sharing controls
   - Privacy preservation

2. **UI Components**
   - Health dashboard
   - Device management
   - Data visualization
   - Settings management

3. **Workflow Integration**
   - Health task automation
   - Data collection scheduling
   - Alert management
   - Report generation

### Development

1. **Prerequisites**
   - iOS device/simulator for HealthKit testing
   - Colmi02 device for BLE testing
   - Bluetooth debugging tools

2. **Setup**
   ```bash
   # Install BLE dependencies
   npm install react-native-ble-plx @config-plugins/react-native-ble-plx
   
   # Update Expo config
   npx expo prebuild
   ```

3. **Testing**
   ```bash
   # iOS testing
   npm run ios
   
   # Android testing
   npm run android
   ```

## Development

### Prerequisites

- Node.js 18+
- Expo CLI
- iOS Simulator or Android Emulator

### Setup

1. Clone the repository
```bash
git clone <repository-url>
cd digionko
```

2. Install dependencies
```bash
npm install
```

3. Start the development server
```bash
npx expo start
```

### Project Structure

```
app/
├── initialization/     # Initialization and setup logic
│   ├── index.ts       # Main initialization flow
│   ├── model.ts       # Model definitions management
│   ├── preparation.ts # Platform preparation
│   └── recipes.ts     # Recipe registration
├── models/            # Application models
│   ├── Model.ts       # Main model class
│   ├── questionnaire/ # Questionnaire functionality
│   ├── journal/       # Journal functionality
│   ├── health/        # Health data integration
│   └── study/         # Study management
├── (auth)/            # Authentication routes
├── (screens)/         # Main application screens
└── config.ts          # Application configuration
```

### Configuration

The app uses the following configuration files:
- `metro.config.js`: Metro bundler configuration
- `tsconfig.json`: TypeScript configuration
- `app.json`: Expo configuration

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
   - ChannelManager for consent communication
   - StudyShareModel for study data sharing
   - StudyModel for study workflow
   - CanRiskModel for risk assessment
   - QuestionnaireModel for forms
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

## Initialization Sequence
1. Platform Setup
   - System initialization
   - Storage setup
2. MultiUser Creation and Login
   - User authentication
   - Instance setup
3. Model Setup
   - All models initialized
   - State transitions complete

## Best Practices
1. Always check `isReady` before performing model operations
2. Handle `modelError` appropriately in UI
3. Show loading states while `isLoading` is true
4. Separate model state errors from operation errors
5. Use consistent logging with component name prefixes

## Reference Implementation
See `src/components/questionnaire/QuestionnaireView.tsx` for a complete example. 

## Questionnaire Implementation

The app follows one.baypass patterns for questionnaire handling:

### Core Components

```typescript
// QuestionnaireView - Main container
<QuestionnaireView
  model={model}
  questionnaireId={url}
  onSaveCallback={handleSave}
/>

// QuestionnaireForm - Form component
<QuestionnaireForm
  questionnaire={questionnaire}
  response={response}
  onResponseChange={handleChange}
/>
```

### Shared Hook

```typescript
// Using the shared questionnaire hook
const {
  error,
  progress,
  handleQuestionnaireResponse
} = useQuestionnaire(model);

// Handle response
await handleQuestionnaireResponse({
  resourceType: 'QuestionnaireResponse_2_0_0',
  status: 'completed',
  questionnaire: url,
  item: [...]
});
```

### Specific Questionnaires

```typescript
// Creating a specific questionnaire hook
interface MyQuestionnaire extends BaseQuestionnaireHook {
  myQuestion: QuestionState<string>;
}

// Implementation
export function useMyQuestionnaire(
  model: QuestionnaireModel,
  definition: Questionnaire
): MyQuestionnaire {
  // Use shared hook
  const {error, progress} = useQuestionnaire(model);
  
  // Add specific logic
  const [value, setValue] = useState<string>();
  
  return {
    myQuestion: {
      value,
      set: setValue,
      text: 'My Question'
    },
    error,
    progress
  };
}
```

### Best Practices

1. Use shared types and constants:
   ```typescript
   import {QuestionLinkIds, AnswerCodes} from './types';
   
   // Use constants
   linkId: QuestionLinkIds.GENDER,
   code: AnswerCodes.YES
   ```

2. Follow one.baypass patterns:
   - Extend `BaseQuestionnaireHook`
   - Use `QuestionState` for state management
   - Handle errors consistently
   - Track progress

3. Keep questionnaire-specific logic separate:
   - One hook per questionnaire type
   - Only questionnaire-specific state
   - Clear interfaces

4. Use comprehensive documentation:
   - JSDoc comments
   - Examples in comments
   - Clear type definitions

### Questionnaire Implementation

#### Naming Convention
- Format: `[Study][Type]DE`
- Example: `BayPassBasisfragebogenDE`
- Components:
  - Study prefix: `baypass_` or `praedigt_`
  - Type: descriptive name (e.g., `basisfragebogen`)
  - Language suffix: `DE` for German

#### Translation System
1. Key Structure:
   ```typescript
   // Common questionnaire types (ux, biosamples)
   questionnaire.studies.common.[type].title
   questionnaire.studies.common.[type].description

   // Study-specific questionnaires
   questionnaire.studies.[study].questionnaires.[type].title
   questionnaire.studies.[study].questionnaires.[type].description
   ```

2. Fallback Chain:
   1. Translation key (if available)
   2. Direct title from FHIR model
   3. Questionnaire name
   4. Default title

#### FHIR Model Integration
```typescript
export const BayPassBasisfragebogenDE: Questionnaire = {
    resourceType: 'Questionnaire',
    language: 'de',
    url: 'http://refinio.one/questionnaire/BayPassBasisfragebogen',
    name: 'baypass_basisfragebogen',
    title: 'BayPass Basisfragebogen',
    status: 'active',
    item: [...]
};
```

#### UI Components
1. QuestionnaireListScreen:
   - Shows questionnaires grouped by study
   - Handles translation key resolution
   - Provides consistent layout
   - Debug logging for translation keys

2. QuestionnaireStartTemplate:
   - Uses direct title from model
   - Supports custom content
   - Handles navigation

3. QuestionComponent:
   - Unified question handler
   - Mobile-optimized controls
   - Validation support

## Development

### Prerequisites

- Node.js 18+
- React Native development environment
- Xcode (for iOS)
- Android Studio (for Android)

### Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the development server:
   ```bash
   npm start
   ```

3. Run on platform:
   ```bash
   # iOS
   npm run ios
   
   # Android
   npm run android
   ```

## License

Copyright © 2024 Refinio. All rights reserved. 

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

### Development

1. **Prerequisites**
   - Node.js 18+
   - Expo CLI
   - iOS Simulator or Android Emulator
   - Local LLM setup (optional)

2. **Setup**
```bash
# Clone the repository
git clone <repository-url>
cd digionko

# Install dependencies
npm install

# Start development server
npx expo start
```

3. **Building for Production**
```bash
# iOS
npm run build:ios

# Android
npm run build:android
```

4. **Testing**
```bash
# Run tests
npm test

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage
```

### Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

This project is licensed under the MIT License - see the LICENSE file for details. 
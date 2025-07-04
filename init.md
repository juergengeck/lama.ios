# 🚀 Lama App Initialization Flow

This document traces the complete initialization sequence for the Lama application, from app startup to fully functional model availability.

## Architecture Overview

The Lama app follows a strict initialization sequence where user-dependent operations (networking, storage, models) only happen AFTER successful authentication. This prevents bundling errors and ensures proper resource management.

## Complete Initialization Flow

### **Phase 1: App Bootstrap (Synchronous)**
1. **App Startup** → `app/_layout.tsx` loads
2. **Global Polyfills** → `src/global/references` imported first
3. **Singleton Init** → `initializeApp()` called once via singleton pattern
4. **Authenticator Creation** → `createInstance()` creates `MultiUser` authenticator
5. **Auth Handlers** → `attachAuthHandlers()` registers login/logout callbacks

### **Phase 2: User Authentication (Async)**
6. **User Login** → User enters credentials in login screen
7. **Login Handler** → `onLogin` handler triggered with credentials
8. **Credential Storage** → `storeCredentials()` saves credentials securely
9. **Secret Verification** → `verifySecretKeysAfterLogin()` validates cryptographic keys
10. **User Validation** → `validateUserSetup()` ensures complete user setup

### **Phase 3: Model Initialization (Async - Post-Login Only)**
11. **Model Init** → `initModel(auth, secret)` called after successful login
12. **Instance ID** → Get `instanceIdHash` from authenticated session
13. **Storage Init** → `initStorage()` with user-specific encryption
14. **Platform Load** → `ensurePlatformLoaded()` ensures one.core platform ready
15. **LeuteModel** → Create and initialize core identity model
16. **ChannelManager** → Create message/channel management system
17. **AppModel** → Create main application model

### **Phase 4: AppModel Initialization (Async)**
18. **AppModel.init()** → Initialize all subsystems:
    - **SettingsModel** → User preferences and configuration
    - **LLMManager** → AI/LLM management system
    - **BlacklistModel** → Connection blacklist management
    - **TransportManager** → Network transport coordination
    - **CommServerManager** → CommServer connection management
    - **InviteManager** → Contact invitation system
    - **System Topics** → Create default chat topics

### **Phase 5: App Ready**
19. **Model Ready** → `onReady.emit()` signals AppModel is fully initialized
20. **Global State** → `isLoggedIn = true` enables model access
21. **Provider Chain** → OneProvider → AppModelProvider get model instance
22. **App Renders** → UI components can now access fully initialized model

## 🔑 Key Architectural Points

### **Initialization Sequence is Critical**
- **NO networking before login** - TransportManager only created after authentication
- **User context required** - All models need authenticated user storage
- **Single model instance** - AppModel is singleton per login session

### **State Management**
- **Authenticator** → Manages login/logout state
- **ModelService** → Stores/retrieves global AppModel instance  
- **Providers** → React context for component access

### **Error Handling**
- **Login failure** → Model never created, `isLoggedIn` stays false
- **Init failure** → AppModel shutdown, storage closed
- **Logout** → Model shutdown, credentials cleared, storage closed

## File Locations

### Core Initialization Files
- `app/_layout.tsx` - Root layout with initialization trigger
- `src/initialization/singleton.ts` - Singleton initializer
- `src/initialization/index.ts` - Main initialization logic
- `src/models/AppModel.ts` - Main application model

### Provider Chain
- `src/providers/app/OneProvider.tsx` - Provides authenticator and model
- `src/providers/app/AppModelProvider.tsx` - Provides AppModel instance
- `src/providers/app/AppTheme.tsx` - Theme provider with model access

### Network Components (Post-Login Only)
- `src/models/network/TransportManager.ts` - Network transport coordination
- `src/models/network/transports/CommServerManager.ts` - CommServer management
- `src/models/contacts/InviteManager.ts` - Contact invitation system

This flow ensures that all user-dependent operations only happen AFTER successful authentication, preventing initialization issues and maintaining proper security boundaries. 
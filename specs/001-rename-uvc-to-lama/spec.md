# Feature Specification: Rename UVC Project Assets to Lama

**Feature Branch**: `001-rename-uvc-to-lama`
**Created**: 2025-10-23
**Status**: Draft
**Input**: User description: "we must make the project in ./lama into the ios version of lama.browser and lama.electron. it has been copied from another project, uvc. so we must rename all relevant assets - git, images, xcode items and project files etc. - in ./lama to use bundle ID one.lama.app (domain: app.lama.one). there is an outdated development version in lama.app.old for reference only. also add chat.core and lama.core and lama.rn"

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Project Identity Verification (Priority: P1)

A developer needs to verify that the lama project has been fully renamed from UVC and no remnants of the old project name exist in visible identifiers, ensuring brand consistency and avoiding confusion.

**Why this priority**: This is the foundation for all other work - if the project retains UVC branding, it creates confusion for all stakeholders and prevents proper iOS app submission.

**Independent Test**: Can be fully tested by opening the project in Xcode and verifying the app name, bundle identifier, and display name all show "lama" or "Lama" without any UVC references.

**Acceptance Scenarios**:

1. **Given** the lama project is opened in Xcode, **When** viewing the project settings, **Then** the product name shows "Lama" (not "UVC")
2. **Given** the iOS app is built and installed on a device, **When** viewing the app icon on the home screen, **Then** the app name displays "Lama" (not "UVC")
3. **Given** the project files are searched for "uvc" (case-insensitive), **When** excluding reference-only directories, **Then** no occurrences are found in active project files

---

### User Story 2 - Build and Distribution Readiness (Priority: P2)

A release manager needs to build and sign the iOS app for distribution, requiring that all build configurations, signing certificates, and provisioning profiles reference one.lama.app bundle ID (not UVC) to enable successful App Store submission.

**Why this priority**: Without correct bundle identifiers and provisioning profiles, the app cannot be submitted to the App Store, blocking production releases.

**Independent Test**: Can be fully tested by running a release build with proper signing and verifying the generated IPA file contains the correct bundle identifier (one.lama.app) and no UVC references in Info.plist.

**Acceptance Scenarios**:

1. **Given** the project is configured for release build, **When** the build process completes, **Then** the generated app bundle has the correct one.lama.app bundle identifier
2. **Given** the app is submitted to App Store Connect, **When** validation runs, **Then** no errors related to bundle identifier mismatches occur
3. **Given** provisioning profiles are examined, **When** checking app identifiers, **Then** all profiles reference one.lama.app (not UVC)

---

### User Story 3 - Asset Consistency (Priority: P3)

A designer needs to verify that all visual assets (app icons, launch screens, images) within the lama project are consistent with the Lama brand and contain no UVC branding, ensuring a cohesive user experience.

**Why this priority**: Brand consistency is important for user trust and professional appearance, though it's less critical than functional build readiness.

**Independent Test**: Can be fully tested by reviewing all image assets in the project and confirming they match Lama branding guidelines and contain no UVC logos, text, or watermarks.

**Acceptance Scenarios**:

1. **Given** the app icon set is examined, **When** viewing all icon sizes, **Then** they display Lama branding (not UVC)
2. **Given** the launch screen is displayed, **When** the app starts, **Then** it shows Lama branding (not UVC)
3. **Given** in-app images are reviewed, **When** checking for brand elements, **Then** no UVC logos or branding appear

---

### User Story 4 - Core Library Integration (Priority: P2)

A mobile developer needs to integrate chat.core, lama.core, and lama.rn into the renamed lama project to ensure the iOS app has access to shared functionality and maintains consistency with lama.browser and lama.electron.

**Why this priority**: Without proper core library integration, the app cannot function correctly and will fail at build or runtime, blocking all testing and development.

**Independent Test**: Can be fully tested by building the app and verifying that imports from chat.core, lama.core, and lama.rn resolve correctly, and that the app can call functions from these libraries without runtime errors.

**Acceptance Scenarios**:

1. **Given** the project's package.json is examined, **When** checking dependencies, **Then** chat.core, lama.core, and lama.rn are listed with correct version references
2. **Given** the app is built, **When** compilation completes, **Then** no errors related to missing or unresolved core library imports occur
3. **Given** the app runs on an iOS device, **When** features using core libraries are tested, **Then** they function correctly without crashes

---

### User Story 5 - Git History Clarity (Priority: P4)

A developer needs to understand the project's origin while maintaining a clean git history that clearly identifies this as the lama project, making it easy for new team members to understand the codebase.

**Why this priority**: Git history is important for long-term maintainability but doesn't block immediate development or release activities.

**Independent Test**: Can be fully tested by examining git configuration and remote URLs to verify they reference lama repositories and don't point to UVC origins.

**Acceptance Scenarios**:

1. **Given** git configuration is checked, **When** viewing remote URLs, **Then** they point to lama repositories (not UVC)
2. **Given** git tags and branches are listed, **When** reviewing naming patterns, **Then** they follow lama conventions
3. **Given** the git history is examined, **When** viewing recent commits, **Then** commit messages reference lama (not UVC) for clarity

---

### Edge Cases

- What happens when build scripts or automation tools reference the old UVC name in paths or environment variables?
- How does the system handle cases where third-party dependencies or frameworks expect specific bundle identifier patterns?
- What happens if code comments or documentation reference UVC in explanatory text (not identifiers)?
- How are localized string files handled if they contain UVC references in multiple languages?
- What happens to debug logs or crash reports that may have embedded the old project name?
- How are version mismatches between core libraries (chat.core, lama.core, lama.rn) handled during integration?
- What happens if the core libraries have breaking changes that require code updates in lama.app?

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: All Xcode project settings MUST reference "lama" as the product name
- **FR-002**: All bundle identifiers MUST use one.lama.app (app.lama.one domain)
- **FR-003**: All app display names MUST show "Lama" to end users
- **FR-004**: All image assets MUST be renamed to remove UVC references in filenames
- **FR-005**: All git configuration MUST reference lama repositories (not UVC)
- **FR-006**: All provisioning profiles and certificates MUST target one.lama.app bundle identifier
- **FR-007**: All build schemes and configurations MUST be named for lama
- **FR-008**: Code signing identity MUST match one.lama.app bundle identifier
- **FR-009**: All Info.plist files MUST contain one.lama.app bundle identifier and display names
- **FR-010**: All workspace and scheme files MUST reference lama project names
- **FR-011**: Renaming process MUST preserve functional parity with lama.browser and lama.electron
- **FR-012**: The lama.app.old directory MUST be excluded from all renaming operations (reference only)
- **FR-013**: All references to chat.core MUST be properly integrated into the renamed project
- **FR-014**: All references to lama.core MUST be properly integrated into the renamed project
- **FR-015**: All references to lama.rn MUST be properly integrated into the renamed project

### Key Entities

- **Xcode Project Configuration**: Contains product name, bundle identifier, build settings, and schemes that define project identity
- **Asset Catalog**: Contains app icons, images, and visual resources that may include branding elements in filenames or content
- **Info.plist Files**: Configuration files containing bundle identifiers, display names, and app metadata
- **Git Configuration**: Repository settings including remote URLs, branch names, and tags that identify project origin
- **Provisioning Profiles**: Security certificates and profiles tied to specific bundle identifiers for code signing
- **Build Schemes**: Named configurations for building, testing, and running the app
- **Core Libraries**: Shared code modules (chat.core, lama.core) providing functionality across platforms
- **React Native Components**: Shared React Native code (lama.rn) for cross-platform mobile development

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A case-insensitive search for "uvc" in lama directory (excluding lama.app.old) returns zero matches in project configuration files
- **SC-002**: The app builds successfully with one.lama.app bundle identifier and displays "Lama" as the app name on iOS devices
- **SC-003**: All Xcode schemes and configurations are named using lama conventions
- **SC-004**: Git remote URLs point to lama repositories with no references to UVC origins
- **SC-005**: App can be archived and validated for App Store submission without bundle identifier errors
- **SC-006**: Visual inspection of 100% of image assets confirms Lama branding (no UVC logos)
- **SC-007**: The project maintains functional equivalence with lama.browser and lama.electron (all features work)
- **SC-008**: All dependencies on chat.core, lama.core, and lama.rn are correctly configured and the app builds without errors

## Assumptions

- The lama directory contains a complete, functional iOS project copied from UVC
- The lama.app.old directory should not be modified and serves as reference only
- Lama branding assets (app icons, images) are available or will be created during implementation
- Bundle identifier uses app.lama.one domain (reverse notation: one.lama.app)
- Git history from the UVC project can be preserved but should be clearly marked as migrated
- The project uses standard Xcode project structure and build system
- Code signing certificates and provisioning profiles for one.lama.app already exist or can be created
- The chat.core, lama.core, and lama.rn modules already exist in the monorepo and are accessible
- Dependencies between lama and the core libraries use standard package management (npm/yarn)

## Scope

### In Scope

- Renaming Xcode project files and configurations
- Updating bundle identifiers throughout the project
- Renaming image asset files that contain UVC references
- Updating Info.plist and configuration files
- Updating git configuration (remotes, tags if applicable)
- Updating provisioning profile references
- Updating build scheme names
- Configuring dependencies on chat.core, lama.core, and lama.rn
- Verifying build and archive functionality with all core libraries

### Out of Scope

- Modifying the lama.app.old directory (reference only, no changes)
- Creating new branding assets (assumes they exist or will be provided)
- Rewriting git history to remove all UVC references (preserve history, update configuration only)
- Updating code comments or documentation that mention UVC in explanatory text (focus on identifiers)
- Migrating or updating third-party dependencies
- Changing the functional behavior of the app (only renaming/rebranding)
- Modifying lama.browser or lama.electron projects

## Dependencies

- Access to Xcode and iOS development tools
- Existing lama branding assets (app icons, images) or ability to create them
- Apple Developer account with one.lama.app bundle identifier registered
- Provisioning profiles and code signing certificates for one.lama.app
- Git repository access for lama project
- Understanding of lama.browser and lama.electron architecture for maintaining functional equivalence
- Access to chat.core, lama.core, and lama.rn module source code and build artifacts
- Knowledge of how these core libraries integrate with React Native iOS projects

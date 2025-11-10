# Tasks: Rename UVC Project Assets to Lama

**Input**: Design documents from `/specs/001-rename-uvc-to-lama/`
**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Tests are NOT requested in this specification - this is a refactoring task focused on renaming and configuration changes only.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`
- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions
This is a monorepo mobile application. All paths are relative to `/Users/gecko/src/lama/lama/` unless otherwise specified.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Safety preparations and discovery of all rename targets

- [X] T001 Create git commit checkpoint with current UVC project state
- [X] T002 [P] Close all development tools (Xcode, Android Studio, VSCode, Metro bundler)
- [X] T003 [P] Scan for all "uvc" references excluding node_modules, build artifacts, and lama.app.old in lama/
- [X] T004 Generate comprehensive change manifest listing all files requiring updates

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core library integration verification - MUST be complete before ANY user story can be implemented

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 Verify chat.core exists at /Users/gecko/src/lama/chat.core/ and is accessible
- [X] T006 [P] Verify lama.core exists at /Users/gecko/src/lama/lama.core/ and is accessible
- [X] T007 [P] Verify llama.rn exists at lama/llama.rn/ and is accessible
- [X] T008 Backup critical files (lama/ios/uvcone.xcodeproj/project.pbxproj, lama/package.json)

**Checkpoint**: Foundation ready - user story implementation can now begin in parallel

---

## Phase 3: User Story 1 - Project Identity Verification (Priority: P1) 🎯 MVP

**Goal**: Rename all package configurations and identifiers so the project is identified as "lama" instead of "uvc"

**Independent Test**: Run `grep -ri "uvc" --exclude-dir={node_modules,build,Pods,.expo,.git,lama.app.old} lama/` and verify zero results in active project files. Verify package.json name is "lama" and app.json expo.slug is "lama".

### Implementation for User Story 1

- [X] T009 [P] [US1] Update "name" field from "uvc" to "lama" in lama/package.json
- [X] T010 [P] [US1] Update "expo.name" to "Lama" in lama/app.json
- [X] T011 [P] [US1] Update "expo.slug" to "lama" in lama/app.json
- [X] T012 [P] [US1] Update "expo.scheme" to "lama" in lama/app.json
- [X] T013 [P] [US1] Update "expo.ios.bundleIdentifier" to "one.lama.app" in lama/app.json
- [X] T014 [P] [US1] Update "expo.android.package" to "one.lama.app" in lama/app.json
- [X] T015 [US1] Verify app.config.js exists and update similar fields if present in lama/app.config.js
- [X] T016 [US1] Search all "scripts" values in package.json for "uvc" references and update
- [X] T017 [US1] Verify dependencies include chat.core, lama.core, llama.rn in lama/package.json
- [X] T018 [US1] Validate package.json is well-formed JSON
- [X] T019 [US1] Validate app.json is well-formed JSON and expo.slug matches package.json name
- [X] T020 [US1] Remove node_modules directory and reinstall with npm install --legacy-peer-deps
- [X] T021 [US1] Verify chat.core, lama.core, llama.rn are properly linked in node_modules/

**Checkpoint**: At this point, User Story 1 should be fully functional and testable independently - package identity is "lama"

---

## Phase 4: User Story 2 - Build and Distribution Readiness (Priority: P2)

**Goal**: Update all iOS and Android native configurations with one.lama.app bundle identifier to enable App Store submission

**Independent Test**: Build the app for iOS and Android, verify generated IPA/APK contains bundle identifier "one.lama.app" and no UVC references in Info.plist or AndroidManifest.xml.

### Implementation for User Story 2

#### iOS Configuration

- [X] T022 [P] [US2] Rename workspace directory from lama/ios/uvcone.xcworkspace to lama/ios/lama.xcworkspace
- [X] T023 [P] [US2] Rename project directory from lama/ios/uvcone.xcodeproj to lama/ios/lama.xcodeproj
- [X] T024 [P] [US2] Rename target directory from lama/ios/uvcone/ to lama/ios/lama/
- [X] T025 [US2] Backup lama/ios/lama.xcodeproj/project.pbxproj to project.pbxproj.backup
- [X] T026 [US2] Update PRODUCT_NAME to "lama" in lama/ios/lama.xcodeproj/project.pbxproj
- [X] T027 [US2] Update PRODUCT_BUNDLE_IDENTIFIER to "one.lama.app" in lama/ios/lama.xcodeproj/project.pbxproj
- [X] T028 [US2] Update INFOPLIST_FILE path from "uvcone/Info.plist" to "lama/Info.plist" in project.pbxproj
- [X] T029 [US2] Update target names from "uvcone" to "lama" in lama/ios/lama.xcodeproj/project.pbxproj
- [X] T030 [US2] Update productName from "uvcone" to "lama" in lama/ios/lama.xcodeproj/project.pbxproj
- [X] T031 [US2] Backup lama/ios/lama/Info.plist to Info.plist.backup
- [X] T032 [US2] Update CFBundleIdentifier to "one.lama.app" in lama/ios/lama/Info.plist
- [X] T033 [US2] Update CFBundleDisplayName to "Lama" in lama/ios/lama/Info.plist
- [X] T034 [US2] Update CFBundleName to "lama" in lama/ios/lama/Info.plist
- [X] T035 [US2] Update CFBundleExecutable to "lama" in lama/ios/lama/Info.plist
- [X] T036 [US2] Validate Info.plist format with plutil -lint lama/ios/lama/Info.plist
- [X] T037 [US2] Update target names from "uvcone" to "lama" in lama/ios/Podfile
- [X] T038 [US2] Run pod install --repo-update in lama/ios/ directory
- [X] T039 [US2] Open lama.xcworkspace in Xcode and rename schemes from "uvcone" to "lama"
- [X] T040 [US2] Verify Xcode project opens without errors and all targets are visible

#### Android Configuration

- [X] T041 [P] [US2] Update namespace to "one.lama.app" in lama/android/app/build.gradle
- [X] T042 [P] [US2] Update applicationId to "one.lama.app" in lama/android/app/build.gradle
- [X] T043 [P] [US2] Update package attribute to "one.lama.app" in lama/android/app/src/main/AndroidManifest.xml
- [X] T044 [P] [US2] Update app_name to "Lama" in lama/android/app/src/main/res/values/strings.xml
- [X] T045 [US2] Verify AndroidManifest.xml is well-formed XML
- [X] T046 [US2] Run Gradle sync with ./gradlew --refresh-dependencies in lama/android/

#### Build Verification

- [ ] T047 [US2] Clear Metro cache with npx expo start --clear in lama/
- [ ] T048 [US2] Prebuild iOS with npx expo prebuild --platform ios --clean in lama/
- [ ] T049 [US2] Build iOS app with npx expo run:ios in lama/
- [ ] T050 [US2] Verify iOS app launches and displays "Lama" on home screen
- [ ] T051 [US2] Prebuild Android with npx expo prebuild --platform android --clean in lama/
- [ ] T052 [US2] Build Android app with npx expo run:android in lama/
- [ ] T053 [US2] Verify Android app launches and displays "Lama" in app drawer

**Checkpoint**: At this point, User Story 2 should be fully functional and testable independently - iOS and Android builds work with new bundle identifiers

---

## Phase 5: User Story 3 - Asset Consistency (Priority: P3)

**Goal**: Rename all image asset filenames containing "uvc" to use "lama" naming conventions

**Independent Test**: Search for "uvc" in asset filenames in lama/ios/lama/Images.xcassets/ and lama/android/app/src/main/res/, verify zero matches. Visually inspect app icons to confirm they display (may still have old branding content, but filenames are consistent).

### Implementation for User Story 3

- [X] T054 [P] [US3] Identify all asset files with "uvc" in filename in lama/ios/lama/Images.xcassets/
- [X] T055 [P] [US3] Identify all asset files with "uvc" in filename in lama/android/app/src/main/res/
- [X] T056 [US3] Generate asset rename mapping (old filename → new filename)
- [X] T057 [US3] Rename iOS asset files while preserving directory structure in Images.xcassets/
- [X] T058 [US3] Update iOS asset catalog Contents.json references to renamed files
- [X] T059 [US3] Rename Android resource files in res/ directories
- [X] T060 [US3] Search application code for hardcoded asset filenames (require statements)
- [X] T061 [US3] Update code references to renamed asset files if any exist
- [X] T062 [US3] Verify asset catalog builds without errors in Xcode
- [X] T063 [US3] Verify Android resources compile successfully with Gradle sync
- [X] T064 [US3] Test runtime asset loading (app displays icons and images correctly)

**Checkpoint**: All user stories 1-3 should now be independently functional - project identity, build configs, and assets all use "lama" naming

---

## Phase 6: User Story 4 - Core Library Integration (Priority: P2)

**Goal**: Verify chat.core, lama.core, and llama.rn integration works correctly with renamed project

**Independent Test**: Build the app and verify imports from chat.core, lama.core, and llama.rn resolve without errors. Run the app and test features that depend on these libraries (chat functionality, core features, LLM processing).

### Implementation for User Story 4

- [ ] T065 [P] [US4] Verify chat.core dependency resolution in lama/package.json dependencies field
- [ ] T066 [P] [US4] Verify lama.core dependency resolution in lama/package.json dependencies field
- [ ] T067 [P] [US4] Verify llama.rn dependency at "file:./llama.rn" in lama/package.json
- [ ] T068 [US4] Check node_modules/chat.core exists and is properly symlinked
- [ ] T069 [US4] Check node_modules/lama.core exists and is properly symlinked
- [ ] T070 [US4] Check node_modules/llama.rn exists and is properly symlinked
- [ ] T071 [US4] Search codebase for imports from chat.core and verify they resolve at build time
- [ ] T072 [US4] Search codebase for imports from lama.core and verify they resolve at build time
- [ ] T073 [US4] Search codebase for imports from llama.rn and verify they resolve at build time
- [ ] T074 [US4] Verify llama.rn native module integrates via lama/ios/Podfile
- [ ] T075 [US4] Verify llama.rn native module integrates via lama/android/app/build.gradle
- [ ] T076 [US4] Build iOS app and verify no missing module errors for core libraries
- [ ] T077 [US4] Build Android app and verify no missing module errors for core libraries
- [ ] T078 [US4] Test chat functionality that depends on chat.core (send/receive messages)
- [ ] T079 [US4] Test core features that depend on lama.core (business logic operations)
- [ ] T080 [US4] Test LLM features that depend on llama.rn native module (model inference)

**Checkpoint**: User Story 4 complete - all core library integrations verified and functional

---

## Phase 7: User Story 5 - Git History Clarity (Priority: P4)

**Goal**: Update git configuration to reference lama repositories and clarify project origin

**Independent Test**: Run `git remote -v` and verify URLs point to lama repositories. Verify `git fetch` connects successfully.

### Implementation for User Story 5

- [X] T081 [P] [US5] View current git remotes with git remote -v in lama/
- [X] T082 [P] [US5] Update origin URL to lama repository with git remote set-url origin in lama/
- [X] T083 [US5] Test git connection with git fetch origin in lama/
- [X] T084 [US5] Verify git status shows correct branch and remote tracking

**Checkpoint**: User Story 5 complete - git configuration points to lama repository

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Final verification and cleanup across all user stories

- [ ] T085 [P] Search for remaining "uvc" references excluding lama.app.old/ in lama/
- [ ] T086 [P] Verify workspace/project names match app identity in lama/ios/
- [ ] T087 [P] Verify bundle identifiers are consistent across all config files
- [ ] T088 [P] Verify display names are consistent (Lama) across iOS, Android, Expo configs
- [ ] T089 [US1] Test iOS Settings → General → About shows "Lama" as app name
- [ ] T090 [US1] Test Android app list shows "Lama" as app name
- [ ] T091 [US2] Archive iOS app for distribution in Xcode (Product → Archive)
- [ ] T092 [US2] Validate iOS archive for App Store submission (check bundle ID, provisioning)
- [ ] T093 Verify functional equivalence with lama.browser and lama.electron (feature parity)
- [ ] T094 Run quickstart.md validation checklist from specs/001-rename-uvc-to-lama/quickstart.md
- [ ] T095 Create git commit with all renaming changes and descriptive message
- [ ] T096 Push changes to lama repository on branch 001-rename-uvc-to-lama

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies - can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion - BLOCKS all user stories
- **User Stories (Phases 3-7)**: All depend on Foundational phase completion
  - User Story 1 (P1): Can start after Foundational - No dependencies on other stories
  - User Story 2 (P2): Can start after Foundational - May verify US1 package configs but independently testable
  - User Story 3 (P3): Can start after Foundational - Independent of US1/US2
  - User Story 4 (P2): Can start after Foundational - Verifies package.json from US1 but independently testable
  - User Story 5 (P4): Can start after Foundational - Independent of all other stories
- **Polish (Phase 8)**: Depends on all desired user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: Can start after Foundational (Phase 2) - No dependencies on other stories
- **User Story 2 (P2)**: Can start after Foundational (Phase 2) - Independent (may reference US1 configs for consistency)
- **User Story 3 (P3)**: Can start after Foundational (Phase 2) - Independent
- **User Story 4 (P2)**: Can start after Foundational (Phase 2) - Independent (verifies US1 package.json but doesn't modify it)
- **User Story 5 (P4)**: Can start after Foundational (Phase 2) - Independent

### Within Each User Story

**User Story 1 (Package Configuration)**:
- Package.json updates can run in parallel [P] (different fields)
- App.json updates can run in parallel [P] (different fields)
- Validation tasks depend on edits completing
- Dependency verification depends on npm install

**User Story 2 (Native Builds)**:
- iOS directory renames can run in parallel [P]
- iOS file updates (project.pbxproj sections) depend on directory renames
- Android config updates can run in parallel [P] (different files)
- Build verification depends on all config updates completing

**User Story 3 (Assets)**:
- Asset identification can run in parallel [P] (iOS vs Android)
- Rename operations must be sequential within each platform
- Verification depends on renames completing

**User Story 4 (Core Libraries)**:
- Dependency verification tasks can run in parallel [P] (different libraries)
- Build verification depends on dependency checks
- Runtime testing depends on builds completing

**User Story 5 (Git)**:
- Git operations can run in parallel [P] initially (viewing state)
- URL updates must be sequential

### Parallel Opportunities

- All Setup tasks marked [P] can run in parallel
- All Foundational tasks marked [P] can run in parallel (within Phase 2)
- Once Foundational phase completes, all user stories can start in parallel (if team capacity allows):
  - Developer A: User Story 1 (Package configs)
  - Developer B: User Story 2 (iOS/Android native)
  - Developer C: User Story 3 (Assets)
  - Developer D: User Story 4 (Core libraries verification)
  - Developer E: User Story 5 (Git)
- Within User Story 1: T009-T014 can run in parallel (different config fields)
- Within User Story 2 iOS: T022-T024 can run in parallel (directory renames)
- Within User Story 2 Android: T041-T044 can run in parallel (different files)
- Within User Story 3: T054-T055 can run in parallel (iOS vs Android asset scanning)
- Within User Story 4: T065-T067, T071-T073 can run in parallel (different libraries)
- Within User Story 5: T081-T082 can run in parallel (viewing vs updating)
- All Polish tasks marked [P] can run in parallel

---

## Parallel Example: User Story 1

```bash
# Launch all package.json updates together:
Task: "Update 'name' field from 'uvc' to 'lama' in lama/package.json"
Task: "Search all 'scripts' values in package.json for 'uvc' references and update"

# Launch all app.json updates together:
Task: "Update 'expo.name' to 'Lama' in lama/app.json"
Task: "Update 'expo.slug' to 'lama' in lama/app.json"
Task: "Update 'expo.scheme' to 'lama' in lama/app.json"
Task: "Update 'expo.ios.bundleIdentifier' to 'one.lama.app' in lama/app.json"
Task: "Update 'expo.android.package' to 'one.lama.app' in lama/app.json"
```

---

## Parallel Example: User Story 2 (iOS Native)

```bash
# Launch all iOS directory renames together (Xcode CLOSED):
Task: "Rename workspace directory from lama/ios/uvcone.xcworkspace to lama/ios/lama.xcworkspace"
Task: "Rename project directory from lama/ios/uvcone.xcodeproj to lama/ios/lama.xcodeproj"
Task: "Rename target directory from lama/ios/uvcone/ to lama/ios/lama/"

# Launch all Android config updates together:
Task: "Update namespace to 'one.lama.app' in lama/android/app/build.gradle"
Task: "Update applicationId to 'one.lama.app' in lama/android/app/build.gradle"
Task: "Update package attribute to 'one.lama.app' in lama/android/app/src/main/AndroidManifest.xml"
Task: "Update app_name to 'Lama' in lama/android/app/src/main/res/values/strings.xml"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL - verifies core libraries exist)
3. Complete Phase 3: User Story 1 (Package identity)
4. **STOP and VALIDATE**: Test that package configs are correct (grep for "uvc", verify package.json/app.json)
5. Deploy/commit if ready

### Incremental Delivery

1. Complete Setup + Foundational → Foundation ready (core libraries verified)
2. Add User Story 1 → Test independently → Commit (MVP! Package identity is "lama")
3. Add User Story 2 → Test independently → Commit (Build configs updated, apps build successfully)
4. Add User Story 3 → Test independently → Commit (Asset filenames consistent)
5. Add User Story 4 → Test independently → Commit (Core library integration verified)
6. Add User Story 5 → Test independently → Commit (Git config updated)
7. Complete Phase 8: Polish → Final validation → Commit and push
8. Each story adds value without breaking previous stories

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together
2. Once Foundational is done:
   - Developer A: User Story 1 (Package configs - HIGHEST PRIORITY)
   - Developer B: User Story 2 (iOS/Android native configs)
   - Developer C: User Story 3 (Asset renaming)
   - Developer D: User Story 4 (Core library verification)
   - Developer E: User Story 5 (Git config)
3. Stories complete and integrate independently
4. Team collaborates on Phase 8: Polish (final verification)

**Recommended Sequence for Single Developer**:
1. Setup → Foundational → US1 → US2 → US4 → US3 → US5 → Polish
   - Rationale: US1 (package identity) is foundation for US2 (builds), US4 verifies critical integrations, US3 (assets) is cosmetic, US5 (git) is low-impact

---

## Notes

- [P] tasks = different files, no dependencies - can run in parallel
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Commit after each user story completion or logical group
- Stop at any checkpoint to validate story independently
- The lama.app.old/ directory MUST be excluded from all renaming operations (reference only)
- ALWAYS backup Xcode project.pbxproj and Info.plist before editing (fragile files)
- CLOSE Xcode before editing iOS project files to prevent corruption
- Use plutil -lint to validate Info.plist format after editing
- Functional equivalence with lama.browser and lama.electron must be maintained
- This is a pure refactoring task - NO code logic changes, only renaming and configuration updates

## Total Task Count

- **Setup**: 4 tasks
- **Foundational**: 4 tasks
- **User Story 1 (P1)**: 13 tasks
- **User Story 2 (P2)**: 32 tasks (iOS: 19, Android: 6, Build Verification: 7)
- **User Story 3 (P3)**: 11 tasks
- **User Story 4 (P2)**: 16 tasks
- **User Story 5 (P4)**: 4 tasks
- **Polish**: 12 tasks

**Total**: 96 tasks

## Task Count per User Story

- US1 (Project Identity): 13 tasks
- US2 (Build/Distribution): 32 tasks
- US3 (Asset Consistency): 11 tasks
- US4 (Core Library Integration): 16 tasks
- US5 (Git History): 4 tasks

## Parallel Opportunities Identified

- Setup: 2 parallel tasks (close tools, scan references)
- Foundational: 2 parallel tasks (verify lama.core, llama.rn)
- User Story 1: 8 parallel tasks (package.json fields, app.json fields)
- User Story 2 iOS: 3 parallel tasks (directory renames)
- User Story 2 Android: 4 parallel tasks (config file updates)
- User Story 3: 2 parallel tasks (asset identification iOS vs Android)
- User Story 4: 6 parallel tasks (library dependency checks)
- User Story 5: 2 parallel tasks (git remote viewing)
- Polish: 4 parallel tasks (final verification checks)

**Total parallel opportunities**: ~33 tasks can run concurrently within their phases

## Suggested MVP Scope

**Minimum Viable Product** = Setup + Foundational + User Story 1
- This delivers: Package identity renamed from "uvc" to "lama"
- Verifies: Core libraries are accessible and integrated
- Ready for: iOS/Android native build configuration (User Story 2)

**Recommended MVP** = Setup + Foundational + US1 + US2 + US4
- This delivers: Full project rename with working builds and verified core library integration
- Ready for: App Store submission with one.lama.app bundle identifier
- Deferred: Asset renaming (US3) and git config (US5) can be done later without blocking releases

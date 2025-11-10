# Implementation Plan: Rename UVC Project Assets to Lama

**Branch**: `001-rename-uvc-to-lama` | **Date**: 2025-10-23 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `/specs/001-rename-uvc-to-lama/spec.md`

**Note**: This template is filled in by the `/speckit.plan` command. See `.specify/templates/commands/plan.md` for the execution workflow.

## Summary

Rename all project assets, configurations, and identifiers in the lama directory from "UVC" to "Lama" to establish proper iOS app identity for App Store submission. This includes Xcode project settings, bundle identifiers, asset filenames, git configuration, and integration with chat.core, lama.core, and lama.rn shared libraries.

## Technical Context

**Language/Version**: JavaScript/TypeScript (React Native 0.79.5), Swift/Objective-C (iOS 15.1+), Node.js for tooling
**Primary Dependencies**: React Native 0.79.5, Expo SDK ~53.0.23, llama.rn ^0.6.1, @refinio/one.core, @refinio/one.models
**Storage**: React Native AsyncStorage, Expo SecureStore, iOS file system
**Testing**: Jest ^29.7.0, jest-expo preset, React Native testing library
**Target Platform**: iOS 15.1+ (iPhone/iPad), Android (secondary), Web (tertiary)
**Project Type**: Mobile (React Native/Expo with native modules)
**Performance Goals**: App launch <3s, bundle identifier validation <1s, search operations <2s
**Constraints**: Must preserve functional equivalence with lama.browser/lama.electron, no breaking changes to core library integrations, maintain compatibility with existing ONE platform architecture
**Scale/Scope**: ~700+ files to scan, 3 Xcode projects (main + Pods), multiple Info.plist files, ~200+ image assets, monorepo with 3 core libraries

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

### Initial Check (Before Phase 0)

The project constitution template is not yet populated, indicating this project is in early specification phase. Since this is a renaming/refactoring task rather than new feature development, no constitution violations are expected. The renaming operation will:

- ✅ Not introduce new architectural patterns
- ✅ Not add new dependencies (only reconfigure existing ones)
- ✅ Not change testing requirements (existing test suite continues to work)
- ✅ Maintain existing project structure
- ✅ Preserve all existing functionality

**Status**: PASS - No constitution violations expected for this refactoring task.

### Post-Phase 1 Re-evaluation

After completing Phase 1 design (research.md, data-model.md, contracts/, quickstart.md), the constitution check is re-evaluated:

**Findings**:
- ✅ **No new architectural patterns introduced** - Renaming maintains existing React Native/Expo architecture
- ✅ **No new dependencies added** - Only reconfigures existing dependencies (chat.core, lama.core, llama.rn)
- ✅ **No test framework changes** - Existing Jest/jest-expo tests continue to work
- ✅ **Project structure unchanged** - Only renames directories/files, doesn't restructure
- ✅ **Functional equivalence maintained** - All features work identically post-rename
- ✅ **No complexity added** - Refactoring task removes old naming complexity

**Additional Considerations**:
- **Documentation artifacts created**: research.md, data-model.md, contracts/, quickstart.md provide comprehensive guidance
- **Validation strategy defined**: Multi-phase verification ensures correctness
- **Rollback capability preserved**: Git commits and backups enable recovery
- **Integration points documented**: Core library dependencies explicitly verified

**Final Status**: PASS ✅

The renaming operation is a pure refactoring task with no constitution violations. All design artifacts are complete and ready for task generation (Phase 2: /speckit.tasks).

## Project Structure

### Documentation (this feature)

```
specs/001-rename-uvc-to-lama/
├── spec.md                         # Feature specification
├── plan.md                          # This file (/speckit.plan command output)
├── research.md                      # Phase 0 output (renaming strategies, tooling)
├── data-model.md                    # Phase 1 output (project configuration entities)
├── quickstart.md                    # Phase 1 output (step-by-step renaming guide)
├── contracts/                       # Phase 1 output (configuration file schemas)
│   ├── xcode-project-schema.yaml   # Xcode project.pbxproj structure
│   ├── package-json-schema.yaml    # npm package.json format
│   └── info-plist-schema.yaml      # iOS Info.plist format
├── checklists/                      # Quality validation
│   └── requirements.md              # Spec quality checklist (already created)
└── tasks.md                         # Phase 2 output (/speckit.tasks command - NOT created by /speckit.plan)
```

### Source Code (repository root)

This is a monorepo containing multiple related projects:

```
lama/                                # Monorepo root
├── lama/                        # iOS/Android React Native app (RENAME TARGET)
│   ├── ios/                         # iOS native code
│   │   ├── uvcone.xcworkspace      # → Rename to lama.xcworkspace
│   │   ├── uvcone.xcodeproj/       # → Rename to lama.xcodeproj
│   │   ├── uvcone/                  # → Rename to lama/
│   │   │   ├── Info.plist          # Update bundle ID, display name
│   │   │   ├── Images.xcassets/    # Update asset names if needed
│   │   │   └── Supporting Files/
│   │   └── Podfile                  # Update target names
│   ├── android/                     # Android native code
│   │   └── app/                     # Update package name, app name
│   ├── app/                         # Expo Router screens
│   ├── src/                         # Application source code
│   ├── package.json                 # Update name from "uvc" to "lama"
│   ├── app.json                     # Update app name, bundle IDs
│   ├── app.config.js               # Update configuration
│   ├── llama.rn/                   # Embedded native LLM module
│   └── .git/                        # Update git config (remotes)
│
├── lama.app.old/                    # Reference only (DO NOT MODIFY)
│
├── lama.browser/                    # Electron desktop app (reference for consistency)
│
├── lama.electron/                   # Electron packaging (reference for consistency)
│
├── chat.core/                       # Shared chat functionality library
│   └── package.json                 # Provides chat features
│
├── lama.core/                       # Shared core business logic library
│   └── package.json                 # Provides core models/services
│
└── lama.worker/                     # Background processing (if applicable)
```

**Structure Decision**: This is a **monorepo mobile application** (Option 3 variant) with embedded React Native app, shared core libraries, and cross-platform references. The renaming focuses on the `lama/` directory while preserving integration with sibling packages (chat.core, lama.core, lama.rn).

**Key Integration Points**:
1. **lama/package.json** references chat.core and lama.core (likely via `file:../` or npm workspace)
2. **lama/llama.rn/** is embedded as a native module dependency
3. **iOS/Android build configs** must reference correct module paths
4. **Git configuration** at lama/.git/ level for repository identity

## Complexity Tracking

*Fill ONLY if Constitution Check has violations that must be justified*

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| None | N/A | N/A |

**Note**: This is a refactoring task with no constitution violations. No additional complexity is introduced.

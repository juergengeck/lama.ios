# Research: Renaming Strategies for React Native/Expo Projects

**Feature**: Rename UVC Project Assets to Lama
**Date**: 2025-10-23
**Purpose**: Research best practices, tooling, and systematic approaches for renaming React Native/Expo projects with iOS/Android native components

## Executive Summary

Renaming a React Native/Expo project requires coordinated changes across multiple domains:
1. **Package identity** (package.json, app.json)
2. **iOS native configuration** (Xcode projects, Info.plist, schemes)
3. **Android native configuration** (AndroidManifest.xml, build.gradle)
4. **Git configuration** (remotes, branch names)
5. **Asset filenames** (images with brand-specific names)
6. **Core library integration** (dependencies on chat.core, lama.core, lama.rn)

## Decision 1: Renaming Approach

**Decision**: Use a **systematic multi-phase approach** with automated scanning + manual verification

**Rationale**:
- React Native/Expo projects have complex interdependencies between JS and native code
- Xcode project files (.pbxproj) are fragile and require careful editing
- Need to balance safety (no breaking changes) with efficiency (complete coverage)

**Alternatives Considered**:
1. **Manual search-and-replace** - Rejected: error-prone, time-consuming, likely to miss references
2. **Complete project recreation** - Rejected: loses git history, risks configuration drift
3. **Automated tool-only approach** - Rejected: no single tool handles all React Native + Xcode + Android + git

**Chosen Approach**:

### Phase 1: Discovery & Scanning
- Scan for all occurrences of "uvc", "UVC", "uvcone" (case-insensitive)
- Catalog file types: source code, config files, native projects, assets
- Identify exclusions (node_modules/, build/, lama.app.old/)
- Generate comprehensive change manifest

### Phase 2: Non-Native Renaming
- Update package.json (name field)
- Update app.json and app.config.js (app name, bundle IDs, display names)
- Rename asset files with UVC in filename
- Update import statements if module names change

### Phase 3: iOS Native Renaming
- Rename Xcode workspace/project directories
- Update project.pbxproj (targets, schemes, bundle IDs)
- Update Info.plist files (bundle ID, display name)
- Update Podfile (target names)
- Regenerate Pods with `pod install`

### Phase 4: Android Native Renaming
- Update app/build.gradle (application ID)
- Update AndroidManifest.xml (package name, app label)
- Rename Java/Kotlin package directories if needed
- Update strings.xml (app_name)

### Phase 5: Git Configuration
- Update .git/config remote URLs
- Update branch naming patterns if needed
- Optionally update commit messages/tags for clarity

### Phase 6: Integration Verification
- Update references to chat.core, lama.core in package.json
- Verify llama.rn integration still works
- Run `npm install` to refresh dependencies
- Test build process for iOS and Android
- Verify app launches with correct identity

## Decision 2: Tooling Strategy

**Decision**: Use **combination of native tools + custom scripts**

**Rationale**:
- No single tool handles all aspects of React Native + Xcode + Android renaming
- Native tools (Xcode, fastlane) understand platform-specific formats best
- Custom scripts provide project-specific logic and verification

**Alternatives Considered**:
1. **react-native-rename npm package** - Rejected: outdated, doesn't handle Expo SDK 53, limited Xcode support
2. **Manual Xcode rename** - Accepted for Xcode-specific tasks (safest for .pbxproj)
3. **fastlane tools** - Considered for iOS automation, but manual is safer for one-time rename

**Chosen Tools**:

### For Discovery
- `grep -r` with case-insensitive flag for comprehensive search
- `find` for locating specific file types
- Custom Node.js script to parse and catalog findings

### For JavaScript/Config Files
- `sed` for targeted replacements in JSON/JS files
- Manual editing with validation for complex configs (app.json, app.config.js)
- `jq` for JSON manipulation where applicable

### For Xcode Projects
- **Xcode IDE** for renaming schemes and targets (safest method)
- Manual editing of project.pbxproj with search-replace (with backups)
- `plutil` for Info.plist manipulation (validates plist format)

### For Android Projects
- Manual editing of build.gradle, AndroidManifest.xml (straightforward text files)
- Standard text editor with search-replace

### For Git
- `git config` command for updating remotes
- Manual editing of .git/config if needed

### For Verification
- `npm install` to verify package resolution
- `expo prebuild` to regenerate native projects
- `expo run:ios` and `expo run:android` to verify builds
- Manual testing on devices to verify app identity

## Decision 3: Bundle Identifier Strategy

**Decision**: Use **reverse domain notation with lama.app** namespace

**Rationale**:
- iOS App Store requires unique bundle identifiers
- Reverse domain notation is Apple standard (com.company.appname)
- Consistent naming across iOS and Android for brand consistency

**Alternatives Considered**:
1. `one.lama.app` - Ambiguous (is "lama" the company or app?)
2. `com.lama.one` - Doesn't clearly indicate iOS variant
3. `com.lamaone.mobile` - Generic, doesn't distinguish from other Lama variants

**Chosen Pattern**:
- **iOS Bundle ID**: `one.lama.app` (reverse domain of app.lama.one) (or `com.[company].lama.app` if company domain exists)
- **Android Package**: `one.lama.app` (matches iOS) (mirror iOS for consistency)
- **Display Name**: "Lama" (user-facing, matches lama.browser/lama.electron)

**Special Considerations**:
- Apple Developer account must have this bundle ID registered
- Provisioning profiles must be regenerated for new bundle ID
- Code signing certificates must match new bundle ID

## Decision 4: Asset Renaming Strategy

**Decision**: Rename **only filenames** containing UVC references, not image content

**Rationale**:
- Spec explicitly states focus on filenames, not creating new branding assets
- Image content updates are design work, out of scope for this technical renaming
- Filename consistency prevents confusion in asset catalogs

**Approach**:
1. Identify asset files with "uvc" in filename (case-insensitive)
2. Generate mapping of old → new filenames
3. Rename files while preserving directory structure
4. Update references in Xcode asset catalogs
5. Update references in code (if using `require()` with filename strings)

**Asset Catalog Handling**:
- Xcode asset catalogs (Images.xcassets) use JSON metadata
- Renaming must update both file on disk and Contents.json references
- Safest approach: Use Xcode IDE to rename assets (updates references automatically)

## Decision 5: Core Library Integration

**Decision**: Update `package.json` dependencies to reference **workspace packages**

**Rationale**:
- chat.core, lama.core, lama.rn are sibling packages in monorepo
- Need to maintain existing dependency resolution method
- llama.rn is embedded in lama/ as a local module

**Integration Patterns**:

### For External Sibling Packages (chat.core, lama.core)
```json
{
  "dependencies": {
    "chat.core": "file:../chat.core",
    "lama.core": "file:../lama.core"
  }
}
```
Or if using npm/yarn workspaces:
```json
{
  "dependencies": {
    "chat.core": "workspace:*",
    "lama.core": "workspace:*"
  }
}
```

### For Embedded Module (llama.rn)
```json
{
  "dependencies": {
    "llama.rn": "file:./llama.rn"
  }
}
```

**Verification**:
- Run `npm install` after package.json updates
- Check node_modules/ for symlinks to core packages
- Verify imports resolve correctly: `import { feature } from 'chat.core'`
- Test app build to ensure native module linking works

## Decision 6: Git Configuration

**Decision**: Update `.git/config` to point to **lama repository URLs**

**Rationale**:
- Git remotes should reflect current project identity
- Prevents accidental pushes to old UVC repository
- Clarifies project origin for new team members

**Configuration Updates**:
```ini
# Old (UVC)
[remote "origin"]
  url = git@github.com:company/uvc.git

# New (Lama.app)
[remote "origin"]
  url = git@github.com:company/lama.git
```

**Git History Handling**:
- **Preserve existing commit history** (do not rewrite)
- **Do not modify existing commit messages** (historical accuracy)
- **Add clear commit message** for renaming operation itself
- **Consider tagging** pre-rename state for reference

## Decision 7: Testing & Verification Strategy

**Decision**: Use **layered verification** with automated checks + manual testing

**Rationale**:
- Automated checks catch common errors (missing files, broken imports)
- Manual testing verifies user-facing changes (app name, bundle ID)
- Build process is ultimate verification (if it builds and runs, renaming succeeded)

**Verification Checklist**:

### Automated Checks
- ✅ Search for remaining "uvc" references (excluding lama.app.old/)
- ✅ Verify package.json name field updated
- ✅ Verify app.json app name and bundle IDs updated
- ✅ Check Info.plist CFBundleIdentifier and CFBundleDisplayName
- ✅ Check AndroidManifest.xml package and app label
- ✅ Verify git remotes point to lama URLs

### Build Verification
- ✅ `npm install` completes without errors
- ✅ `expo prebuild` regenerates native projects successfully
- ✅ `expo run:ios` builds iOS app
- ✅ `expo run:android` builds Android app
- ✅ Generated .ipa/.apk has correct bundle ID

### Runtime Verification
- ✅ App launches on iOS device/simulator
- ✅ App displays "Lama" as name on home screen
- ✅ Settings → General → About shows correct app name
- ✅ Core library features work (chat.core, lama.core functionality)
- ✅ llama.rn native module works (LLM features)
- ✅ App can be archived for App Store submission

### Visual Verification
- ✅ App icon displays (no default Expo icon)
- ✅ Launch screen shows appropriate branding
- ✅ No UVC branding visible in UI

## Best Practices Summary

### Safety Practices
1. **Create full backup** before starting (git commit, archive directory)
2. **Work on feature branch** (already on 001-rename-uvc-to-lama)
3. **Make changes incrementally** (one domain at a time)
4. **Test after each phase** (don't accumulate untested changes)
5. **Keep lama.app.old/ untouched** (reference for rollback if needed)

### Xcode-Specific Practices
1. **Close Xcode before editing project files** (prevents corruption)
2. **Use Xcode IDE for scheme/target renames** (updates all internal references)
3. **Backup project.pbxproj** before manual editing (file is fragile)
4. **Run pod install after Podfile changes** (regenerates Pods project)
5. **Clean build folder** after renaming (Cmd+Shift+K in Xcode)

### React Native/Expo Practices
1. **Clear Metro cache** after renaming: `npx expo start --clear`
2. **Regenerate native projects** if issues occur: `expo prebuild --clean`
3. **Verify node_modules/** after package.json changes: remove and reinstall
4. **Check babel.config.js** for hardcoded module references
5. **Update TypeScript paths** in tsconfig.json if using path mapping

### Monorepo Practices
1. **Verify workspace dependencies** resolve correctly (chat.core, lama.core)
2. **Update root package.json** if using workspace configuration
3. **Check for cross-package import paths** (may need updates)
4. **Test sibling package integration** after renaming

## Risks & Mitigation

### Risk 1: Xcode Project Corruption
**Mitigation**:
- Backup project.pbxproj before editing
- Use Xcode IDE for renames where possible
- Have clean copy in lama.app.old/ for reference
- Test build immediately after Xcode changes

### Risk 2: Broken Native Module Linking
**Mitigation**:
- Document current llama.rn configuration before changes
- Update Podfile carefully, test pod install
- Verify react-native.config.js if present
- Run full clean and rebuild after native changes

### Risk 3: Incomplete Search-Replace
**Mitigation**:
- Use multiple search patterns (uvc, UVC, Uvc, uvcone, UVCOne)
- Check binary files (images) separately
- Verify build configuration files explicitly
- Run automated search after renaming to catch missed instances

### Risk 4: Git History Issues
**Mitigation**:
- Do not rewrite git history (preserve commits as-is)
- Only update .git/config for remotes
- Tag pre-rename state for reference
- Document renaming in commit message

### Risk 5: Functional Regression
**Mitigation**:
- Maintain functional equivalence (no code logic changes)
- Test core features after renaming (messaging, contacts, devices)
- Verify core library integrations work (chat.core, lama.core, llama.rn)
- Compare behavior to lama.browser/lama.electron for consistency

## Conclusion

The systematic approach outlined above balances safety, completeness, and efficiency. Key success factors:

1. **Phased execution** - Tackle one domain at a time, verify before moving on
2. **Native tool respect** - Use Xcode/Android tools for platform-specific tasks
3. **Automated + manual verification** - Catch both obvious and subtle issues
4. **Backup strategy** - Enable quick rollback if problems occur
5. **Integration focus** - Ensure core libraries (chat.core, lama.core, llama.rn) continue to work

This research provides the foundation for generating actionable tasks in Phase 2 (tasks.md).

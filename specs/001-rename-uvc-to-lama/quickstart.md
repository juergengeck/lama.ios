# Quickstart Guide: Rename UVC to Lama

**Feature**: 001-rename-uvc-to-lama
**Date**: 2025-10-23
**Purpose**: Step-by-step guide for executing the project rename
**Estimated Time**: 2-4 hours (including testing)

## Prerequisites

### Required Tools
- Xcode (for iOS work)
- Node.js and npm (for package management)
- Git (for repository updates)
- Text editor (VS Code, Sublime, etc.)

### Required Access
- Apple Developer account with one.lama.app bundle ID registered
- Git repository access for lama
- Provisioning profiles for one.lama.app

### Safety Preparations
1. **Create git commit of current state**:
   ```bash
   cd /Users/gecko/src/lama/lama
   git add -A
   git commit -m "Pre-rename checkpoint: UVC project state"
   ```

2. **Create backup archive** (optional but recommended):
   ```bash
   cd /Users/gecko/src/lama
   tar -czf lama.app-backup-$(date +%Y%m%d).tar.gz lama.app/
   ```

3. **Close all development tools**:
   - Close Xcode
   - Close Android Studio (if open)
   - Stop Metro bundler (if running)
   - Close VSCode or other editors with project open

## Phase 1: Discovery & Planning

### Step 1.1: Scan for UVC References
```bash
cd /Users/gecko/src/lama/lama

# Case-insensitive search excluding node_modules and build artifacts
grep -ri "uvc" --exclude-dir={node_modules,build,Pods,.expo,.git} . > /tmp/uvc-references.txt

# Review the output
cat /tmp/uvc-references.txt
```

**Expected findings**:
- package.json: `"name": "uvc"`
- app.json: Multiple references to "uvc" or "uvcone"
- ios/uvcone.xcworkspace, ios/uvcone.xcodeproj (directory names)
- ios/uvcone/ directory
- Android package references

### Step 1.2: Review lama.app.old (Reference Only)
```bash
# DO NOT MODIFY lama.app.old - just review for reference
ls -la /Users/gecko/src/lama/lama.app.old/

# Check what the old Lama project looked like (if useful)
```

## Phase 2: JavaScript/Config Files

### Step 2.1: Update package.json
```bash
cd /Users/gecko/src/lama/lama
```

**Manual edit** `package.json`:
- Change `"name": "uvc"` → `"name": "lama"`
- Verify `dependencies` include:
  - `"llama.rn": "file:./llama.rn"`
  - `"chat.core"` reference (likely `"file:../chat.core"` or workspace)
  - `"lama.core"` reference (likely `"file:../lama.core"` or workspace)
- Check `scripts` for any "uvc" references in commands

**Verification**:
```bash
# Validate JSON syntax
node -e "JSON.parse(require('fs').readFileSync('package.json', 'utf8'))"
```

### Step 2.2: Update app.json
**Manual edit** `app.json`:
```json
{
  "expo": {
    "name": "Lama",
    "slug": "lama",
    "ios": {
      "bundleIdentifier": "one.lama.app"
    },
    "android": {
      "package": "one.lama.app"
    },
    "scheme": "lama"
  }
}
```

**Verification**:
```bash
# Validate JSON
node -e "JSON.parse(require('fs').readFileSync('app.json', 'utf8'))"

# Verify slug matches package.json name
node -e "const pkg = require('./package.json'); const app = require('./app.json'); console.log(pkg.name === app.expo.slug ? 'OK' : 'MISMATCH')"
```

### Step 2.3: Update app.config.js (if present)
If `app.config.js` exists, update similar fields as in app.json.

**Verification**:
```bash
# Test config loads without errors
node -e "require('./app.config.js')"
```

## Phase 3: iOS Native Renaming

### Step 3.1: Rename iOS Directories (Xcode CLOSED)
```bash
cd /Users/gecko/src/lama/lama/ios

# Rename workspace
mv uvcone.xcworkspace lama.xcworkspace

# Rename project
mv uvcone.xcodeproj lama.xcodeproj

# Rename target directory
mv uvcone lama
```

### Step 3.2: Update Xcode project.pbxproj
**CRITICAL**: Backup before editing!
```bash
cd /Users/gecko/src/lama/lama/ios
cp lama.xcodeproj/project.pbxproj lama.xcodeproj/project.pbxproj.backup
```

**Option A: Manual Edit** (advanced):
```bash
# Edit with text editor
# Replace all instances (case-sensitive):
# - "uvcone" → "lama"
# - "PRODUCT_BUNDLE_IDENTIFIER = com.uvc..." → "PRODUCT_BUNDLE_IDENTIFIER = one.lama.app"
# - "uvcone/Info.plist" → "lama/Info.plist"
```

**Option B: Xcode IDE** (safer, recommended):
1. Open `lama.xcworkspace` in Xcode
2. Select project in navigator → Select each target
3. Build Settings → Search "PRODUCT_NAME" → Change to "lama"
4. Build Settings → Search "PRODUCT_BUNDLE_IDENTIFIER" → Change to "one.lama.app"
5. Build Settings → Search "INFOPLIST_FILE" → Update path to "lama/Info.plist"
6. Rename target itself: slow double-click on target name in sidebar, rename to "lama"

### Step 3.3: Update Info.plist
```bash
cd /Users/gecko/src/lama/lama/ios/lama

# Backup
cp Info.plist Info.plist.backup
```

**Manual edit** `Info.plist` (or use Xcode):
```xml
<key>CFBundleIdentifier</key>
<string>one.lama.app</string>

<key>CFBundleDisplayName</key>
<string>Lama</string>

<key>CFBundleName</key>
<string>lama</string>

<key>CFBundleExecutable</key>
<string>lama</string>
```

**Verification**:
```bash
# Validate plist format
plutil -lint Info.plist

# Check bundle ID
plutil -p Info.plist | grep CFBundleIdentifier
```

### Step 3.4: Update Podfile
```bash
cd /Users/gecko/src/lama/lama/ios
```

**Manual edit** `Podfile`:
- Change `target 'uvcone' do` → `target 'lama' do`
- Change any other target names if present (e.g., `'uvcone-tvOS'` → `'lama-tvOS'`)

**Install Pods**:
```bash
pod install --repo-update
```

**Expected output**:
- Pods installed successfully
- Workspace references updated

### Step 3.5: Update Xcode Schemes (in Xcode)
1. Open Xcode → `lama.xcworkspace`
2. Menu: Product → Scheme → Manage Schemes (or Cmd+Shift+,)
3. Rename schemes:
   - `uvcone` → `lama`
   - `uvcone-tvOS` → `lama-tvOS` (if present)
4. Close Xcode

## Phase 4: Android Native Renaming

### Step 4.1: Update build.gradle
```bash
cd /Users/gecko/src/lama/lama/android/app
```

**Manual edit** `build.gradle`:
```groovy
android {
    namespace "one.lama.app"

    defaultConfig {
        applicationId "one.lama.app"
        // ... other settings unchanged
    }
}
```

### Step 4.2: Update AndroidManifest.xml
```bash
cd /Users/gecko/src/lama/lama/android/app/src/main
```

**Manual edit** `AndroidManifest.xml`:
```xml
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="one.lama.app">
    <!-- ... -->
</manifest>
```

### Step 4.3: Update strings.xml
```bash
cd /Users/gecko/src/lama/lama/android/app/src/main/res/values
```

**Manual edit** `strings.xml`:
```xml
<resources>
    <string name="app_name">Lama</string>
</resources>
```

**Verification**:
```bash
cd /Users/gecko/src/lama/lama
# Gradle will validate on next sync/build
```

## Phase 5: Git Configuration

### Step 5.1: Update Git Remotes
```bash
cd /Users/gecko/src/lama/lama

# View current remotes
git remote -v

# Update origin URL (example - adjust for actual repository)
git remote set-url origin git@github.com:company/lama.git

# Verify
git remote -v
```

### Step 5.2: Test Git Connection
```bash
# Fetch to verify connectivity
git fetch origin

# Expected: Successful connection (may show no changes if repo is new)
```

## Phase 6: Core Library Integration Verification

### Step 6.1: Verify Dependencies
```bash
cd /Users/gecko/src/lama/lama

# Check that core libraries are accessible
ls -la ../chat.core/
ls -la ../lama.core/
ls -la ./llama.rn/
```

### Step 6.2: Reinstall Dependencies
```bash
# Remove node_modules to ensure clean install
rm -rf node_modules/

# Reinstall
npm install --legacy-peer-deps

# Verify core libraries are linked
ls -la node_modules/ | grep -E "(chat\.core|lama\.core|llama\.rn)"
```

**Expected**:
- `chat.core` → symlink or directory in node_modules/
- `lama.core` → symlink or directory in node_modules/
- `llama.rn` → symlink or directory in node_modules/

## Phase 7: Build Verification

### Step 7.1: iOS Build Test
```bash
cd /Users/gecko/src/lama/lama

# Clean build cache
npx expo start --clear

# Prebuild iOS (regenerates native code)
npx expo prebuild --platform ios --clean

# Build for iOS
npx expo run:ios --device "iPhone 15"
```

**Expected**:
- Build succeeds
- App launches on simulator/device
- App name displays as "Lama" on home screen
- No errors related to missing "uvcone" files

### Step 7.2: Android Build Test
```bash
cd /Users/gecko/src/lama/lama

# Prebuild Android
npx expo prebuild --platform android --clean

# Build for Android
npx expo run:android
```

**Expected**:
- Build succeeds
- App launches on emulator/device
- App name displays as "Lama" in app drawer

## Phase 8: Final Verification

### Step 8.1: Search for Remaining References
```bash
cd /Users/gecko/src/lama/lama

# Search for any remaining "uvc" references (excluding lama.app.old)
grep -ri "uvc" --exclude-dir={node_modules,build,Pods,.expo,.git,lama.app.old} .

# Expected: No results (or only comments/documentation)
```

### Step 8.2: Runtime Testing
**Manual testing**:
- ✓ App launches successfully
- ✓ App name is "Lama" on home screen
- ✓ iOS Settings → General → About shows "Lama"
- ✓ Chat functionality works (chat.core integration)
- ✓ Core features work (lama.core integration)
- ✓ LLM features work (llama.rn integration)

### Step 8.3: App Store Validation (iOS)
```bash
cd /Users/gecko/src/lama/lama/ios

# Archive for distribution (in Xcode)
# 1. Open lama.xcworkspace in Xcode
# 2. Select "Any iOS Device" as target
# 3. Product → Archive
# 4. Validate archive (checks bundle ID, provisioning, etc.)
```

**Expected**:
- Archive validates successfully
- No errors about bundle identifier mismatch
- Ready for App Store submission

## Phase 9: Commit Changes

### Step 9.1: Review Changes
```bash
cd /Users/gecko/src/lama/lama

# See all modified files
git status

# Review specific changes
git diff package.json
git diff app.json
git diff ios/lama/Info.plist
```

### Step 9.2: Commit Rename
```bash
git add -A

git commit -m "Rename project from UVC to Lama

- Update package.json name to 'lama'
- Update Expo config (app.json) with new bundle IDs
- Rename iOS workspace/project from uvcone to lama
- Update iOS bundle identifier to one.lama.app
- Update Android package to one.lama.app
- Update git remotes to lama repository
- Verify integration with chat.core, lama.core, llama.rn
- All builds tested and functional

Closes #001-rename-uvc-to-lama"
```

### Step 9.3: Push Changes
```bash
# Push to renamed repository
git push origin 001-rename-uvc-to-lama

# Create pull request if using PR workflow
# Or merge directly if appropriate
```

## Troubleshooting

### Issue: Xcode project won't open
**Solution**:
- Restore from backup: `cp lama.xcodeproj/project.pbxproj.backup lama.xcodeproj/project.pbxproj`
- Use Xcode IDE method instead of manual editing

### Issue: Pods won't install
**Solution**:
```bash
cd ios
pod deintegrate
pod install --repo-update
```

### Issue: Metro bundler errors
**Solution**:
```bash
# Clear all caches
npx expo start --clear
rm -rf node_modules/
npm install --legacy-peer-deps
```

### Issue: Build fails with "file not found"
**Solution**:
- Check that all file paths were updated (Info.plist, entitlements, etc.)
- Verify Xcode project references resolve (no red files in navigator)
- Clean build folder (Cmd+Shift+K in Xcode)

### Issue: Core libraries not found
**Solution**:
```bash
# Verify symlinks
ls -la node_modules/ | grep -E "(chat\.core|lama\.core)"

# Reinstall if missing
rm -rf node_modules/
npm install --legacy-peer-deps
```

## Success Criteria Checklist

- ✓ package.json name is "lama"
- ✓ app.json has correct bundle IDs (one.lama.app)
- ✓ iOS workspace/project renamed to lama
- ✓ iOS Info.plist has one.lama.app bundle ID
- ✓ iOS app displays "Lama" on home screen
- ✓ Android package is one.lama.app
- ✓ Android app displays "Lama" in app drawer
- ✓ Git remotes point to lama repository
- ✓ No "uvc" references in active project files
- ✓ iOS build succeeds
- ✓ Android build succeeds
- ✓ chat.core integration works
- ✓ lama.core integration works
- ✓ llama.rn native module works
- ✓ App can be archived for App Store
- ✓ Changes committed to git
- ✓ Functional equivalence with lama.browser/lama.electron

## Next Steps

After successful rename:
1. **Update provisioning profiles** in Apple Developer Portal
2. **Register new bundle ID** if not already done
3. **Update CI/CD pipelines** with new project names
4. **Update documentation** referencing the old name
5. **Notify team members** of repository URL change
6. **Archive old UVC repository** (if applicable)
7. **Proceed to next feature** development on lama

## Time Estimates

- Phase 1 (Discovery): 15-30 minutes
- Phase 2 (JS/Config): 15-30 minutes
- Phase 3 (iOS): 30-60 minutes
- Phase 4 (Android): 15-30 minutes
- Phase 5 (Git): 5-10 minutes
- Phase 6 (Dependencies): 10-20 minutes
- Phase 7 (Build Testing): 30-60 minutes
- Phase 8 (Final Verification): 20-40 minutes
- Phase 9 (Commit): 10-15 minutes

**Total**: 2-4 hours (varies based on build times and troubleshooting)

---

**Important**: Do not rush. Verify each phase before proceeding to the next. A systematic approach prevents errors that could corrupt the project and require starting over from backup.

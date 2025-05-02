# LAMA Layout Implementation Plan

## Completed Tasks

### Phase 1: Foundation Components
- ✅ Created core layout components:
  - `ScreenLayout`: Base layout with proper safe areas and consistent padding
  - `Card`: Standardized content container with expandable functionality
  - `SectionHeader`: Consistent section titles with iOS-style uppercase text
  - `ActionButton`: Versatile button component with multiple variants

### Phase 2: Header Standardization
- ✅ Implemented router-managed headers:
  - Updated app/(tabs)/_layout.tsx with standardized iOS-style header styling
  - Updated app/(screens)/_layout.tsx with consistent header styling
  - Removed duplicate custom header from the settings screen
  - Removed duplicate custom header from the network settings screen

### Demonstration
- ✅ Refactored the Home tab to use the new layout components:
  - Updated main index.tsx to use ScreenLayout
  - Refactored TopicsCard to use Card and ActionButton
  - Refactored JournalCard to use Card and ActionButton

## Next Steps

### Phase 3: Tab Screen Refactoring
- ⬜ Complete Home tab refactoring:
  - ⬜ Fix model type import issues
  - ⬜ Address any remaining styling inconsistencies
- ⬜ Refactor Messages tab:
  - ⬜ Use Card component for QR code section
  - ⬜ Use standardized list for conversations
- ⬜ Refactor Journal tab
- ⬜ Refactor Contacts tab

### Phase 4: Settings Screens Refactoring
- ✅ Refactored main Settings screen:
  - Removed custom header in favor of router-managed header
  - Using ScreenLayout for consistent margins and padding
- ✅ Refactored Network Settings screen:
  - Removed duplicate header
  - Replaced custom tabs with TabView component
  - Using ScreenLayout for consistent layout
- ⬜ Refactor other settings screens

## Implementation Notes

### Main Benefits
- Consistent component usage across the app
- Reduced code duplication
- Easier maintenance and future development
- Better adherence to iOS design patterns

### Router-Managed Headers Approach
Our implementation chose the router-managed headers approach because:

1. **Native Navigation Integration**: Expo Router's Stack and Tabs components already have built-in header management that integrates well with native navigation.

2. **Consistent Animation**: Using router-managed headers ensures consistent animations when navigating between screens.

3. **Less Code Duplication**: Custom headers would require re-implementing functionality that's already available in the navigation components.

4. **iOS Design Guidelines**: The router-managed approach makes it easier to follow iOS design guidelines for headers.

### Known Issues
- Need to fix type import issues for Model in various components
- There might be some theme-related inconsistencies to address
- TabView component needs to be installed for the Network Settings screen (react-native-tab-view)

## Usage Examples

### Router-Managed Headers
```tsx
// In _layout.tsx
<Stack
  screenOptions={{
    headerStyle: {
      backgroundColor: Platform.OS === 'ios' ? 
        (paperTheme.dark ? 'rgba(0,0,0,0.85)' : '#FFFFFF') : 
        paperTheme.colors.surface,
    },
    headerTitleStyle: {
      fontWeight: '600',
      fontSize: 17,
    },
    headerTintColor: paperTheme.colors.onSurface,
    headerShadowVisible: false,
    // Other header options...
  }}
>
  <Stack.Screen
    name="my-screen"
    options={{
      headerTitle: 'My Screen Title',
      // Screen-specific options...
    }}
  />
</Stack>
```

### ScreenLayout
```tsx
<ScreenLayout>
  <ScrollView>
    <YourContent />
  </ScrollView>
</ScreenLayout>
```

### Card
```tsx
<Card 
  title="Section Title"
  expandable={true}
  expanded={isExpanded}
  onToggleExpand={() => setIsExpanded(!isExpanded)}
>
  <YourContent />
</Card>
```

### SectionHeader
```tsx
<SectionHeader title="Settings Section" />
```

### ActionButton
```tsx
// Inline button
<ActionButton
  label="Tap Me"
  icon="plus"
  onPress={handlePress}
/>

// Full-width button
<ActionButton
  label="Create New"
  variant="full-width"
  onPress={handleCreate}
/>

// Floating action button (FAB)
<ActionButton
  icon="plus"
  variant="floating"
  onPress={handleAdd}
/>
``` 
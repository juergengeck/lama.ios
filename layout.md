# LAMA Layout Design Analysis

## Current Issues

### 1. Inconsistent Header Implementations

The app uses multiple different header approaches:

- **Home tab**: Simple centered title with settings gear on right
- **Messages tab**: Left-aligned back button, centered title, settings gear
- **Settings screen**: Custom header with chevron left, centered title, home icon
- **Network Settings screen**: Duplicate headers (Expo Router + custom header)

These inconsistencies create user confusion and make the app feel unprofessional.

### 2. Inconsistent Action Button Patterns

Primary actions are represented differently across screens:

- **Home tab**: Text buttons within white cards ("Add Topic", "Add Entry")
- **Messages tab**: Floating action button in blue circle with plus icon
- **Settings screen**: No primary action buttons
- **Some screens**: Chevron-right indicators for navigation

### 3. Inconsistent Content Layout Structures

Content organization varies widely between screens:

- **Home tab**: Card-based collapsible sections with headers and inline actions
- **Messages tab**: QR code showcase + flat list with subtle separators
- **Settings screen**: Uppercase section headers with card sections for grouped controls
- **Network Settings screen**: Custom tab implementation with non-standard styling

### 4. Visual Style Inconsistencies

- Different padding/margins between screens
- Inconsistent use of cards vs. flat lists
- Varying typography styles for section headers (uppercase vs. regular case)
- Inconsistent corner radius values
- Different approaches to section separation (cards, dividers, spacing)

### 5. Redundant Component Implementations

- Multiple implementations of similar layouts (settings items, cards, lists)
- Lack of reusable, standardized components
- Custom implementations of standard UI patterns that could use built-in components

## Proposed Solutions

### 1. Unified Header Component System

**Preferred: Approach A - Router-Managed Headers**
- Utilize Expo Router's built-in header management for all screens
- Remove custom header implementations from individual screens
- Configure header options consistently across the app

```tsx
// app/(screens)/_layout.tsx and app/(tabs)/_layout.tsx
<Stack
  screenOptions={{
    headerStyle: {
      backgroundColor: theme.colors.background,
    },
    headerTintColor: theme.colors.primary,
    headerTitleStyle: {
      fontWeight: '500',
      fontSize: 17,
    },
    headerShadowVisible: false,
    headerBackTitleVisible: true,
    headerBackTitle: 'Back',
    // Common right button pattern (where applicable)
    headerRight: () => (
      <IconButton 
        icon="cog" 
        size={24} 
        color={theme.colors.primary}
        onPress={() => router.push('/(screens)/settings')}
      />
    ),
  }}
>
  {/* Screen definitions with appropriate options */}
</Stack>
```

### 2. Standardized Layout Components

Create the following core layout components:

#### `ScreenLayout` - Base Layout for All Screens

```tsx
function ScreenLayout({ 
  children, 
  header, 
  headerRight,
  paddingHorizontal = 16
}: ScreenLayoutProps) {
  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      {/* Content with consistent padding */}
      <View style={{ flex: 1, paddingHorizontal }}>
        {children}
      </View>
    </SafeAreaView>
  );
}
```

#### `Card` - Standardized Content Container

```tsx
function Card({ 
  children, 
  title, 
  expandable = false,
  expanded = true,
  onToggleExpand,
  actionComponent
}: CardProps) {
  return (
    <View style={themedStyles.card}>
      {title && (
        <View style={themedStyles.cardHeader}>
          <Text style={themedStyles.cardTitle}>{title}</Text>
          {expandable && (
            <TouchableOpacity onPress={onToggleExpand}>
              <Icon name={expanded ? "chevron-up" : "chevron-down"} />
            </TouchableOpacity>
          )}
          {actionComponent}
        </View>
      )}
      {(!expandable || expanded) && (
        <View style={themedStyles.cardContent}>
          {children}
        </View>
      )}
    </View>
  );
}
```

#### `SectionHeader` - Consistent Section Titles

```tsx
function SectionHeader({ title }: { title: string }) {
  return (
    <Text style={themedStyles.sectionHeader}>
      {title.toUpperCase()}
    </Text>
  );
}
```

#### `ActionButton` - Standardized Primary Action

```tsx
function ActionButton({ 
  label, 
  icon,
  onPress,
  variant = 'inline' // 'inline', 'floating', or 'full-width'
}: ActionButtonProps) {
  if (variant === 'floating') {
    return (
      <TouchableOpacity style={themedStyles.floatingButton} onPress={onPress}>
        <Icon name={icon} size={24} color="#fff" />
      </TouchableOpacity>
    );
  }
  
  if (variant === 'full-width') {
    return (
      <TouchableOpacity style={themedStyles.fullWidthButton} onPress={onPress}>
        {icon && <Icon name={icon} size={18} color={theme.colors.primary} />}
        <Text style={themedStyles.buttonText}>{label}</Text>
      </TouchableOpacity>
    );
  }
  
  // Default: inline
  return (
    <TouchableOpacity style={themedStyles.inlineButton} onPress={onPress}>
      {icon && <Icon name={icon} size={18} color={theme.colors.primary} />}
      <Text style={themedStyles.buttonText}>{label}</Text>
    </TouchableOpacity>
  );
}
```

### 3. Tab Navigation Consistency

Apply the same layout principles to tab screens:

- Use the same `ScreenLayout` component for all tab screens
- Implement consistent headers with Expo Router
- Use the same `Card` component for content sections
- Standardize on either inline or floating action buttons for primary actions

For tab screens that need inner tabs (like NetworkSettings):

```tsx
import { TabView, TabBar } from 'react-native-tab-view';

function TabNavigationLayout({ 
  routes, 
  renderScene,
  initialIndex = 0
}: TabNavigationLayoutProps) {
  const [index, setIndex] = useState(initialIndex);
  const layout = useWindowDimensions();
  
  return (
    <TabView
      navigationState={{ index, routes }}
      renderScene={renderScene}
      onIndexChange={setIndex}
      initialLayout={{ width: layout.width }}
      renderTabBar={props => (
        <TabBar
          {...props}
          style={{ backgroundColor: theme.colors.background }}
          indicatorStyle={{ backgroundColor: theme.colors.primary }}
          activeColor={theme.colors.primary}
          inactiveColor={theme.colors.secondary}
          labelStyle={{ 
            textTransform: 'none', 
            fontSize: 16,
            fontWeight: '500'
          }}
        />
      )}
    />
  );
}
```

### 4. Standardized Theme Implementation

Create a comprehensive theme system that unifies all visual aspects:

```tsx
// src/constants/theme.ts
export const createAppTheme = (isDark = false) => ({
  colors: {
    // Base colors
    background: isDark ? '#000000' : '#F2F2F7', // iOS gray background
    surface: isDark ? '#1C1C1E' : '#FFFFFF',
    primary: '#007AFF', // iOS blue
    secondary: isDark ? '#8E8E93' : '#8E8E93', // iOS gray
    text: isDark ? '#FFFFFF' : '#000000',
    textSecondary: isDark ? '#8E8E93' : '#8E8E93',
    
    // Special iOS colors
    sectionHeaderText: isDark ? '#8F8F8F' : '#8E8E93',
    cardBackground: isDark ? '#1C1C1E' : '#FFFFFF',
    separatorColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)',
    success: '#34C759', // iOS green
    error: '#FF3B30', // iOS red
  },
  
  spacing: {
    small: 8,
    standard: 16,
    large: 24,
  },
  
  cornerRadius: {
    small: 8,
    standard: 10, // iOS cards
    large: 14, // iOS modals
  },
  
  typography: {
    largeTitle: {
      fontSize: 34,
      fontWeight: '700',
    },
    title1: {
      fontSize: 28,
      fontWeight: '600',
    },
    title2: {
      fontSize: 22,
      fontWeight: '600',
    },
    title3: {
      fontSize: 20,
      fontWeight: '600',
    },
    headline: {
      fontSize: 17,
      fontWeight: '600',
    },
    body: {
      fontSize: 17,
      fontWeight: '400',
    },
    callout: {
      fontSize: 16,
      fontWeight: '400',
    },
    subhead: {
      fontSize: 15,
      fontWeight: '400',
    },
    footnote: {
      fontSize: 13,
      fontWeight: '400',
    },
    caption1: {
      fontSize: 12,
      fontWeight: '400',
    },
    caption2: {
      fontSize: 11,
      fontWeight: '400',
    },
  },
});
```

## Implementation Plan

### Phase 1: Foundation

1. Create the standardized theme system
2. Implement core layout components:
   - ScreenLayout
   - Card
   - SectionHeader
   - ActionButton

### Phase 2: Header Standardization

1. Choose either Router-managed headers or a custom AppHeader component
2. Update all navigation layouts to use the standardized approach
3. Remove custom header implementations from individual screens

### Phase 3: Tab Screen Refactoring

1. Refactor Home tab to use the standardized components:
   - Replace custom card implementations with Card component
   - Use SectionHeader for section titles
   - Standardize action buttons

2. Refactor Messages tab:
   - Use Card component for QR code section
   - Use standardized list components for chats list
   - Implement a consistent ActionButton approach

3. Other tab screens:
   - Journal tab
   - Contacts tab
   - Follow the same patterns established in Home and Messages

### Phase 4: Settings Screens Refactoring

1. Refactor main Settings screen:
   - Use SectionHeader components for section titles
   - Standardize all settings cards and items
   - Implement consistent spacing and typography

2. Refactor Network Settings screen:
   - Remove custom header implementation
   - Replace custom tabs with TabNavigationLayout
   - Use consistent styling for form elements

3. Other settings screens:
   - Apply the same patterns and components

## Visual Guide for Standardized Components

For reference, here are examples of the standardized components:

### Header (iOS-style)
- Centered title
- Standard back button (when applicable)
- Optional right icon (settings, etc.)

### Card 
- Standard corner radius (10pt)
- Consistent shadow
- Optional header with title and expandable control
- Consistent internal padding

### Section Headers
- ALL CAPS style
- Consistent padding and font size
- Standard text color (iOS secondary text)

### Action Buttons
- Three standard variants (inline, full-width, floating)
- Consistent styling for each variant
- Standard color scheme

## Benefits

- **Improved User Experience**: Consistent UI patterns create a more intuitive app
- **Developer Efficiency**: Reusable components speed up development
- **Easier Maintenance**: Centralized styling reduces duplicate code
- **Better iOS Integration**: Following platform standards improves user comfort
- **Scalability**: New screens can easily maintain consistency with existing screens 
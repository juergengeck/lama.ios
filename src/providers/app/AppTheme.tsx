import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { MD3DarkTheme, MD3LightTheme, Provider as PaperProvider } from 'react-native-paper';
import { useInstance } from './useInstance';
import { Colors } from '@src/constants/Colors';
import { createThemedStyles } from '@src/constants/ThemeStyles';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { SettingStoreApi } from '@refinio/one.core/lib/storage-base-common.js';

interface Model extends BaseModel {
  propertyTree: SettingStoreApi;
}

type ThemeContextType = {
  isDarkMode: boolean;
  toggleTheme: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  theme: ReturnType<typeof createCustomTheme>;
  styles: ReturnType<typeof createThemedStyles>;
};

const defaultTheme = createCustomTheme(false);
const defaultStyles = createThemedStyles(defaultTheme);

const ThemeContext = createContext<ThemeContextType>({
  isDarkMode: false,
  toggleTheme: async () => {},
  isLoading: false,
  error: null,
  theme: defaultTheme,
  styles: defaultStyles,
});

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within an AppThemeProvider');
  }
  return context;
};

interface AppThemeProviderProps {
  children: React.ReactNode;
}

/**
 * Creates a custom theme by merging our color tokens with React Native Paper's theme
 */
function createCustomTheme(isDark: boolean) {
  const baseTheme = isDark ? MD3DarkTheme : MD3LightTheme;
  const colorScheme = isDark ? 'dark' : 'light';
  const colors = Colors[colorScheme];

  return {
    ...baseTheme,
    colors: {
      ...baseTheme.colors,
      primary: colors.primary,
      primaryContainer: colors.primaryContainer,
      onPrimary: colors.onPrimary,
      onPrimaryContainer: colors.onPrimaryContainer,
      secondary: colors.secondary,
      secondaryContainer: colors.secondaryContainer,
      onSecondary: colors.onSecondary,
      onSecondaryContainer: colors.onSecondaryContainer,
      background: colors.background,
      surface: colors.surface,
      surfaceVariant: colors.surfaceVariant,
      onSurface: colors.onSurface,
      onSurfaceVariant: colors.onSurfaceVariant,
      error: colors.error,
      notification: colors.notification,
      // Additional custom colors available through theme.colors
      card: colors.card,
      cardAlt: colors.cardAlt,
      textSecondary: colors.textSecondary,
      textTertiary: colors.textTertiary,
      textInverse: colors.textInverse,
      border: colors.border,
      divider: colors.divider,
      success: colors.success,
      warning: colors.warning,
      info: colors.info,
      scrim: colors.scrim,
      modalBackground: colors.modalBackground,
    },
    roundness: 8,
  };
}

/**
 * App Theme Provider Component
 * 
 * Manages the application's theme state and provides theme context to the app.
 * Handles theme persistence and theme switching.
 * 
 * @component
 */
export function AppThemeProvider({ children }: AppThemeProviderProps) {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState(defaultTheme);
  const [styles, setStyles] = useState(defaultStyles);
  const { instance } = useInstance() as { instance: Model | undefined };

  const updateTheme = useCallback((isDark: boolean) => {
    const newTheme = createCustomTheme(isDark);
    setTheme(newTheme);
    setStyles(createThemedStyles(newTheme));
    setIsDarkMode(isDark);
  }, []);

  /**
   * Loads theme settings from storage
   */
  const loadThemeSettings = useCallback(async () => {
    if (!instance?.propertyTree) {
      console.log('[AppTheme] No propertyTree available');
      return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      // Get the dark mode setting
      console.log('[AppTheme] Loading theme settings...');
      const darkMode = await instance.propertyTree.getValue('darkMode');
      console.log('[AppTheme] Loaded darkMode:', darkMode);
      const isDark = darkMode === 'true';
      updateTheme(isDark);
    } catch (error) {
      console.error('[AppTheme] Failed to load theme settings:', error);
      setError(error instanceof Error ? error.message : 'Failed to load theme settings');
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree, updateTheme]);

  // Load initial theme settings
  useEffect(() => {
    if (instance?.propertyTree) {
      loadThemeSettings();
    }
  }, [instance?.propertyTree, loadThemeSettings]);

  /**
   * Toggles between light and dark mode
   */
  const toggleTheme = useCallback(async () => {
    if (!instance?.propertyTree) {
      console.log('[AppTheme] No propertyTree available for toggle');
      return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      const newDarkMode = !isDarkMode;
      console.log('[AppTheme] Toggling theme to:', newDarkMode);
      
      // Update the theme immediately for better UX
      updateTheme(newDarkMode);
      
      // Save the setting
      console.log('[AppTheme] Saving theme setting...');
      await instance.propertyTree.setValue('darkMode', String(newDarkMode));
      console.log('[AppTheme] Theme setting saved');
    } catch (error) {
      console.error('[AppTheme] Failed to toggle theme:', error);
      // Revert on error
      updateTheme(isDarkMode);
      setError(error instanceof Error ? error.message : 'Failed to toggle theme');
    } finally {
      setIsLoading(false);
    }
  }, [instance?.propertyTree, isDarkMode, updateTheme]);

  const contextValue = {
    isDarkMode,
    toggleTheme,
    isLoading,
    error,
    theme,
    styles,
  };

  return (
    <ThemeContext.Provider value={contextValue}>
      <PaperProvider theme={theme}>
        {children}
      </PaperProvider>
    </ThemeContext.Provider>
  );
}

export default AppThemeProvider; 
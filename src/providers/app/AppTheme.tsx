import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { MD3DarkTheme, MD3LightTheme, Provider as PaperProvider, MD3Theme, adaptNavigationTheme } from 'react-native-paper';
import { useInstance } from './useInstance';
import { Colors } from '@src/constants/Colors';
import { StyleSheet, Platform } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import { useSettings } from './SettingsProvider';

interface SwitchTheme {
  thumbColor?: string | { light: string; dark: string };
  trackColor?: {
    true: string;
    false: string;
  };
  ios_backgroundColor?: string;
}

interface CustomMD3Theme extends MD3Theme {
  switchTheme?: SwitchTheme;
}

interface AppModel extends BaseModel {
  settingsManager: {
    getValue: (key: string) => Promise<any>;
    setValue: (key: string, value: any) => Promise<void>;
  };
}

interface ThemeContextType {
  theme: CustomMD3Theme;
  styles: ReturnType<typeof createStyles>;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

const createStyles = (theme: CustomMD3Theme) => StyleSheet.create({
  screenContainer: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  error: {
    marginHorizontal: 16,
    marginBottom: 16,
    color: theme.colors.error,
  },
  settingsSection: {
    marginBottom: 16,
    marginHorizontal: 16,
    backgroundColor: theme.colors.surface,
    borderRadius: 8,
    overflow: 'hidden',
  },
  settingsSectionTitle: {
    marginHorizontal: 16,
    marginVertical: 8,
    color: theme.colors.primary,
  },
  settingsItem: {
    paddingHorizontal: 16,
  },
  settingsItemLast: {
    borderBottomWidth: 0,
  },
  settingsContent: {
    padding: 16,
    gap: 16,
  },
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  modalContent: {
    backgroundColor: theme.colors.surface,
    padding: 16,
    borderRadius: 8,
    width: '80%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 20,
    marginBottom: 16,
  },
  modalButtonContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 16,
    gap: 8,
  },
  modalButton: {
    minWidth: 64,
  },
  loader: {
    marginRight: 8,
  },
});

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const { darkMode, setDarkMode } = useSettings();

  const darkTheme: CustomMD3Theme = {
    ...MD3DarkTheme,
    colors: {
      ...MD3DarkTheme.colors,
      ...Colors.dark
    },
    isV3: true,
    switchTheme: {
      thumbColor: Platform.select({
        ios: '#FFFFFF',
        default: MD3DarkTheme.colors.primary
      }),
      trackColor: Platform.select({
        ios: {
          true: '#34C759',
          false: 'rgba(120, 120, 128, 0.16)'
        },
        default: {
          true: MD3DarkTheme.colors.primaryContainer,
          false: MD3DarkTheme.colors.surfaceVariant
        }
      }),
      ios_backgroundColor: '#3e3e3e'
    }
  };

  const lightTheme: CustomMD3Theme = {
    ...MD3LightTheme,
    colors: {
      ...MD3LightTheme.colors,
      ...Colors.light
    },
    isV3: true,
    switchTheme: {
      thumbColor: Platform.select({
        ios: '#FFFFFF',
        default: MD3LightTheme.colors.primary
      }),
      trackColor: Platform.select({
        ios: {
          true: '#34C759',
          false: 'rgba(120, 120, 128, 0.16)'
        },
        default: {
          true: MD3LightTheme.colors.primaryContainer,
          false: MD3LightTheme.colors.surfaceVariant
        }
      }),
      ios_backgroundColor: '#e9e9ea'
    }
  };

  const theme = darkMode ? darkTheme : lightTheme;
  const styles = createStyles(theme);

  return (
    <ThemeContext.Provider value={{ theme, styles, toggleTheme: () => setDarkMode(!darkMode) }}>
      <PaperProvider theme={theme}>
        {children}
      </PaperProvider>
    </ThemeContext.Provider>
  );
}

export default AppThemeProvider; 
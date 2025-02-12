import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { MD3DarkTheme, MD3LightTheme, Provider as PaperProvider, MD3Theme } from 'react-native-paper';
import { useInstance } from './useInstance';
import { Colors } from '@src/constants/Colors';
import { StyleSheet } from 'react-native';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import type { SettingStoreApi } from '@refinio/one.core/lib/storage-base-common.js';

interface AppModel extends BaseModel {
  propertyTree: SettingStoreApi;
}

interface ThemeContextType {
  theme: MD3Theme;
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

const createStyles = (theme: MD3Theme) => StyleSheet.create({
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
  const { instance } = useInstance();
  const [isDarkMode, setIsDarkMode] = useState(false);

  useEffect(() => {
    const loadThemePreference = async () => {
      if (!instance?.propertyTree) return;
      try {
        const storedTheme = await instance.propertyTree.getValue('darkMode');
        setIsDarkMode(storedTheme === 'true');
      } catch (error) {
        console.error('Failed to load theme preference:', error);
      }
    };

    loadThemePreference();
  }, [instance?.propertyTree]);

  const toggleTheme = useCallback(async () => {
    if (!instance?.propertyTree) return;
    try {
      const newTheme = !isDarkMode;
      setIsDarkMode(newTheme);
      await instance.propertyTree.setValue('darkMode', String(newTheme));
    } catch (error) {
      console.error('Failed to save theme preference:', error);
    }
  }, [isDarkMode, instance?.propertyTree]);

  const theme = isDarkMode ? {
    ...MD3DarkTheme,
    colors: {
      ...MD3DarkTheme.colors,
      ...Colors.dark,
    },
  } : {
    ...MD3LightTheme,
    colors: {
      ...MD3LightTheme.colors,
      ...Colors.light,
    },
  };

  const styles = createStyles(theme);

  return (
    <ThemeContext.Provider value={{ theme, styles, toggleTheme }}>
      <PaperProvider theme={theme}>
        {children}
      </PaperProvider>
    </ThemeContext.Provider>
  );
}

export default AppThemeProvider; 
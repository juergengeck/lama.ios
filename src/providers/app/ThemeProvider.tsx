import React, { createContext, useContext, useEffect, useState } from 'react';
import { EventRegister } from 'react-native-event-listeners';
import { useInstance } from './useInstance';
import type PropertyTreeStore from '@refinio/one.models/lib/models/SettingsModel.js';
import type { Model as BaseModel } from '@refinio/one.models/lib/models/Model.js';
import { useColorScheme } from 'react-native';

interface Model extends BaseModel {
  settings: PropertyTreeStore;
}

type ThemeContextType = {
  isDarkMode: boolean;
  toggleTheme: () => Promise<void>;
};

const ThemeContext = createContext<ThemeContextType>({
  isDarkMode: false,
  toggleTheme: async () => {},
});

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

interface ThemeProviderProps {
  children: React.ReactNode;
}

export function ThemeProvider({ children }: ThemeProviderProps) {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const { instance } = useInstance() as { instance: Model | undefined };
  const systemColorScheme = useColorScheme();

  useEffect(() => {
    // Load initial theme setting
    const loadTheme = async () => {
      if (!instance?.settings) return;
      try {
        const darkMode = await instance.settings.getValue('darkMode');
        // If no setting is saved, use system preference
        const isDark = darkMode === null ? 
          systemColorScheme === 'dark' : 
          darkMode === true || darkMode === 'true';
        setIsDarkMode(isDark);
        // Emit initial theme to ensure app-wide consistency
        EventRegister.emit('changeTheme', isDark);
      } catch (error) {
        console.error('[ThemeProvider] Failed to load theme setting:', error);
        // Fallback to system preference on error
        const isDark = systemColorScheme === 'dark';
        setIsDarkMode(isDark);
        EventRegister.emit('changeTheme', isDark);
      }
    };
    loadTheme();
  }, [instance?.settings, systemColorScheme]);

  const toggleTheme = async () => {
    if (!instance?.settings) return;
    try {
      const newDarkMode = !isDarkMode;
      // Update state first for immediate feedback
      setIsDarkMode(newDarkMode);
      // Save the setting
      await instance.settings.setValue('darkMode', newDarkMode);
      // Notify the rest of the app
      EventRegister.emit('changeTheme', newDarkMode);
      // Force a re-render of themed components
      EventRegister.emit('themeChanged', newDarkMode);
    } catch (error) {
      // Revert on error
      console.error('[ThemeProvider] Failed to save theme setting:', error);
      setIsDarkMode(isDarkMode);
      EventRegister.emit('changeTheme', isDarkMode);
      EventRegister.emit('themeChanged', isDarkMode);
    }
  };

  return (
    <ThemeContext.Provider value={{ isDarkMode, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export default ThemeProvider; 
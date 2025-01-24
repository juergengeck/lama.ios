import React, { createContext, useContext, useEffect, useState } from 'react';
import { EventRegister } from 'react-native-event-listeners';
import { useInstance } from './useInstance';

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
  const { instance } = useInstance();

  useEffect(() => {
    // Load initial theme setting
    const loadTheme = async () => {
      if (!instance?.settings) return;
      const darkMode = await instance.settings.getValue('darkMode');
      if (typeof darkMode === 'string') {
        setIsDarkMode(darkMode === 'true');
      } else if (typeof darkMode === 'boolean') {
        setIsDarkMode(darkMode);
      }
    };
    loadTheme();

    // Listen for theme changes
    const themeListener = EventRegister.addEventListener('changeTheme', (newDarkMode: boolean) => {
      setIsDarkMode(newDarkMode);
    }) as string; // EventRegister returns a string ID

    return () => {
      EventRegister.removeEventListener(themeListener);
    };
  }, [instance]);

  const toggleTheme = async () => {
    if (!instance?.settings) return;
    const newDarkMode = !isDarkMode;
    await instance.settings.setValue('darkMode', newDarkMode.toString());
    EventRegister.emit('changeTheme', newDarkMode);
  };

  return (
    <ThemeContext.Provider value={{ isDarkMode, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export default ThemeProvider; 
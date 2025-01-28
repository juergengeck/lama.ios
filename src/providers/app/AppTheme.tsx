import React, { useEffect, useState } from 'react';
import { MD3DarkTheme, MD3LightTheme, Provider as PaperProvider } from 'react-native-paper';
import { EventRegister } from 'react-native-event-listeners';
import { useTheme } from './ThemeProvider';

interface AppThemeProviderProps {
  children: React.ReactNode;
}

export function AppThemeProvider({ children }: AppThemeProviderProps) {
  const { isDarkMode } = useTheme();
  const [theme, setTheme] = useState(isDarkMode ? MD3DarkTheme : MD3LightTheme);

  useEffect(() => {
    // Update theme when dark mode changes
    setTheme(isDarkMode ? MD3DarkTheme : MD3LightTheme);

    // Listen for theme changes
    const themeListener = EventRegister.addEventListener('themeChanged', (isDark: boolean) => {
      setTheme(isDark ? MD3DarkTheme : MD3LightTheme);
    }) as string;

    return () => {
      EventRegister.removeEventListener(themeListener);
    };
  }, [isDarkMode]);

  return (
    <PaperProvider theme={theme}>
      {children}
    </PaperProvider>
  );
} 
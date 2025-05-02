/**
 * ScreenLayout Component
 * 
 * Base layout component for all screens in the application.
 * Provides consistent padding, safe areas, and background.
 */

import React from 'react';
import { View, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@src/providers/app/AppTheme';

export interface ScreenLayoutProps {
  /** Content to display inside the layout */
  children: React.ReactNode;
  /** Whether to use padding on the horizontal edges */
  paddingHorizontal?: number;
  /** Whether to use transparent background */
  transparentBackground?: boolean;
  /** SafeAreaView edges to respect */
  safeAreaEdges?: Array<'top' | 'right' | 'bottom' | 'left'>;
}

/**
 * Base layout component for all screens
 */
export function ScreenLayout({
  children,
  paddingHorizontal = 16,
  transparentBackground = false,
  safeAreaEdges = ['bottom'],
}: ScreenLayoutProps) {
  const { theme, styles } = useTheme();

  return (
    <SafeAreaView 
        style={[
        styles.screenContainer,
        { 
          backgroundColor: transparentBackground ? 'transparent' : theme.colors.background,
        }
      ]}
      edges={safeAreaEdges}
                >
      <View style={{ flex: 1, paddingHorizontal }}>
        {children}
    </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});

export default ScreenLayout; 
/**
 * Screen Layout Component
 * 
 * Provides consistent layout for screens with header and navigation controls.
 * Features a collapsible header that shrinks on scroll.
 */

import React from 'react';
import { ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { Text, useTheme } from 'react-native-paper';

interface ScreenLayoutProps {
  title?: string;
  description?: string;
  children: React.ReactNode;
  style?: ViewStyle;
  contentStyle?: ViewStyle;
}

/**
 * Standard screen layout component
 * Provides consistent layout with optional header section
 */
export const ScreenLayout: React.FC<ScreenLayoutProps> = ({
  title,
  description,
  children,
  style,
  contentStyle
}) => {
  const theme = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }, style]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[styles.content, contentStyle]}
        contentInsetAdjustmentBehavior="automatic"
      >
        {(title || description) && (
          <View style={styles.header}>
            {title && (
              <Text variant="headlineMedium" style={styles.title}>
                {title}
              </Text>
            )}
            {description && (
              <Text variant="bodyMedium" style={styles.description}>
                {description}
              </Text>
            )}
          </View>
        )}
        {children}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    padding: 16,
  },
  header: {
    marginBottom: 24,
  },
  title: {
    marginBottom: 8,
  },
  description: {
    opacity: 0.7,
  },
});

export default ScreenLayout; 
/**
 * SectionHeader Component
 * 
 * Provides a consistent header for content sections.
 * Follows iOS design pattern with uppercased text.
 */

import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { useTheme } from '@src/providers/app/AppTheme';

export interface SectionHeaderProps {
  /** Title text to display */
  title: string;
  /** Whether to uppercase the title */
  uppercase?: boolean;
  /** Optional additional styles to apply */
  style?: any;
  /** Optional props to pass to the Text component */
  textProps?: any;
}

/**
 * Section header component for content sections
 */
export function SectionHeader({
  title,
  uppercase = true,
  style,
  textProps,
}: SectionHeaderProps) {
  const { styles: themedStyles } = useTheme();
  
  const displayText = uppercase ? title.toUpperCase() : title;
  
  return (
    <Text 
      style={[themedStyles.settingsSectionTitle, style]}
      {...textProps}
    >
      {displayText}
    </Text>
  );
}

export default SectionHeader; 
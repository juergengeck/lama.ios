/**
 * Card Component
 * 
 * Provides a consistent card container for content sections.
 * Features optional header with expandable functionality.
 */

import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '@src/providers/app/AppTheme';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export interface CardProps {
  /** Content to display inside the card */
  children: React.ReactNode;
  /** Optional title for the card header */
  title?: string;
  /** Whether the card can be expanded/collapsed */
  expandable?: boolean;
  /** Whether the card is currently expanded (only used if expandable=true) */
  expanded?: boolean;
  /** Callback when the expand/collapse button is pressed */
  onToggleExpand?: () => void;
  /** Optional component to display in the top-right corner of the header */
  actionComponent?: React.ReactNode;
  /** Optional styles to apply to the card */
  style?: any;
}

/**
 * Card component for content sections with optional expandable header
 */
export function Card({
  children,
  title,
  expandable = false,
  expanded = true,
  onToggleExpand,
  actionComponent,
  style,
}: CardProps) {
  const { theme, styles: themedStyles } = useTheme();
  
  return (
    <View style={[themedStyles.card, style]}>
      {title && (
        <View style={cardStyles.header}>
          <Text style={[cardStyles.title, { color: theme.colors.onSurface }]}>
            {title}
          </Text>
          
          <View style={cardStyles.headerActions}>
            {actionComponent}
            
            {expandable && (
              <TouchableOpacity
                onPress={onToggleExpand}
                style={cardStyles.expandButton}
                hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
              >
                <MaterialCommunityIcons 
                  name={expanded ? "chevron-up" : "chevron-down"} 
                  size={24} 
                  color={theme.colors.onSurfaceVariant} 
                />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}
      
      {(!expandable || expanded) && (
        <View style={cardStyles.content}>
          {children}
        </View>
      )}
    </View>
  );
}

const cardStyles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  title: {
    fontSize: 17,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  expandButton: {
    padding: 4,
    marginLeft: 8,
  },
  content: {
    padding: 16,
    paddingTop: 0,
  },
});

export default Card; 
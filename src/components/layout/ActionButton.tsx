/**
 * ActionButton Component
 * 
 * Provides a consistent button for primary actions.
 * Supports three variants: 'inline', 'floating', and 'full-width'
 */

import React from 'react';
import { Text, StyleSheet, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@src/providers/app/AppTheme';
import { MaterialCommunityIcons } from '@expo/vector-icons';

export type ActionButtonVariant = 'inline' | 'floating' | 'full-width';

export interface ActionButtonProps {
  /** Label text to display (not used for floating variant) */
  label?: string;
  /** Icon name from MaterialCommunityIcons */
  icon?: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  /** Function to call when button is pressed */
  onPress: () => void;
  /** Button variant */
  variant?: ActionButtonVariant;
  /** Whether the button is disabled */
  disabled?: boolean;
  /** Additional styles to apply to the button */
  style?: any;
  /** Additional styles to apply to the text */
  textStyle?: any;
}

/**
 * Action button component for primary actions
 */
export function ActionButton({
  label,
  icon,
  onPress,
  variant = 'inline',
  disabled = false,
  style,
  textStyle,
}: ActionButtonProps) {
  const { theme } = useTheme();
  
  // Floating action button (FAB)
  if (variant === 'floating') {
    return (
      <TouchableOpacity
        style={[
          styles.floatingButton,
          { backgroundColor: theme.colors.primary },
          disabled && styles.disabled,
          style
        ]}
        onPress={onPress}
        disabled={disabled}
      >
        {icon && (
          <MaterialCommunityIcons 
            name={icon} 
            size={24} 
            color="#FFFFFF" 
          />
        )}
      </TouchableOpacity>
    );
  }
  
  // Full-width button
  if (variant === 'full-width') {
    return (
      <TouchableOpacity
        style={[
          styles.fullWidthButton,
          { backgroundColor: theme.colors.primary },
          disabled && styles.disabled,
          style
        ]}
        onPress={onPress}
        disabled={disabled}
      >
        {icon && (
          <MaterialCommunityIcons 
            name={icon} 
            size={20} 
            color="#FFFFFF" 
            style={styles.fullWidthIcon}
          />
        )}
        <Text style={[styles.fullWidthText, textStyle]}>
          {label}
        </Text>
      </TouchableOpacity>
    );
  }
  
  // Default: inline button
  return (
    <TouchableOpacity
      style={[
        styles.inlineButton,
        disabled && styles.disabled,
        style
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      {icon && (
        <MaterialCommunityIcons 
          name={icon} 
          size={18} 
          color={theme.colors.primary}
          style={styles.inlineIcon} 
        />
      )}
      <Text 
        style={[
          styles.inlineText, 
          { color: theme.colors.primary },
          textStyle
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  // Floating action button styles
  floatingButton: {
    position: 'absolute',
    bottom: 16,
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.27,
    shadowRadius: 4.65,
    zIndex: 1000,
  },
  
  // Full-width button styles
  fullWidthButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 14,
    borderRadius: 8,
    marginHorizontal: 16,
    marginBottom: 16,
  },
  fullWidthText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
  },
  fullWidthIcon: {
    marginRight: 8,
  },
  
  // Inline button styles
  inlineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
  },
  inlineText: {
    fontSize: 17,
    fontWeight: '400',
  },
  inlineIcon: {
    marginRight: 6,
  },
  
  // Disabled state
  disabled: {
    opacity: 0.5,
  },
});

export default ActionButton; 
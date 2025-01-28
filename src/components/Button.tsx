import React from 'react';
import { StyleSheet, TouchableOpacity, Text, View, ActivityIndicator, type StyleProp, type ViewStyle, type TextStyle } from 'react-native';
import { Colors } from '@/constants/Colors';
import { useTheme } from '@/providers/app/ThemeProvider';
import { MaterialCommunityIcons } from '@expo/vector-icons';

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

interface ButtonProps {
  onPress: () => void;
  title: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  loading?: boolean;
  mode?: 'contained' | 'outlined';
  icon?: IconName;
  iconPosition?: 'left' | 'right';
  iconSize?: number;
  iconColor?: string;
  contentContainerStyle?: StyleProp<ViewStyle>;
}

/**
 * A standardized button component that follows our design system.
 * Features:
 * - Contained and outlined variants
 * - Loading state with spinner
 * - Icon support (using MaterialCommunityIcons)
 * - Customizable text and icon styling
 * - Flexible content layout
 */
export function Button({ 
  onPress, 
  title, 
  disabled = false, 
  style,
  textStyle,
  loading = false,
  mode = 'contained',
  icon,
  iconPosition = 'left',
  iconSize = 20,
  iconColor,
  contentContainerStyle
}: ButtonProps) {
  const { isDarkMode } = useTheme();
  const theme = isDarkMode ? 'dark' : 'light';
  const primaryColor = Colors[theme].primary;
  const defaultIconColor = mode === 'contained' ? '#FFFFFF' : primaryColor;

  const buttonStyles = [
    styles.button,
    mode === 'contained' ? { backgroundColor: primaryColor } : { borderColor: primaryColor, borderWidth: 1 },
    disabled && styles.buttonDisabled,
    style
  ];

  const textStyles = [
    styles.buttonText,
    mode === 'outlined' && { color: primaryColor },
    disabled && styles.buttonTextDisabled,
    textStyle
  ];

  const contentStyles = [
    styles.contentContainer,
    iconPosition === 'right' && styles.contentReverse,
    contentContainerStyle
  ];

  const renderIcon = () => {
    if (!icon) return null;
    return (
      <MaterialCommunityIcons
        name={icon}
        size={iconSize}
        color={iconColor || defaultIconColor}
        style={[
          styles.icon,
          iconPosition === 'right' ? styles.iconRight : styles.iconLeft
        ]}
      />
    );
  };

  return (
    <TouchableOpacity
      style={buttonStyles}
      onPress={onPress}
      disabled={disabled || loading}
    >
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator color={mode === 'contained' ? '#FFFFFF' : primaryColor} />
        </View>
      ) : (
        <View style={contentStyles}>
          {iconPosition === 'left' && renderIcon()}
          <Text style={textStyles}>{title}</Text>
          {iconPosition === 'right' && renderIcon()}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    minWidth: 44,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '500',
    textAlign: 'center',
  },
  buttonTextDisabled: {
    opacity: 0.7,
  },
  loadingContainer: {
    minHeight: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentReverse: {
    flexDirection: 'row-reverse',
  },
  icon: {
    opacity: 0.9,
  },
  iconLeft: {
    marginRight: 8,
  },
  iconRight: {
    marginLeft: 8,
  }
});

export default Button; 

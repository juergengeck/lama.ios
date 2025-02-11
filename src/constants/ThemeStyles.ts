import { StyleSheet, Platform } from 'react-native';
import type { MD3Theme } from 'react-native-paper';

/**
 * Creates reusable styles that depend on the theme
 * @param theme The current theme
 * @returns StyleSheet with theme-dependent styles
 */
export function createThemedStyles(theme: MD3Theme) {
  return StyleSheet.create({
    // Layout
    screenContainer: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },

    // Error styles
    error: {
      marginHorizontal: 16,
      marginBottom: 16,
      color: theme.colors.error,
    },

    // Settings styles
    settingsSection: {
      marginBottom: 16,
      marginHorizontal: 16,
      backgroundColor: Platform.select({
        ios: theme.dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 1)',
        default: 'transparent',
      }),
      borderRadius: Platform.select({
        ios: 10,
        default: 0,
      }),
      overflow: 'hidden',
    },
    settingsSectionTitle: {
      paddingHorizontal: 16,
      paddingTop: 16,
      paddingBottom: 8,
      fontSize: 13,
      color: Platform.select({
        ios: theme.dark ? '#858585' : '#858585',
        default: theme.colors.onSurfaceVariant,
      }),
      textTransform: 'uppercase',
    },
    settingsItem: {
      paddingVertical: 8,
      backgroundColor: Platform.select({
        ios: theme.dark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 1)',
        default: 'transparent',
      }),
    },
    settingsItemLast: {
      borderBottomLeftRadius: Platform.select({
        ios: 10,
        default: 0,
      }),
      borderBottomRightRadius: Platform.select({
        ios: 10,
        default: 0,
      }),
    },
    settingsDivider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: Platform.select({
        ios: theme.dark ? 'rgba(60, 60, 67, 0.29)' : 'rgba(60, 60, 67, 0.29)',
        default: theme.colors.outlineVariant,
      }),
      marginLeft: 16,
    },

    // Settings content styles
    settingsContent: {
      padding: 16,
      gap: 16,
      backgroundColor: Platform.select({
        ios: theme.dark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.03)',
        default: 'transparent',
      }),
    },

    // Surface styles
    surfaceContainer: {
      marginHorizontal: 16,
      marginBottom: 8,
    },
    surface: {
      borderRadius: 12,
      overflow: 'hidden',
      backgroundColor: theme.colors.surfaceVariant,
    },

    // Dividers
    divider: {
      backgroundColor: theme.colors.outlineVariant,
    },

    // Loading overlay
    loadingOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(0, 0, 0, 0.1)',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
    },

    // Modal styles
    modalContainer: {
      flex: 1,
      justifyContent: 'center',
      padding: 16,
      backgroundColor: theme.colors.scrim,
    },
    modalContent: {
      borderRadius: 12,
      padding: 24,
      backgroundColor: theme.colors.surface,
    },
    modalTitle: {
      marginBottom: 16,
      textAlign: 'center',
      color: theme.colors.onSurface,
    },
    modalText: {
      marginBottom: 16,
      textAlign: 'center',
      color: theme.colors.onSurface,
    },
    modalActions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      marginTop: 16,
    },
    modalButton: {
      marginLeft: 8,
    },
  });
} 
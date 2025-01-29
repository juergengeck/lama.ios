import React from 'react';
import { View, ScrollView, ActivityIndicator, StyleSheet } from 'react-native';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@src/providers/app/AppTheme';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Platform } from 'react-native';

console.log('[ScreensLayout] Starting to load screens layout');

interface ScreenLayoutProps {
  children: React.ReactNode;
  loading?: boolean;
  scrollable?: boolean;
}

function ScreenLayout({ children, loading = false, scrollable = true }: ScreenLayoutProps) {
  const { theme } = useTheme() || {};
  const Container = scrollable ? ScrollView : View;
  const insets = useSafeAreaInsets();
  
  if (!theme) {
    return null; // Or some loading state
  }
  
  return (
    <View style={[styles.container, { backgroundColor: theme.colors.background }]}>
      <Container 
        style={styles.content}
        contentContainerStyle={[
          styles.contentContainer,
          scrollable && styles.scrollContent,
          { paddingBottom: insets.bottom }
        ]}
      >
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={theme.colors.primary} />
          </View>
        ) : children}
      </Container>
    </View>
  );
}

export default function ScreensLayout() {
    console.log('[ScreensLayout] Rendering screens layout');
    const { t } = useTranslation();
    const { theme } = useTheme() || {};
    const router = useRouter();
    const insets = useSafeAreaInsets();

    // Default theme colors for initial render
    const defaultColors = {
        background: '#000000',
        onBackground: '#ffffff',
        primary: '#0A84FF'
    };

    const colors = theme?.colors || defaultColors;
    
    const defaultHeaderStyle = {
        backgroundColor: colors.background,
    };
    
    const defaultHeaderTitleStyle = {
        fontWeight: '600' as const,
        fontSize: 17,
        color: colors.onBackground,
    };

    return (
        <Stack
            screenOptions={{
                headerShown: false,
                contentStyle: { 
                    backgroundColor: 'transparent' 
                },
            }}
        >
            {/* Welcome & Registration */}
            <Stack.Screen
                name="welcome"
                options={{
                    headerShown: false
                }}
            />

            {/* Profile & Settings */}
            <Stack.Screen
                name="edit-profile"
                options={{
                    title: t('settings.profile.edit'),
                    headerLargeTitle: false,
                    headerShown: true,
                    headerStyle: defaultHeaderStyle,
                    headerTitleStyle: defaultHeaderTitleStyle,
                    headerTintColor: colors.primary,
                }}
            />
            <Stack.Screen
                name="settings"
                options={{
                    title: t('settings.title'),
                    headerLargeTitle: true,
                    presentation: 'card',
                    headerShown: true,
                    headerStyle: theme && {
                        backgroundColor: theme.colors.background,
                    },
                    headerTitleStyle: theme && {
                        fontWeight: '600' as const,
                        fontSize: 17,
                        color: theme.colors.onBackground,
                    },
                    headerLargeTitleStyle: theme && {
                        fontWeight: '700' as const,
                        fontSize: 34,
                        color: theme.colors.onBackground,
                    },
                    headerTintColor: theme?.colors.primary,
                }}
            />
            <Stack.Screen
                name="language-selection"
                options={{
                    title: t('settings.language.title'),
                    headerLargeTitle: false,
                    headerShown: true,
                    headerStyle: theme && {
                        backgroundColor: theme.colors.background,
                    },
                    headerTitleStyle: theme && {
                        fontWeight: '600' as const,
                        fontSize: 17,
                        color: theme.colors.onBackground,
                    },
                    headerTintColor: theme?.colors.primary,
                }}
            />
            <Stack.Screen
                name="data-management"
                options={{
                    headerTitle: 'Data Management'
                }}
            />

            {/* Information */}
            <Stack.Screen
                name="about"
                options={{
                    headerTitle: 'About',
                    presentation: 'modal',
                    headerShown: true,
                    headerStyle: defaultHeaderStyle,
                    headerTitleStyle: defaultHeaderTitleStyle,
                    headerTintColor: colors.primary,
                    contentStyle: {
                        backgroundColor: colors.background
                    }
                }}
            />
            <Stack.Screen
                name="consent"
                options={{
                    headerTitle: 'Consent',
                    presentation: 'modal',
                    headerShown: true,
                    headerStyle: defaultHeaderStyle,
                    headerTitleStyle: defaultHeaderTitleStyle,
                    headerTintColor: colors.primary,
                    contentStyle: {
                        backgroundColor: colors.background
                    }
                }}
            />

            {/* Features */}
            <Stack.Screen
                name="health"
                options={{
                    headerTitle: 'Health',
                    headerShown: true,
                    headerStyle: defaultHeaderStyle,
                    headerTitleStyle: defaultHeaderTitleStyle,
                    headerTintColor: colors.primary,
                }}
            />
            <Stack.Screen
                name="tasks"
                options={{
                    headerTitle: 'Tasks',
                    headerShown: true,
                    headerStyle: defaultHeaderStyle,
                    headerTitleStyle: defaultHeaderTitleStyle,
                    headerTintColor: colors.primary,
                }}
            />
            <Stack.Screen
                name="inquiries-and-studies"
                options={{
                    headerTitle: 'Studies',
                    headerShown: true,
                    headerStyle: defaultHeaderStyle,
                    headerTitleStyle: defaultHeaderTitleStyle,
                    headerTintColor: colors.primary,
                }}
            />

            {/* Chat */}
            <Stack.Screen
                name="chat/new"
                options={{
                    headerTitle: 'New Chat',
                    headerShown: true,
                    headerStyle: defaultHeaderStyle,
                    headerTitleStyle: defaultHeaderTitleStyle,
                    headerTintColor: colors.primary,
                }}
            />
        </Stack>
    );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
}); 
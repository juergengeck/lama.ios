import React from 'react';
import { Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme } from 'react-native-paper';

console.log('[ScreensLayout] Rendering screens layout');

export default function ScreensLayout() {
    const { t } = useTranslation('settings');
    const theme = useTheme();
    
    return (
        <Stack
            screenOptions={{
                headerStyle: {
                    backgroundColor: theme.colors.background,
                },
                headerLargeTitle: true,
                headerLargeTitleShadowVisible: false,
                headerBackVisible: true,
                contentStyle: {
                    backgroundColor: theme.colors.background,
                    paddingTop: 16,
                },
            }}
        >
            <Stack.Screen
                name="settings"
                options={{
                    headerTitle: t('settings.title'),
                }}
            />

            <Stack.Screen
                name="edit-profile"
                options={{
                    headerTitle: t('profile.edit'),
                    headerLargeTitle: false,
                }}
            />

            <Stack.Screen
                name="language-selection"
                options={{
                    headerTitle: t('language.title'),
                    headerLargeTitle: false,
                }}
            />

            <Stack.Screen
                name="data-management"
                options={{
                    headerTitle: t('dataManagement.title'),
                    headerLargeTitle: false,
                }}
            />

            <Stack.Screen
                name="about"
                options={{
                    headerTitle: t('about.title'),
                    headerLargeTitle: false,
                }}
            />

            <Stack.Screen
                name="consent"
                options={{
                    headerTitle: t('consent.title'),
                    headerLargeTitle: false,
                }}
            />
        </Stack>
    );
} 
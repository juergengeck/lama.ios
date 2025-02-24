import React from 'react';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme, IconButton } from 'react-native-paper';
import { View, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

console.log('[ScreensLayout] Rendering screens layout');

export default function ScreensLayout() {
    const { t } = useTranslation('settings');
    const theme = useTheme();
    const router = useRouter();
    const insets = useSafeAreaInsets();
    
    return (
        <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: theme.colors.background }}>
            <Stack
                screenOptions={{
                    headerStyle: {
                        backgroundColor: theme.colors.background,
                    },
                    headerTitleStyle: {
                        color: theme.colors.onBackground,
                    },
                    headerLargeTitle: true,
                    headerLargeTitleStyle: {
                        color: theme.colors.onBackground,
                    },
                    headerLargeTitleShadowVisible: false,
                    headerBackVisible: false,
                    contentStyle: {
                        backgroundColor: theme.colors.background,
                    },
                    gestureEnabled: true,
                    animation: 'slide_from_right',
                }}
            >
                <Stack.Screen
                    name="settings"
                    options={{
                        headerTitle: t('title'),
                        headerRight: () => (
                            <IconButton
                                icon="home"
                                onPress={() => router.push('/(tabs)/')}
                                size={24}
                                style={{ margin: 0, marginRight: -8 }}
                            />
                        ),
                    }}
                />
                <Stack.Screen
                    name="llm-settings"
                    options={{
                        headerTitle: t('llm.title'),
                        headerLeft: () => (
                            <IconButton
                                icon="chevron-left"
                                onPress={() => router.back()}
                                size={24}
                                style={{ margin: 0 }}
                            />
                        ),
                        headerRight: () => (
                            <IconButton
                                icon="home"
                                onPress={() => router.push('/(tabs)/')}
                                size={24}
                                style={{ margin: 0, marginRight: -8 }}
                            />
                        ),
                    }}
                />
                <Stack.Screen
                    name="device-settings"
                    options={{
                        headerTitle: t('devices.title'),
                        headerLeft: () => (
                            <IconButton
                                icon="chevron-left"
                                onPress={() => router.back()}
                                size={24}
                                style={{ margin: 0 }}
                            />
                        ),
                        headerRight: () => (
                            <IconButton
                                icon="home"
                                onPress={() => router.push('/(tabs)/')}
                                size={24}
                                style={{ margin: 0, marginRight: -8 }}
                            />
                        ),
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

                <Stack.Screen
                    name="calendar"
                    options={{
                        headerTitle: t('calendar:title'),
                        headerLargeTitle: false,
                        headerRight: () => (
                            <View style={{ flexDirection: 'row' }}>
                                <IconButton
                                    icon="home"
                                    onPress={() => router.push('/(tabs)/')}
                                    size={24}
                                    style={{ margin: 0, marginRight: 8 }}
                                />
                                <IconButton
                                    icon="notebook"
                                    onPress={() => router.push('/(tabs)/journal')}
                                    size={24}
                                    style={{ margin: 0, marginRight: -8 }}
                                />
                            </View>
                        ),
                    }}
                />
            </Stack>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
}); 
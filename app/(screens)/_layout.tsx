import React from 'react';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme, IconButton } from 'react-native-paper';
import { View } from 'react-native';

console.log('[ScreensLayout] Rendering screens layout');

export default function ScreensLayout() {
    const { t } = useTranslation();
    const theme = useTheme();
    const router = useRouter();
    
    return (
        <Stack
            screenOptions={{
                headerStyle: {
                    backgroundColor: theme.colors.background,
                },
                headerLargeTitle: true,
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
                    headerTitle: t('settings:settings.title'),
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
                    headerTitle: t('settings:profile.edit'),
                    headerLargeTitle: false,
                }}
            />

            <Stack.Screen
                name="language-selection"
                options={{
                    headerTitle: t('settings:language.title'),
                    headerLargeTitle: false,
                }}
            />

            <Stack.Screen
                name="data-management"
                options={{
                    headerTitle: t('settings:dataManagement.title'),
                    headerLargeTitle: false,
                }}
            />

            <Stack.Screen
                name="about"
                options={{
                    headerTitle: t('settings:about.title'),
                    headerLargeTitle: false,
                }}
            />

            <Stack.Screen
                name="consent"
                options={{
                    headerTitle: t('settings:consent.title'),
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
            
            {/* Contact screens */}
            <Stack.Screen
                name="contacts/add-contact"
                options={{
                    headerTitle: t('contacts:add_contact.title'),
                    headerLargeTitle: false,
                    headerLeft: () => (
                        <IconButton
                            icon="arrow-left"
                            onPress={() => router.back()}
                            size={24}
                            style={{ margin: 0 }}
                        />
                    ),
                }}
            />

            <Stack.Screen
                name="contacts/share-contact"
                options={{
                    headerTitle: t('contacts:share_contact.title'),
                    headerLargeTitle: false,
                    headerLeft: () => (
                        <IconButton
                            icon="arrow-left"
                            onPress={() => router.back()}
                            size={24}
                            style={{ margin: 0 }}
                        />
                    ),
                }}
            />

            <Stack.Screen
                name="contacts/invite"
                options={{
                    headerTitle: t('contacts:invite.title', { defaultValue: 'Invite' }),
                    headerLargeTitle: false,
                    headerLeft: () => (
                        <IconButton
                            icon="arrow-left"
                            onPress={() => router.back()}
                            size={24}
                            style={{ margin: 0 }}
                        />
                    ),
                }}
            />
            
            <Stack.Screen
                name="contacts/[id]"
                options={{
                    headerLargeTitle: false,
                    headerLeft: () => (
                        <IconButton
                            icon="arrow-left"
                            onPress={() => router.back()}
                            size={24}
                            style={{ margin: 0 }}
                        />
                    ),
                }}
            />
            
            <Stack.Screen
                name="udp-diagnostic"
                options={{
                    headerTitle: "ESP32 UDP Diagnostics",
                    headerLargeTitle: false,
                    animation: 'slide_from_bottom',
                    headerLeft: () => (
                        <IconButton
                            icon="arrow-left"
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
            
            {/* Topic screens */}
            <Stack.Screen
                name="topics/new"
                options={{
                    headerTitle: t('topics:new', { defaultValue: 'New Topic' }),
                    headerLargeTitle: false,
                    headerLeft: () => (
                        <IconButton
                            icon="arrow-left"
                            onPress={() => router.back()}
                            size={24}
                            style={{ margin: 0 }}
                        />
                    ),
                }}
            />
        </Stack>
    );
} 
import React from 'react';
import { Stack, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useTheme as usePaperTheme, IconButton } from 'react-native-paper';
import { View, Platform } from 'react-native';
import { useTheme } from '@src/providers/app/AppTheme';

console.log('[ScreensLayout] Rendering screens layout');

export default function ScreensLayout() {
    const { t } = useTranslation();
    const paperTheme = usePaperTheme();
    const { theme } = useTheme();
    const router = useRouter();
    
    // Standard header left back button (better than the default)
    const BackButton = () => (
        <IconButton
            icon="chevron-left"
            size={24}
            iconColor={paperTheme.colors.primary}
            onPress={() => router.back()}
            style={{ marginLeft: -8 }}
        />
    );
    
    // Standard home button for the header right
    const HomeButton = () => (
        <IconButton
            icon="home"
            size={24}
            iconColor={paperTheme.colors.primary}
            onPress={() => router.push('/(tabs)/')}
            style={{ marginRight: 4 }}
        />
    );
    
    return (
        <Stack
            screenOptions={{
                // Standardized header styling
                headerStyle: {
                    backgroundColor: Platform.OS === 'ios' ? 
                        (paperTheme.dark ? 'rgba(0,0,0,0.85)' : '#FFFFFF') : 
                        paperTheme.colors.surface,
                },
                headerTitleStyle: {
                    fontWeight: '600',
                    fontSize: 17,
                },
                headerTintColor: paperTheme.colors.onSurface,
                headerShadowVisible: false, // No shadow for iOS style
                headerLeft: () => <BackButton />,
                
                // iOS-specific back settings
                headerBackVisible: false, // We're using our custom back button
                headerBackTitle: 'Back',
                
                // Content area styling
                contentStyle: {
                    backgroundColor: theme.colors.background,
                },
                
                // Animation and gesture settings
                gestureEnabled: true,
                animation: 'slide_from_right',
            }}
        >
            <Stack.Screen
                name="settings"
                options={{
                    headerShown: true, // Show header, but customize in the settings screen itself
                    title: t('settings:title', { defaultValue: 'Settings' }),
                    headerRight: () => <HomeButton />
                }}
            />

            <Stack.Screen
                name="edit-profile"
                options={{
                    headerTitle: t('settings:profile.edit'),
                }}
            />

            <Stack.Screen
                name="language-selection"
                options={{
                    headerTitle: t('settings:language.title'),
                }}
            />

            <Stack.Screen
                name="data-management"
                options={{
                    headerTitle: t('settings:dataManagement.title'),
                }}
            />

            <Stack.Screen
                name="about"
                options={{
                    headerTitle: t('settings:about.title'),
                }}
            />

            <Stack.Screen
                name="consent"
                options={{
                    headerTitle: t('settings:consent.title'),
                }}
            />

            <Stack.Screen
                name="calendar"
                options={{
                    headerTitle: t('calendar:title'),
                    headerRight: () => (
                        <View style={{ flexDirection: 'row' }}>
                            <IconButton
                                icon="home"
                                size={24}
                                iconColor={paperTheme.colors.primary}
                                onPress={() => router.push('/(tabs)/')}
                                style={{ marginRight: 8 }}
                            />
                            <IconButton
                                icon="notebook"
                                size={24}
                                iconColor={paperTheme.colors.primary}
                                onPress={() => router.push('/(tabs)/journal')}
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
                }}
            />

            <Stack.Screen
                name="contacts/share-contact"
                options={{
                    headerTitle: t('contacts:share_contact.title'),
                }}
            />

            <Stack.Screen
                name="contacts/invite"
                options={{
                    headerTitle: t('contacts:invite.title', { defaultValue: 'Invite' }),
                }}
            />
            
            <Stack.Screen
                name="contacts/[id]"
                options={{
                    // Dynamic title set in the screen itself
                }}
            />
            
            <Stack.Screen
                name="network-settings"
                options={{
                    headerTitle: t('settings:network.title', { defaultValue: 'Network Settings' }),
                }}
            />
            
            <Stack.Screen
                name="ai-settings"
                options={{
                    headerTitle: t('settings:ai.title', { defaultValue: 'AI Settings' }),
                }}
            />
            
            <Stack.Screen
                name="udp-diagnostic"
                options={{
                    headerTitle: "ESP32 UDP Diagnostics",
                    animation: 'slide_from_bottom',
                    headerRight: () => <HomeButton />,
                }}
            />
            
            {/* Topic screens */}
            <Stack.Screen
                name="topics/new"
                options={{
                    headerTitle: t('topics:new', { defaultValue: 'New Topic' }),
                }}
            />
            
            <Stack.Screen
                name="topics/[id]"
                options={{
                    // Dynamic title set in the screen itself
                }}
            />
        </Stack>
    );
} 
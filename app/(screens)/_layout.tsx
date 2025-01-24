import { Stack } from 'expo-router';

console.log('[ScreensLayout] Starting to load screens layout');

export default function ScreensLayout() {
    console.log('[ScreensLayout] Rendering screens layout');
    return (
        <Stack screenOptions={{
            headerShown: true,
            headerLargeTitle: true,
        }}>
            {/* Welcome & Registration */}
            <Stack.Screen
                name="welcome.page"
                options={{
                    headerShown: false
                }}
            />

            {/* Profile & Settings */}
            <Stack.Screen
                name="edit-profile.page"
                options={{
                    headerTitle: 'Edit Profile',
                    presentation: 'modal'
                }}
            />
            <Stack.Screen
                name="settings.page"
                options={{
                    headerTitle: 'Settings',
                    headerLargeTitle: true
                }}
            />
            <Stack.Screen
                name="data-management.page"
                options={{
                    headerTitle: 'Data Management',
                    headerLargeTitle: true
                }}
            />

            {/* Information */}
            <Stack.Screen
                name="about.page"
                options={{
                    headerTitle: 'About',
                    presentation: 'modal'
                }}
            />
            <Stack.Screen
                name="consent.page"
                options={{
                    headerTitle: 'Consent',
                    presentation: 'modal'
                }}
            />

            {/* Features */}
            <Stack.Screen
                name="questionnaire/[id].page"
                options={{
                    headerTitle: 'Questionnaire'
                }}
            />
            <Stack.Screen
                name="thread.page"
                options={{
                    headerTitle: 'Thread'
                }}
            />
            <Stack.Screen
                name="invite.page"
                options={{
                    headerTitle: 'Invite'
                }}
            />

            {/* Modals */}
            <Stack.Screen
                name="click-tracker.page"
                options={{
                    headerTitle: 'Click Tracker',
                    presentation: 'modal'
                }}
            />
        </Stack>
    );
} 
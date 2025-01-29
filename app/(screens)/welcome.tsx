import type {ReactElement} from 'react';
import {Image, View} from 'react-native';
import {useEffect} from 'react';
import {ensurePlatformLoaded} from '@refinio/one.core/lib/system/platform';
import { router } from 'expo-router';
import { ActivityIndicator } from 'react-native-paper';
import { useTheme } from '@src/providers/app/AppTheme';

const headerImage = require('../../src/assets/images/lama.one.png');

export default function WelcomePage(): ReactElement {
    const { theme } = useTheme();

    useEffect(() => {
        async function init() {
            try {
                await ensurePlatformLoaded();
                // After platform is loaded, redirect to login
                router.replace('/(auth)/login');
            } catch (err) {
                console.error('[WelcomePage] Platform initialization failed:', err);
                // Even if platform fails, we should still redirect to avoid being stuck
                router.replace('/(auth)/login');
            }
        }
        init();
    }, []);

    return (
        <View style={{ 
            flex: 1, 
            backgroundColor: theme.colors.background,
            justifyContent: 'center',
            alignItems: 'center'
        }}>
            <Image 
                source={headerImage} 
                style={{ 
                    width: 240, 
                    height: 240, 
                    resizeMode: 'contain',
                    marginBottom: 32 
                }}
            />
            <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
    );
} 
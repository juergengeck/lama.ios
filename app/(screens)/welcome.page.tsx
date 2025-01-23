import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {Image, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator} from 'react-native';
import {useEffect, useState} from 'react';
import {ensurePlatformLoaded} from '@refinio/one.core/lib/system/platform';

const headerImage = require('../../src/assets/images/lama.one.png');
const footerImage = require('../../src/assets/images/lama.one.png');

const styles = StyleSheet.create({
    container: {
        flex: 1,
    },
    headerContainer: {
        alignItems: 'center',
    },
    headerImage: {
        width: '100%',
        height: 200,
    },
    title: {
        fontSize: 24,
        fontWeight: 'bold',
        textAlign: 'center',
        margin: 20,
    },
    contentContainer: {
        padding: 20,
    },
    contentText: {
        fontSize: 18,
        marginBottom: 10,
        textAlign: 'center',
    },
    contentTextSecondary: {
        fontSize: 16,
        marginBottom: 10,
        textAlign: 'center',
        color: '#666',
    },
    buttonContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 10,
    },
    button: {
        backgroundColor: '#1976d2',
        paddingVertical: 12,
        paddingHorizontal: 24,
        borderRadius: 4,
        minWidth: 100,
        alignItems: 'center',
    },
    buttonText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '500',
    },
    footerContainer: {
        marginTop: 'auto',
        alignItems: 'center',
    },
    footerImage: {
        width: '100%',
        height: 200,
    },
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
    },
});

export default function WelcomePage(): ReactElement {
    const {t} = useTranslation();
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        async function init() {
            try {
                await ensurePlatformLoaded();
            } catch (err) {
                console.error('[WelcomePage] Platform initialization failed:', err);
            } finally {
                setIsLoading(false);
            }
        }
        init();
    }, []);

    function goToLogin(): void {
        router.push('/(auth)/login');
    }

    function goToRegister(): void {
        router.push('/(auth)/signup');
    }

    if (isLoading) {
        return (
            <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#1976d2" />
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <View style={styles.headerContainer}>
                <Image 
                    source={headerImage} 
                    style={styles.headerImage}
                    resizeMode="contain"
                />
            </View>

            <Text style={styles.title}>
                {t('registration.title')}
            </Text>

            <View style={styles.contentContainer}>
                <Text style={styles.contentText}>
                    {t('registration.subtitle')}
                </Text>
                <Text style={styles.contentTextSecondary}>
                    {t('registration.alreadyRegistered')}
                </Text>
            </View>

            <View style={styles.buttonContainer}>
                <TouchableOpacity style={styles.button} onPress={goToLogin}>
                    <Text style={styles.buttonText}>
                        {t('buttons.common.login')}
                    </Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.button} onPress={goToRegister}>
                    <Text style={styles.buttonText}>
                        {t('buttons.common.register')}
                    </Text>
                </TouchableOpacity>
            </View>

            <View style={styles.footerContainer}>
                <Image 
                    source={footerImage}
                    style={styles.footerImage}
                    resizeMode="contain"
                />
            </View>
        </View>
    );
} 
import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {Image, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator} from 'react-native';
import {useEffect, useState} from 'react';
import {ensurePlatformLoaded} from '@refinio/one.core/lib/system/platform';

const headerImage = require('../../src/assets/images/lama.one.png');

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#ffffff',
        padding: 20
    },
    topSpace: {
        flex: 1
    },
    headerContainer: {
        alignItems: 'center'
    },
    headerImage: {
        width: 340,
        height: 340,
        resizeMode: 'contain'
    },
    bottomContent: {
        flex: 1,
        justifyContent: 'flex-end'
    },
    contentContainer: {
        alignItems: 'center',
        paddingHorizontal: 20
    },
    contentText: {
        fontSize: 18,
        marginBottom: 10,
        textAlign: 'center',
        color: '#333333'
    },
    contentTextSecondary: {
        fontSize: 16,
        marginBottom: 20,
        textAlign: 'center',
        color: '#666666'
    },
    buttonContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 20,
        marginBottom: 20
    },
    button: {
        backgroundColor: '#1976d2',
        paddingVertical: 15,
        paddingHorizontal: 30,
        borderRadius: 8,
        minWidth: 120,
        elevation: 3,
        shadowColor: '#000',
        shadowOffset: {
            width: 0,
            height: 2
        },
        shadowOpacity: 0.25,
        shadowRadius: 3.84
    },
    buttonText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '600',
        textAlign: 'center'
    },
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center'
    }
});

export default function WelcomePage(): ReactElement {
    const {t} = useTranslation('registration');
    const {t: tButtons} = useTranslation('buttons');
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
            <View style={styles.topSpace} />
            <View style={styles.headerContainer}>
                <Image 
                    source={headerImage} 
                    style={styles.headerImage}
                />
            </View>
            <View style={styles.bottomContent}>
                <View style={styles.contentContainer}>
                    <Text style={styles.contentText}>
                        {t('subtitle')}
                    </Text>
                    <Text style={styles.contentTextSecondary}>
                        {t('alreadyRegistered')}
                    </Text>

                    <View style={styles.buttonContainer}>
                        <TouchableOpacity style={styles.button} onPress={goToLogin}>
                            <Text style={styles.buttonText}>
                                {tButtons('common.login')}
                            </Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.button} onPress={goToRegister}>
                            <Text style={styles.buttonText}>
                                {tButtons('common.register')}
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>
            </View>
        </View>
    );
} 
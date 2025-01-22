import React, {useState} from 'react';
import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {StyleSheet, View, Text, TouchableOpacity, ActivityIndicator} from 'react-native';

import StageIndicator from '@src/components/stageIndicator/StagesIndicator';
import {useNotificationContext, NOTIFICATION} from '@src/components/notification/SnackbarNotification';
import {useRegistration} from './_layout';

const styles = StyleSheet.create({
    container: {
        flex: 1,
        padding: 20,
    },
    header: {
        alignItems: 'center',
        marginBottom: 20,
    },
    contentContainer: {
        flex: 1,
        maxWidth: 600,
        alignSelf: 'center',
        width: '100%',
    },
    content: {
        marginVertical: 20,
    },
    title: {
        fontSize: 24,
        fontWeight: 'bold',
        textAlign: 'center',
        marginBottom: 16,
    },
    info: {
        fontSize: 16,
        textAlign: 'center',
        marginBottom: 16,
    },
    email: {
        fontSize: 18,
        fontWeight: '500',
        textAlign: 'center',
        color: '#1976d2',
    },
    buttonContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 10,
        marginTop: 'auto',
        paddingBottom: 20,
    },
    button: {
        backgroundColor: '#1976d2',
        paddingVertical: 12,
        paddingHorizontal: 24,
        borderRadius: 4,
        minWidth: 100,
        alignItems: 'center',
    },
    buttonDisabled: {
        backgroundColor: '#bdbdbd',
    },
    buttonText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '500',
    },
    buttonProgress: {
        marginLeft: 8,
    },
});

export default function RegisterEnd(): ReactElement {
    const {t} = useTranslation();
    const {setNotificationMessage, setNotificationType} = useNotificationContext();
    const {email} = useRegistration();
    const [isSubmitting, setIsSubmitting] = useState(false);

    const handleStart = async () => {
        if (isSubmitting) return;

        setIsSubmitting(true);
        try {
            router.push('/');
        } catch (error) {
            console.error('Failed to complete registration:', error);
            setNotificationMessage('digionko_registration.register.end.error.failed');
            setNotificationType(NOTIFICATION.Error);
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleBack = () => {
        router.back();
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <StageIndicator stage={6} max={6} />
            </View>

            <View style={styles.contentContainer}>
                <Text style={styles.title}>
                    {t('digionko_registration.register.end.header')}
                </Text>

                <View style={styles.content}>
                    <Text style={styles.info}>
                        {t('digionko_registration.register.end.info')}
                    </Text>
                    <Text style={styles.email}>
                        {email}
                    </Text>
                </View>

                <View style={styles.buttonContainer}>
                    <TouchableOpacity
                        style={[styles.button, isSubmitting && styles.buttonDisabled]}
                        onPress={handleStart}
                        disabled={isSubmitting}
                    >
                        <Text style={styles.buttonText}>
                            {t('start')}
                        </Text>
                        {isSubmitting && (
                            <ActivityIndicator 
                                size="small" 
                                color="#FFFFFF"
                                style={styles.buttonProgress} 
                            />
                        )}
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={[styles.button, isSubmitting && styles.buttonDisabled]}
                        onPress={handleBack}
                        disabled={isSubmitting}
                    >
                        <Text style={styles.buttonText}>
                            {t('back')}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );
} 
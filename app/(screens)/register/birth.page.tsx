import React, {useState} from 'react';
import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {StyleSheet, View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform} from 'react-native';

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
    field: {
        marginBottom: 20,
    },
    fieldLabel: {
        marginBottom: 8,
        fontSize: 16,
        fontWeight: '500',
    },
    input: {
        width: '100%',
        height: 48,
        borderWidth: 1,
        borderColor: '#ccc',
        borderRadius: 4,
        paddingHorizontal: 12,
        fontSize: 16,
    },
    inputError: {
        borderColor: '#d32f2f',
    },
    errorText: {
        color: '#d32f2f',
        fontSize: 12,
        marginTop: 4,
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
});

export default function RegisterBirth(): ReactElement {
    const {t} = useTranslation();
    const {setNotificationMessage, setNotificationType} = useNotificationContext();
    const {setBirthYear} = useRegistration();
    const [birthYear, setBirthYearLocal] = useState('');
    const [error, setError] = useState('');

    const handleBirthYearChange = (text: string) => {
        // Only allow numbers
        const numericValue = text.replace(/[^0-9]/g, '');
        setBirthYearLocal(numericValue);
        setError('');
    };

    const handleNext = () => {
        const year = parseInt(birthYear, 10);
        const currentYear = new Date().getFullYear();

        if (!birthYear) {
            setError(t('digionko_registration.register.birth.error.required'));
            return;
        }

        if (isNaN(year) || year < 1900 || year > currentYear) {
            setError(t('digionko_registration.register.birth.error.invalid'));
            return;
        }

        try {
            setBirthYear(year);
            router.push('/(screens)/register/terms.page');
        } catch (error) {
            console.error('Failed to set birth year:', error);
            setNotificationMessage('digionko_registration.register.birth.error.failed');
            setNotificationType(NOTIFICATION.Error);
        }
    };

    const handleBack = () => {
        router.back();
    };

    return (
        <KeyboardAvoidingView
            style={styles.container}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <View style={styles.header}>
                <StageIndicator stage={2} max={6} />
            </View>

            <View style={styles.contentContainer}>
                <Text style={styles.title}>
                    {t('digionko_registration.register.header')}
                </Text>

                <View style={styles.content}>
                    <View style={styles.field}>
                        <Text style={styles.fieldLabel}>
                            {t('digionko_registration.register.birth.birthYear')}
                        </Text>
                        <TextInput
                            style={[styles.input, error && styles.inputError]}
                            value={birthYear}
                            onChangeText={handleBirthYearChange}
                            placeholder={t('digionko_registration.register.birth.placeholder')}
                            keyboardType="numeric"
                            maxLength={4}
                        />
                        {error && (
                            <Text style={styles.errorText}>{error}</Text>
                        )}
                    </View>
                </View>

                <View style={styles.buttonContainer}>
                    <TouchableOpacity
                        style={styles.button}
                        onPress={handleNext}
                    >
                        <Text style={styles.buttonText}>
                            {t('next')}
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.button}
                        onPress={handleBack}
                    >
                        <Text style={styles.buttonText}>
                            {t('back')}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        </KeyboardAvoidingView>
    );
} 
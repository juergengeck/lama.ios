import React, {useState} from 'react';
import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {StyleSheet, View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator} from 'react-native';

import StageIndicator from '@src/components/stageIndicator/StagesIndicator';
import {useNotificationContext, NOTIFICATION} from '@src/components/notification/SnackbarNotification';
import {useRegistration} from './_layout';

const emailValidationRegex: RegExp =
    /^(?=.{1,254}$)(?=.{1,64}@)[-!#$%&'*+/0-9=?A-Z^_`a-z{|}~]+(\.[-!#$%&'*+/0-9=?A-Z^_`a-z{|}~]+)*@[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;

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

export default function RegisterAccount(): ReactElement {
    const {t} = useTranslation();
    const {setNotificationMessage, setNotificationType} = useNotificationContext();
    const {setEmail} = useRegistration();
    const [email, setEmailLocal] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState('');

    const handleEmailChange = (text: string) => {
        setEmailLocal(text);
        setError('');
    };

    const handleNext = async () => {
        if (isSubmitting) return;

        const trimmedEmail = email.trim();

        if (!trimmedEmail) {
            setError(t('digionko_registration.register.account.error.required'));
            return;
        }

        if (!emailValidationRegex.test(trimmedEmail)) {
            setError(t('digionko_registration.register.account.error.invalid'));
            return;
        }

        setIsSubmitting(true);
        try {
            setEmail(trimmedEmail);
            router.push('/(screens)/register/password.page');
        } catch (error) {
            console.error('Failed to set email:', error);
            setNotificationMessage('digionko_registration.register.account.error.failed');
            setNotificationType(NOTIFICATION.Error);
        } finally {
            setIsSubmitting(false);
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
                <StageIndicator stage={4} max={6} />
            </View>

            <View style={styles.contentContainer}>
                <Text style={styles.title}>
                    {t('digionko_registration.register.header')}
                </Text>

                <View style={styles.content}>
                    <View style={styles.field}>
                        <Text style={styles.fieldLabel}>
                            {t('digionko_registration.register.account.email')}
                        </Text>
                        <TextInput
                            style={[styles.input, error && styles.inputError]}
                            value={email}
                            onChangeText={handleEmailChange}
                            placeholder={t('digionko_registration.register.account.placeholder')}
                            keyboardType="email-address"
                            autoCapitalize="none"
                            autoComplete="email"
                            autoCorrect={false}
                        />
                        {error && (
                            <Text style={styles.errorText}>{error}</Text>
                        )}
                    </View>
                </View>

                <View style={styles.buttonContainer}>
                    <TouchableOpacity
                        style={[styles.button, isSubmitting && styles.buttonDisabled]}
                        onPress={handleNext}
                        disabled={isSubmitting}
                    >
                        <Text style={styles.buttonText}>
                            {t('next')}
                        </Text>
                        {isSubmitting && (
                            <ActivityIndicator
                                size="small"
                                color="#ffffff"
                                style={{position: 'absolute'}}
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
        </KeyboardAvoidingView>
    );
} 
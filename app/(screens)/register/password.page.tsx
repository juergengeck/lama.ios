import React, {useState} from 'react';
import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {StyleSheet, View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import StageIndicator from '@src/components/stageIndicator/StagesIndicator';
import {useNotificationContext, NOTIFICATION} from '@src/components/notification/SnackbarNotification';
import {useRegistration} from './_layout';

const minPasswordLength = 4;
const maxPasswordLength = 32;

function translateWithParams(t: (key: string) => string, key: string, params: Record<string, number>): string {
    const translation = t(key);
    return Object.entries(params).reduce((str, [key, value]) => {
        return str.replace(new RegExp(`{{${key}}}`, 'g'), value.toString());
    }, translation);
}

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
    passwordInfo: {
        fontSize: 14,
        color: '#666666',
        marginTop: 8,
    },
    passwordVisibility: {
        position: 'absolute',
        right: 12,
        top: 12,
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

export default function RegisterPassword(): ReactElement {
    const {t} = useTranslation();
    const {setNotificationMessage, setNotificationType} = useNotificationContext();
    const {setPassword} = useRegistration();
    const [password, setPasswordLocal] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState('');

    const handlePasswordChange = (text: string) => {
        setPasswordLocal(text);
        setError('');
    };

    const togglePasswordVisibility = () => {
        setShowPassword(!showPassword);
    };

    const handleNext = async () => {
        if (isSubmitting) return;

        if (!password) {
            setError(t('digionko_registration.register.password.error.required'));
            return;
        }

        if (password.length < minPasswordLength) {
            setError(t('digionko_registration.register.password.error.passwordTooShort'));
            return;
        }

        if (password.length > maxPasswordLength) {
            setError(t('digionko_registration.register.password.error.passwordTooLong'));
            return;
        }

        setIsSubmitting(true);
        try {
            setPassword(password);
            router.push('/(screens)/register/end.page');
        } catch (error) {
            console.error('Failed to set password:', error);
            setNotificationMessage('digionko_registration.register.password.error.failed');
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
                <StageIndicator stage={5} max={6} />
            </View>

            <View style={styles.contentContainer}>
                <Text style={styles.title}>
                    {t('digionko_registration.register.header')}
                </Text>

                <View style={styles.content}>
                    <View style={styles.field}>
                        <Text style={styles.fieldLabel}>
                            {t('digionko_registration.register.password.password')}
                        </Text>
                        <View>
                            <TextInput
                                style={[styles.input, error && styles.inputError]}
                                value={password}
                                onChangeText={handlePasswordChange}
                                placeholder={t('digionko_registration.register.password.placeholder')}
                                secureTextEntry={!showPassword}
                                autoCapitalize="none"
                                autoComplete="password-new"
                                autoCorrect={false}
                            />
                            <TouchableOpacity
                                style={styles.passwordVisibility}
                                onPress={togglePasswordVisibility}
                            >
                                <MaterialIcons
                                    name={showPassword ? 'visibility-off' : 'visibility'}
                                    size={24}
                                    color="#666666"
                                />
                            </TouchableOpacity>
                        </View>
                        {error && (
                            <Text style={styles.errorText}>{error}</Text>
                        )}
                        <Text style={styles.passwordInfo}>
                            {`${t('digionko_registration.register.password.error.passwordTooShort')} (${minPasswordLength}-${maxPasswordLength} ${t('digionko_registration.register.password.characters')})`}
                        </Text>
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
import React, {useState, useCallback} from 'react';
import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {StyleSheet, View, TouchableOpacity, Modal, ScrollView, Pressable} from 'react-native';
import {MaterialIcons} from '@expo/vector-icons';
import { Text, useTheme } from 'react-native-paper';

import StageIndicator from '@src/components/stageIndicator/StagesIndicator';
import {useNotificationContext, NOTIFICATION} from '@src/components/notification/SnackbarNotification';
import {useRegistration} from './_layout';
import { Button } from '@src/components/Button';
import MarkdownComponent from '@src/components/markdown/Markdown';

export default function RegisterTerms(): ReactElement {
    const {t} = useTranslation();
    const {setNotificationMessage, setNotificationType} = useNotificationContext();
    const {termsContent, privacyContent, setAgreedTerms} = useRegistration();
    const [agreedTerms, setAgreedTermsLocal] = useState(false);
    const [showTerms, setShowTerms] = useState(false);
    const [showPrivacy, setShowPrivacy] = useState(false);
    const theme = useTheme();

    const styles = StyleSheet.create({
        container: {
            flex: 1,
            padding: 20,
            backgroundColor: theme.colors.background,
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
            marginBottom: 16,
            textAlign: 'center',
        },
        info: {
            marginBottom: 20,
            fontSize: 16,
            color: theme.colors.onBackground,
        },
        checkboxContainer: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            marginBottom: 16,
        },
        checkbox: {
            width: 24,
            height: 24,
            borderRadius: 4,
            borderWidth: 2,
            borderColor: theme.colors.primary,
            marginRight: 12,
            justifyContent: 'center',
            alignItems: 'center',
        },
        checkboxChecked: {
            backgroundColor: theme.colors.primary,
        },
        checkboxLabel: {
            flex: 1,
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
        },
        checkboxText: {
            color: theme.colors.onBackground,
        },
        link: {
            color: theme.colors.primary,
            textDecorationLine: 'underline',
            marginHorizontal: 4,
        },
        modal: {
            flex: 1,
            backgroundColor: theme.colors.background,
        },
        modalHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            padding: 16,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.surfaceVariant,
        },
        modalTitle: {
            flex: 1,
        },
        modalClose: {
            padding: 8,
        },
        modalContent: {
            flex: 1,
            padding: 16,
        },
        buttonContainer: {
            flexDirection: 'row',
            justifyContent: 'center',
            gap: 10,
            marginTop: 'auto',
            paddingBottom: 20,
        }
    });

    const handleCheckboxChange = useCallback(() => {
        setAgreedTermsLocal(!agreedTerms);
    }, [agreedTerms]);

    const toggleTerms = useCallback(() => {
        setShowTerms(!showTerms);
    }, [showTerms]);

    const togglePrivacy = useCallback(() => {
        setShowPrivacy(!showPrivacy);
    }, [showPrivacy]);

    const handleNext = useCallback(() => {
        if (!agreedTerms) {
            setNotificationMessage('digionko_registration.register.legal.error.termsNotAccepted');
            setNotificationType(NOTIFICATION.Error);
            return;
        }
        setAgreedTerms(agreedTerms);
        router.push('/(screens)/register/account');
    }, [agreedTerms, setAgreedTerms, setNotificationMessage, setNotificationType]);

    const handleBack = () => {
        router.back();
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <StageIndicator stage={3} max={6} />
            </View>

            <View style={styles.contentContainer}>
                <Text variant="headlineMedium" style={styles.title}>
                    {t('digionko_registration.register.header')}
                </Text>

                <View style={styles.content}>
                    <Text style={styles.info}>
                        {t('digionko_registration.register.legal.info')}
                    </Text>

                    <View style={styles.checkboxContainer}>
                        <Pressable
                            style={[styles.checkbox, agreedTerms && styles.checkboxChecked]}
                            onPress={handleCheckboxChange}
                        >
                            {agreedTerms && (
                                <MaterialIcons name="check" size={20} color={theme.colors.onPrimary} />
                            )}
                        </Pressable>
                        <View style={styles.checkboxLabel}>
                            <Text style={styles.checkboxText}>{t('digionko_registration.register.legal.agreement.start')}</Text>
                            <TouchableOpacity onPress={toggleTerms}>
                                <Text style={styles.link}>
                                    {t('digionko_registration.register.legal.termsofuse')}
                                </Text>
                            </TouchableOpacity>
                            <Text style={styles.checkboxText}>{t('digionko_registration.register.legal.agreement.middle')}</Text>
                            <TouchableOpacity onPress={togglePrivacy}>
                                <Text style={styles.link}>
                                    {t('digionko_registration.register.legal.privacy')}
                                </Text>
                            </TouchableOpacity>
                            <Text style={styles.checkboxText}>{t('digionko_registration.register.legal.agreement.end')}</Text>
                        </View>
                    </View>
                </View>

                <View style={styles.buttonContainer}>
                    <Button
                        title={t('next')}
                        onPress={handleNext}
                        disabled={!agreedTerms}
                    />
                    <Button
                        title={t('back')}
                        onPress={handleBack}
                        mode="outlined"
                    />
                </View>
            </View>

            <Modal
                visible={showTerms}
                animationType="slide"
                onRequestClose={toggleTerms}
            >
                <View style={styles.modal}>
                    <View style={styles.modalHeader}>
                        <Text variant="titleLarge" style={styles.modalTitle}>
                            {t('digionko_registration.register.legal.termsofuse')}
                        </Text>
                        <TouchableOpacity
                            style={styles.modalClose}
                            onPress={toggleTerms}
                        >
                            <MaterialIcons name="close" size={24} color={theme.colors.onBackground} />
                        </TouchableOpacity>
                    </View>
                    <ScrollView style={styles.modalContent}>
                        <MarkdownComponent content={termsContent} />
                    </ScrollView>
                </View>
            </Modal>

            <Modal
                visible={showPrivacy}
                animationType="slide"
                onRequestClose={togglePrivacy}
            >
                <View style={styles.modal}>
                    <View style={styles.modalHeader}>
                        <Text variant="titleLarge" style={styles.modalTitle}>
                            {t('digionko_registration.register.legal.privacy')}
                        </Text>
                        <TouchableOpacity
                            style={styles.modalClose}
                            onPress={togglePrivacy}
                        >
                            <MaterialIcons name="close" size={24} color={theme.colors.onBackground} />
                        </TouchableOpacity>
                    </View>
                    <ScrollView style={styles.modalContent}>
                        <MarkdownComponent content={privacyContent} />
                    </ScrollView>
                </View>
            </Modal>
        </View>
    );
} 
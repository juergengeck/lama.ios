import React, {useState, useCallback} from 'react';
import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {StyleSheet, View, TouchableOpacity, Modal, ScrollView, Text, Pressable} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import StageIndicator from '@src/components/stageIndicator/StagesIndicator';
import {useNotificationContext, NOTIFICATION} from '@src/components/notification/SnackbarNotification';
import {useRegistration} from './_layout';
import Markdown from '@src/components/markdown/Markdown';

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
        marginBottom: 20,
        fontSize: 16,
    },
    checkboxContainer: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: 20,
        paddingHorizontal: 8,
    },
    checkbox: {
        width: 24,
        height: 24,
        borderRadius: 4,
        borderWidth: 2,
        borderColor: '#1976d2',
        marginRight: 12,
        justifyContent: 'center',
        alignItems: 'center',
    },
    checkboxChecked: {
        backgroundColor: '#1976d2',
    },
    checkboxLabel: {
        flex: 1,
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
    },
    link: {
        color: '#1976d2',
        textDecorationLine: 'underline',
        marginHorizontal: 4,
    },
    modal: {
        flex: 1,
        backgroundColor: '#ffffff',
    },
    modalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#e0e0e0',
    },
    modalTitle: {
        fontSize: 20,
        fontWeight: 'bold',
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

export default function RegisterTerms(): ReactElement {
    const {t} = useTranslation();
    const {setNotificationMessage, setNotificationType} = useNotificationContext();
    const {termsContent, privacyContent, setAgreedTerms} = useRegistration();
    const [agreedTerms, setAgreedTermsLocal] = useState(false);
    const [showTerms, setShowTerms] = useState(false);
    const [showPrivacy, setShowPrivacy] = useState(false);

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
        router.push('/(screens)/register/account.page');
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
                <Text style={styles.title}>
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
                                <MaterialIcons name="check" size={20} color="#ffffff" />
                            )}
                        </Pressable>
                        <View style={styles.checkboxLabel}>
                            <Text>{t('digionko_registration.register.legal.agreement.start')}</Text>
                            <TouchableOpacity onPress={toggleTerms}>
                                <Text style={styles.link}>
                                    {t('digionko_registration.register.legal.termsofuse')}
                                </Text>
                            </TouchableOpacity>
                            <Text>{t('digionko_registration.register.legal.agreement.middle')}</Text>
                            <TouchableOpacity onPress={togglePrivacy}>
                                <Text style={styles.link}>
                                    {t('digionko_registration.register.legal.privacy')}
                                </Text>
                            </TouchableOpacity>
                            <Text>{t('digionko_registration.register.legal.agreement.end')}</Text>
                        </View>
                    </View>
                </View>

                <View style={styles.buttonContainer}>
                    <TouchableOpacity
                        style={[styles.button, !agreedTerms && styles.buttonDisabled]}
                        onPress={handleNext}
                        disabled={!agreedTerms}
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

            <Modal
                visible={showTerms}
                animationType="slide"
                onRequestClose={toggleTerms}
            >
                <View style={styles.modal}>
                    <View style={styles.modalHeader}>
                        <Text style={styles.modalTitle}>
                            {t('digionko_registration.register.legal.termsofuse')}
                        </Text>
                        <TouchableOpacity
                            style={styles.modalClose}
                            onPress={toggleTerms}
                        >
                            <MaterialIcons name="close" size={24} color="#000000" />
                        </TouchableOpacity>
                    </View>
                    <ScrollView style={styles.modalContent}>
                        <Markdown content={termsContent} />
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
                        <Text style={styles.modalTitle}>
                            {t('digionko_registration.register.legal.privacy')}
                        </Text>
                        <TouchableOpacity
                            style={styles.modalClose}
                            onPress={togglePrivacy}
                        >
                            <MaterialIcons name="close" size={24} color="#000000" />
                        </TouchableOpacity>
                    </View>
                    <ScrollView style={styles.modalContent}>
                        <Markdown content={privacyContent} />
                    </ScrollView>
                </View>
            </Modal>
        </View>
    );
} 
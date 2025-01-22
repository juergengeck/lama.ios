import {useState} from 'react';
import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {StyleSheet, View, Text, TouchableOpacity} from 'react-native';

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
    radioGroup: {
        marginTop: 16,
    },
    radioOption: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 12,
        paddingHorizontal: 8,
    },
    radioButton: {
        width: 20,
        height: 20,
        borderRadius: 10,
        borderWidth: 2,
        borderColor: '#1976d2',
        marginRight: 12,
        justifyContent: 'center',
        alignItems: 'center',
    },
    radioButtonSelected: {
        backgroundColor: '#1976d2',
    },
    radioInner: {
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: '#ffffff',
    },
    radioLabel: {
        fontSize: 16,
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

export default function RegisterConfirmAge(): ReactElement {
    const {t} = useTranslation();
    const {setNotificationMessage, setNotificationType} = useNotificationContext();
    const {setLegalAge} = useRegistration();
    const [selectedValue, setSelectedValue] = useState<boolean | undefined>(undefined);

    const handleNext = () => {
        if (selectedValue === undefined) {
            setNotificationMessage('digionko_registration.register.confirmAge.error.notSelected');
            setNotificationType(NOTIFICATION.Error);
            return;
        }
        
        if (!selectedValue) {
            setNotificationMessage('digionko_registration.register.confirmAge.error.notLegal');
            setNotificationType(NOTIFICATION.Error);
            return;
        }

        setLegalAge(selectedValue);
        router.push('/(screens)/register/birth.page');
    };

    const handleBack = () => {
        router.back();
    };

    return (
        <View style={styles.container}>
            <View style={styles.header}>
                <StageIndicator stage={1} max={6} />
            </View>

            <View style={styles.contentContainer}>
                <Text style={styles.title}>
                    {t('digionko_registration.register.header')}
                </Text>

                <View style={styles.content}>
                    <View style={styles.radioGroup}>
                        <TouchableOpacity
                            style={styles.radioOption}
                            onPress={() => setSelectedValue(true)}
                        >
                            <View style={[styles.radioButton, selectedValue === true && styles.radioButtonSelected]}>
                                {selectedValue === true && (
                                    <View style={styles.radioInner} />
                                )}
                            </View>
                            <Text style={styles.radioLabel}>
                                {t('digionko_registration.register.confirmAge.yes')}
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            style={styles.radioOption}
                            onPress={() => setSelectedValue(false)}
                        >
                            <View style={[styles.radioButton, selectedValue === false && styles.radioButtonSelected]}>
                                {selectedValue === false && (
                                    <View style={styles.radioInner} />
                                )}
                            </View>
                            <Text style={styles.radioLabel}>
                                {t('digionko_registration.register.confirmAge.no')}
                            </Text>
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={styles.buttonContainer}>
                    <TouchableOpacity
                        style={[styles.button, selectedValue === undefined && styles.buttonDisabled]}
                        onPress={handleNext}
                        disabled={selectedValue === undefined}
                    >
                        <Text style={styles.buttonText}>
                            {t('buttons.common.next')}
                        </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        style={styles.button}
                        onPress={handleBack}
                    >
                        <Text style={styles.buttonText}>
                            {t('buttons.common.back')}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );
} 
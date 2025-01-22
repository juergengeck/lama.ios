import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';
import {StyleSheet, View, Image, Text, TouchableOpacity} from 'react-native';

const landingHeaderImage = require('../../../src/assets/images/landing_header.png');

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
        resizeMode: 'contain',
    },
    contentContainer: {
        flex: 1,
        padding: 20,
        maxWidth: 600,
        alignSelf: 'center',
        width: '100%',
    },
    content: {
        marginVertical: 20,
    },
    info: {
        alignItems: 'center',
    },
    title: {
        fontSize: 24,
        fontWeight: 'bold',
        textAlign: 'center',
        marginBottom: 16,
    },
    description: {
        fontSize: 16,
        textAlign: 'center',
        marginBottom: 8,
        color: '#666',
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
    buttonText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '500',
    },
});

interface RegisterStartProps {
    onNext: () => void;
}

export default function RegisterStart({onNext}: RegisterStartProps): ReactElement {
    const {t} = useTranslation();

    const handleNext = () => {
        router.push('/(screens)/register/confirm-age.page');
    };

    return (
        <View style={styles.container}>
            <View style={styles.headerContainer}>
                <Image
                    source={landingHeaderImage}
                    style={styles.headerImage}
                    accessibilityLabel={t('digionko_registration.register.start.headerImageAlt')}
                />
            </View>

            <View style={styles.contentContainer}>
                <View style={styles.content}>
                    <View style={styles.info}>
                        <Text style={styles.title}>
                            {t('digionko_registration.register.start.header')}
                        </Text>
                        <Text style={styles.description}>
                            {t('digionko_registration.register.start.info')}
                        </Text>
                    </View>
                </View>

                <View style={styles.buttonContainer}>
                    <TouchableOpacity
                        style={styles.button}
                        onPress={handleNext}
                    >
                        <Text style={styles.buttonText}>
                            {t('buttons.common.start')}
                        </Text>
                    </TouchableOpacity>
                </View>
            </View>
        </View>
    );
} 
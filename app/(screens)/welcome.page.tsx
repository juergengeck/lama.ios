import type {ReactElement} from 'react';
import {useTranslation} from 'react-i18next';
import {router} from 'expo-router';

import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import {Image, View} from 'react-native';
import {StyleSheet} from 'react-native';

// TODO: Update image imports to use require() for React Native
const landingHeaderImage = require('@src/assets/images/landing_header.png');
const landingFooterImage = require('@src/assets/images/landing_footer.png');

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
        textAlign: 'center',
        margin: 20,
    },
    contentContainer: {
        padding: 20,
    },
    contentText: {
        marginBottom: 10,
    },
    buttonContainer: {
        flexDirection: 'row',
        justifyContent: 'center',
        gap: 10,
    },
    footerContainer: {
        marginTop: 'auto',
        alignItems: 'center',
    },
    footerImage: {
        width: '100%',
        height: 200,
    },
});

export default function WelcomePage(): ReactElement {
    const {t} = useTranslation();

    function goToLogin(): void {
        router.push('/(auth)/login');
    }

    function goToRegister(): void {
        router.push('/(auth)/signup');
    }

    return (
        <View style={styles.container}>
            <View style={styles.headerContainer}>
                <Image 
                    source={landingHeaderImage} 
                    style={styles.headerImage}
                    resizeMode="contain"
                />
            </View>

            <Typography variant="h3" sx={styles.title}>
                {t('digionko_registration.landing.header')}
            </Typography>

            <View style={styles.contentContainer}>
                <Typography variant="h2" sx={styles.contentText}>
                    {t('digionko_registration.landing.info')}
                </Typography>
                <Typography variant="h5" sx={styles.contentText}>
                    {t('digionko_registration.landing.info2')}
                </Typography>
                <Typography variant="h5" sx={styles.contentText}>
                    {t('digionko_registration.landing.info3')}
                </Typography>
            </View>

            <View style={styles.buttonContainer}>
                <Button onClick={goToLogin}>
                    {t('buttons.common.login')}
                </Button>
                <Button onClick={goToRegister}>
                    {t('buttons.common.register')}
                </Button>
            </View>

            <View style={styles.footerContainer}>
                <Image 
                    source={landingFooterImage}
                    style={styles.footerImage}
                    resizeMode="contain"
                />
            </View>
        </View>
    );
} 
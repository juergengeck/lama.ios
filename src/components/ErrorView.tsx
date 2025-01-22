import React from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { Text } from './Themed';

interface ErrorViewProps {
    error: Error;
    onRetry?: () => void;
}

const ErrorView: React.FC<ErrorViewProps> = ({ error, onRetry }) => {
    const theme = useTheme();
    const { t } = useTranslation();
    
    return (
        <View style={styles.container}>
            <Text style={styles.title}>{t('common.error')}</Text>
            <Text style={styles.message}>{error.message}</Text>
            {onRetry && (
                <TouchableOpacity 
                    style={[styles.button, { backgroundColor: theme.colors.primary }]}
                    onPress={onRetry}
                >
                    <Text style={[styles.buttonText, { color: theme.colors.background }]}>
                        {t('common.retry')}
                    </Text>
                </TouchableOpacity>
            )}
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    title: {
        fontSize: 20,
        fontWeight: 'bold',
        marginBottom: 10,
    },
    message: {
        fontSize: 16,
        textAlign: 'center',
        marginBottom: 20,
        opacity: 0.7,
    },
    button: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        borderRadius: 8,
    },
    buttonText: {
        fontSize: 16,
        fontWeight: '600',
    },
}); 

export default ErrorView; 
import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, useRouter, Stack } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useOne } from '@src/providers/app';
import { useModelState } from '@src/hooks/useModelState';
import { QuestionnaireScreen } from '@src/digionko/components/questionnaire/QuestionnaireScreen';
import { cleanQuestionnaireUrl } from '@src/utils/questionnaire';

/**
 * Individual questionnaire page component.
 * Displays a specific questionnaire based on the URL parameter.
 */
export default function QuestionnairePage() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const { t } = useTranslation();
    const router = useRouter();
    const { model } = useOne();
    const { isReady, error: modelError } = useModelState(
        model?.questionnaireModel ?? null,
        'Questionnaire'
    );
    const [title, setTitle] = React.useState(t('questionnaire.title'));

    // Clean and decode the URL
    const cleanId = React.useMemo(() => {
        if (!id) return '';
        try {
            return cleanQuestionnaireUrl(decodeURIComponent(id));
        } catch (e) {
            console.error('[QuestionnairePage] Error cleaning URL:', e);
            return '';
        }
    }, [id]);

    // Handle back navigation
    const handleBack = React.useCallback(() => {
        router.back();
    }, [router]);

    // Common header configuration
    const headerOptions = React.useMemo(() => ({
        title: title,
        headerLeft: () => (
            <TouchableOpacity onPress={handleBack} style={styles.backButton}>
                <Text style={styles.backButtonText}>{t('common.back')}</Text>
            </TouchableOpacity>
        ),
    }), [title, handleBack, t]);

    // Show loading state if model is not ready
    if (!isReady || !model?.questionnaireModel) {
        return (
            <SafeAreaView style={styles.container}>
                <Stack.Screen options={headerOptions} />
                <View style={styles.centered}>
                    <ActivityIndicator size="large" />
                    <Text style={styles.message}>
                        {t('questionnaire.loading')}
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    // Show error state
    if (modelError) {
        return (
            <SafeAreaView style={styles.container}>
                <Stack.Screen options={headerOptions} />
                <View style={styles.centered}>
                    <Text style={[styles.message, styles.error]}>
                        {modelError}
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    // Show error if no ID provided
    if (!cleanId) {
        return (
            <SafeAreaView style={styles.container}>
                <Stack.Screen options={headerOptions} />
                <View style={styles.centered}>
                    <Text style={[styles.message, styles.error]}>
                        {t('questionnaire.error.invalidUrl')}
                    </Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.container}>
            <Stack.Screen options={headerOptions} />
            <QuestionnaireScreen
                questionnaireId={cleanId}
                onSaveCallback={() => router.back()}
                onTitleChange={setTitle}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#fff'
    },
    centered: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 16
    },
    message: {
        marginTop: 16,
        textAlign: 'center'
    },
    error: {
        color: 'red'
    },
    backButton: {
        marginLeft: 10,
    },
    backButtonText: {
        color: '#007AFF',
        fontSize: 17,
    }
}); 
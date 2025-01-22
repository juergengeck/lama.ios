import React from 'react';
import { View, StyleSheet, ScrollView, Linking } from 'react-native';
import { Text, Button } from 'react-native-paper';
import { useRouter } from 'expo-router';

export default function AboutScreen() {
    const router = useRouter();

    const handleContactSupport = () => {
        Linking.openURL('mailto:support@example.com');
    };

    return (
        <View style={styles.container}>
            <ScrollView style={styles.content}>
                <Text variant="titleLarge" style={styles.title}>
                    About DigiOnko
                </Text>
                <Text style={styles.paragraph}>
                    DigiOnko is a digital health application designed to support cancer patients
                    and healthcare professionals in managing treatment and follow-up care.
                </Text>
                <Text style={styles.paragraph}>
                    Version: 1.0.0
                </Text>
                <Text style={styles.paragraph}>
                    © 2023 DigiOnko. All rights reserved.
                </Text>
            </ScrollView>
            <View style={styles.buttonContainer}>
                <Button
                    mode="contained"
                    onPress={handleContactSupport}
                    style={styles.button}
                >
                    Contact Support
                </Button>
                <Button
                    mode="outlined"
                    onPress={() => router.back()}
                    style={styles.button}
                >
                    Close
                </Button>
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: '#fff',
    },
    content: {
        flex: 1,
        padding: 20,
    },
    title: {
        marginBottom: 16,
        fontWeight: 'bold',
    },
    paragraph: {
        marginBottom: 12,
        lineHeight: 20,
    },
    buttonContainer: {
        padding: 20,
        borderTopWidth: 1,
        borderTopColor: '#e0e0e0',
    },
    button: {
        marginBottom: 8,
    },
}); 
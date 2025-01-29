import React from 'react';
import { StyleSheet, View, FlatList, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from 'react-native-paper';
import { ChatBubble } from './ChatBubble';
import { InputToolbar } from './InputToolbar';

interface Message {
    id: string;
    text: string;
    timestamp: Date;
    sender: {
        id: string;
        name: string;
        avatar?: string;
    };
}

interface ChatProps {
    messages: Message[];
    currentUserId: string;
    onSendMessage: (text: string) => void;
    style?: StyleProp<ViewStyle>;
    inputPlaceholder?: string;
    disabled?: boolean;
}

/**
 * A complete chat component that displays messages and an input toolbar.
 * Features:
 * - Message list with chat bubbles
 * - Input toolbar for sending messages
 * - Support for avatars and user names
 * - Customizable styling
 * - Disabled state
 */
export function Chat({
    messages,
    currentUserId,
    onSendMessage,
    style,
    inputPlaceholder,
    disabled = false,
}: ChatProps) {
    const theme = useTheme();

    const styles = StyleSheet.create({
        container: {
            flex: 1,
            backgroundColor: theme.colors.background,
        },
        messageList: {
            flex: 1,
        },
        separator: {
            height: 8,
        },
    });

    const renderMessage = ({ item: message }: { item: Message }) => (
        <ChatBubble
            message={message.text}
            timestamp={message.timestamp}
            sender={message.sender}
            isUser={message.sender.id === currentUserId}
        />
    );

    return (
        <View style={[styles.container, style]}>
            <FlatList
                data={messages}
                renderItem={renderMessage}
                keyExtractor={(message) => message.id}
                style={styles.messageList}
                inverted
                ItemSeparatorComponent={() => <View style={styles.separator} />}
                contentContainerStyle={{ paddingVertical: 16 }}
            />
            <InputToolbar
                onSend={onSendMessage}
                placeholder={inputPlaceholder}
                disabled={disabled}
            />
        </View>
    );
} 
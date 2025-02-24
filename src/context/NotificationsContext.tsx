import { createContext } from 'react';

export interface Notifications {
    success: (message: string) => void;
    error: (message: string) => void;
    warning: (message: string) => void;
    info: (message: string) => void;
}

export const NotificationsContext = createContext<Notifications | null>(null);

export const NotificationsProvider = NotificationsContext.Provider; 
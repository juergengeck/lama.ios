import { useAppModel } from './useAppModel';

export function useNotifications() {
    const appModel = useAppModel();

    return {
        success: (msg: string) => console.log('[Success]', msg),
        error: (msg: string) => console.error('[Error]', msg),
        warning: (msg: string) => console.warn('[Warning]', msg),
        info: (msg: string) => console.log('[Info]', msg),
        notifications: appModel.notifications
    };
}
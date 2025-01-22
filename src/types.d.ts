declare module 'react-device-detect' {
    export const isIOS: boolean;
    export const isMobile: boolean;
    export const isSafari: boolean;
    export const getUA: string;
}

declare module 'react-router-dom' {
    export function useNavigate(): (path: string) => void;
    export function Outlet(): JSX.Element;
    export function Route(props: any): JSX.Element;
    export function Routes(props: any): JSX.Element;
}

declare module 'react-i18next' {
    export function useTranslation(ns?: string): {
        t: (key: string, options?: Record<string, any>) => string;
    };
    export const initReactI18next: {
        type: any;
        init: (config: any) => void;
    };
}

declare module '*.svg' {
    const content: string;
    export default content;
}

declare module '*.md' {
    const content: string;
    export default content;
}

declare module '@/utils/Utils.js' {
    export function isStandalone(): boolean;
}

declare module '@/components/notification/SnackbarNotification.js' {
    export const NOTIFICATION: {
        Error: string;
        Success: string;
        Warning: string;
        Info: string;
    };
    export function useNotificationContext(): {
        setNotificationMessage: (message: string) => void;
        setNotificationType: (type: string) => void;
    };
}

declare module '@/components/IconAvatar/IconAvatar.js' {
    import type {ReactElement} from 'react';
    export function IconAvatar(props: { name: string }): ReactElement;
}

declare module '@/hooks/navigation.js' {
    export function useNavigateBack(): () => void;
}

declare module '@/model/StudyShareModel.js' {
    export default interface StudyShareModel {
        giveStudyConsent(options: {
            file: File;
            text: string;
        }): Promise<void>;
        revokeStudyConsent(options: {
            file: File;
            text: string;
        }): Promise<void>;
        getStudyIdentity(): Promise<any>;
        startSharing(): Promise<void>;
        shutdown(): Promise<void>;
        init(): Promise<void>;
    }
}

declare module '@/root/questionnaires/QuestionnaireRouter.js' {
    import type {ReactElement} from 'react';
    import type {QuestionnaireModel} from '@refinio/one.models/lib/models';

    interface Props {
        questionnaireModel: QuestionnaireModel;
        questionnaireStartRenders: any;
        questionnaireFinishOptions: any;
        prefillingQuestionnaireAnswer: any;
    }

    export function QuestionnaireRouter(props: Props): ReactElement;
}

declare module '@/digionko/components/addToHomescreen/AddToHomeScreen.js' {
    import type {ReactElement} from 'react';
    export default function AddToHomeScreen(): ReactElement;
}

declare module '../../../resources/questionnaires/de/PraDigtRegistrierung_de.js' {
    export const PraDigtRegistrierung: {
        // Add interface properties as needed
        id: string;
        version: string;
    };
}

declare module '*.json' {
    const value: any;
    export default value;
}

declare module '@refinio/one.core' {
    export function useOne(): {
        model: any;
    };
}

declare module '@refinio/one.models' {
    export function useModelState(model: any, type: string): {
        isReady: boolean;
        error: string | null;
    };

    export interface Questionnaire {
        url?: string;
        name?: string;
        title?: string;
    }
} 
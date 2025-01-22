import {Stack} from 'expo-router';
import {createContext, useContext, useState, useEffect} from 'react';
import type {ReactElement, ReactNode} from 'react';
import {useTranslation} from 'react-i18next';
import type {BayPassRegistrationQuestionnaire} from '@src/hooks/questionnaire/bayPassRegistration';
import {NotificationProvider} from '@src/components/notification/SnackbarNotification';

interface RegistrationState {
    isLegalAge?: boolean;
    birthYear?: number;
    agreedTerms?: boolean;
    email?: string;
    password?: string;
    termsContent: string;
    privacyContent: string;
    platformCredentials?: {
        accessToken?: string;
        refreshToken?: string;
        userId?: string;
    };
}

interface RegistrationContextType extends RegistrationState {
    setLegalAge: (value: boolean) => void;
    setBirthYear: (value: number) => void;
    setAgreedTerms: (value: boolean) => void;
    setEmail: (value: string) => void;
    setPassword: (value: string) => void;
    setPlatformCredentials: (credentials: NonNullable<RegistrationState['platformCredentials']>) => void;
}

const RegistrationContext = createContext<RegistrationContextType | null>(null);

export function useRegistration(): RegistrationContextType {
    const context = useContext(RegistrationContext);
    if (!context) {
        throw new Error('useRegistration must be used within a RegistrationProvider');
    }
    return context;
}

interface RegistrationProviderProps {
    children: ReactNode;
}

function RegistrationProvider({children}: RegistrationProviderProps): ReactElement {
    const {t, ready} = useTranslation();
    const [state, setState] = useState<RegistrationState>({
        isLegalAge: undefined,
        birthYear: undefined,
        agreedTerms: false,
        email: '',
        password: '',
        termsContent: '',
        privacyContent: '',
    });

    useEffect(() => {
        if (ready) {
            setState(prev => ({
                ...prev,
                termsContent: t('digionko_registration.register.legal.termsContent'),
                privacyContent: t('digionko_registration.register.legal.privacyContent'),
            }));
        }
    }, [ready, t]);

    return (
        <RegistrationContext.Provider
            value={{
                ...state,
                setLegalAge: (value) => setState(prev => ({...prev, isLegalAge: value})),
                setBirthYear: (value) => setState(prev => ({...prev, birthYear: value})),
                setAgreedTerms: (value) => setState(prev => ({...prev, agreedTerms: value})),
                setEmail: (value) => setState(prev => ({...prev, email: value})),
                setPassword: (value) => setState(prev => ({...prev, password: value})),
                setPlatformCredentials: (credentials) => setState(prev => ({...prev, platformCredentials: credentials})),
            }}
        >
            <NotificationProvider>
                {children}
            </NotificationProvider>
        </RegistrationContext.Provider>
    );
}

export default function RegisterLayout(): ReactElement {
    return (
        <RegistrationProvider>
            <Stack 
                screenOptions={{
                    headerShown: false,
                    animation: 'none'
                }} 
            />
        </RegistrationProvider>
    );
} 
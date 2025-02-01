/**
 * Type declarations for ONE object interfaces
 * Following the pattern from one.core to properly integrate with one.core types
 */

declare module '@OneCoreTypes' {
    export interface OneCertificateInterfaces {}

    export interface OneLicenseInterfaces {}

    export interface OneUnversionedObjectInterfaces extends OneCertificateInterfaces {
        AIProcessingStatus: {
            $type$: 'AIProcessingStatus';
            messageId: string;
            provider: string;
            startTime: number;
        };
        AIResponse: {
            $type$: 'AIResponse';
            messageId: string;
            provider: string;
            model: string;
            tokens: number;
            processingTime: number;
            content: string;
        };
        AIProviderConfig: {
            $type$: 'AIProviderConfig';
            id: string;
            name: string;
            enabled: boolean;
            settings: {
                modelBlobHash?: string;
                threads?: number;
                batchSize?: number;
                temperature?: number;
                endpoint?: string;
                maxTokens?: number;
                apiKey?: string;
            };
            lastUpdated: number;
            rule: [];
        };
        LocalAIConfig: {
            $type$: 'LocalAIConfig';
            modelBlobHash: import('@refinio/one.core/lib/recipes').BLOB;
            threads: number;
            batchSize: number;
            temperature: number;
        };
    }

    export interface OneIdObjectInterfaces {
        AIMetadataId: Pick<AIMetadata, '$type$' | 'personId'>;
    }

    export interface OneVersionedObjectInterfaces {
        AIMetadata: {
            $type$: 'AIMetadata';
            personId: import('@refinio/one.core/lib/recipes').SHA256IdHash<'Person'>;
            someoneId: import('@refinio/one.core/lib/recipes').SHA256IdHash<'Someone'>;
            modelType: string;
            capabilities: string[];
            lastInitialized: number;
            displayName?: string;
            status?: 'online' | 'offline';
            lastSeen?: number;
            localModel?: {
                path?: string;
                loaded: boolean;
            };
            modelInfo?: {
                name: string;
                version: string;
                architecture?: string;
                parameters?: number;
            };
        };
    }

    export interface OneCrdtObjectInterfaces {}
} 
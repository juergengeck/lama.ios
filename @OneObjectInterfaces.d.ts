/**
 * Type declarations for ONE object interfaces
 * Following the pattern from one.core to properly integrate with one.core types
 */

declare module '@OneCoreTypes' {
    export interface OneCertificateInterfaces {}

    export interface OneLicenseInterfaces {}

    export interface OneUnversionedObjectInterfaces extends OneCertificateInterfaces {
        LLMProcessingStatus: {
            $type$: 'LLMProcessingStatus';
            messageId: string;
            provider: string;
            startTime: number;
        };
        LLMResponse: {
            $type$: 'LLMResponse';
            messageId: string;
            provider: string;
            model: string;
            tokens: number;
            processingTime: number;
            content: string;
        };
        LLMProviderConfig: {
            $type$: 'LLMProviderConfig';
            $version$: number;
            $id$: string;
            modelName: string;
            capabilities: string[];
            enabled: boolean;
            settings: LocalLLMSettings | CloudLLMSettings;
            lastUpdated: number;
        };
        LocalLLMConfig: {
            $type$: 'LocalLLMConfig';
            modelBlobHash: import('@refinio/one.core/lib/recipes').BLOB;
            threads: number;
            batchSize: number;
            temperature: number;
        };
    }

    export interface OneIdObjectInterfaces {
        LLMMetadataId: Pick<LLMMetadata, '$type$' | 'personId'>;
    }

    export interface OneVersionedObjectInterfaces {
        LLMMetadata: {
            $type$: 'LLMMetadata';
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
/**
 * Type declarations for ONE object interfaces
 * Following the pattern from one.core to properly integrate with one.core types
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { LLM } from './src/recipes/llm';
import type { 
    LLMProviderConfig, 
    LLMProcessingStatus, 
    LLMResponse, 
    LocalLLMConfig 
} from './src/recipes/llm-types';
import type { AIMetadata, AICapability } from './src/types/one';

declare module '@OneCoreTypes' {
    export interface OneCertificateInterfaces {}

    export interface OneLicenseInterfaces {}

    export interface OneUnversionedObjectInterfaces extends OneCertificateInterfaces {
        AIMetadata: AIMetadata;
        AICapability: AICapability;
        LLMProcessingStatus: LLMProcessingStatus;
        LLMResponse: LLMResponse;
        LocalLLMConfig: LocalLLMConfig;
    }

    export interface OneIdObjectInterfaces {
        AIMetadata: {
            $type$: 'AIMetadata';
            filename: string;
        };
        LLMProviderConfig: {
            $type$: 'LLMProviderConfig';
            name: string;  // Used for ID calculation
        };
        LLM: {
            $type$: 'LLM';
            name: string;  // Used for ID calculation
        };
    }

    export interface OneVersionedObjectInterfaces {
        AIMetadata: AIMetadata;
        LLMProviderConfig: LLMProviderConfig;
        LLM: LLM;
        LLMMetadata: {
            $type$: 'LLMMetadata';
            personId: SHA256IdHash<'Person'>;
            someoneId: SHA256IdHash<'Someone'>;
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
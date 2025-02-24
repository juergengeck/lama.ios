/* eslint-disable @typescript-eslint/no-empty-interface */
/**
 * Type declarations for ONE object interfaces
 * Following the pattern from one.core to properly integrate with one.core types
 */

import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type { Topic } from '@refinio/one.models/lib/recipes/ChatRecipes';
import type { 
    LLM,
    LLMSettings,
    LLMProcessingStatus, 
    LLMResponse,
    LLMUIModel,
    LLMAssistantTopic,
    LocalLLMConfig 
} from './src/recipes/llm';
import type { AIMetadata, AICapability } from './src/types/one';

declare module '@OneObjectInterfaces' {
    export interface OneCertificateInterfaces {}

    export interface OneLicenseInterfaces {}

    export interface OneUnversionedObjectInterfaces extends OneCertificateInterfaces {}

    export interface OneIdObjectInterfaces {}

    export interface OneVersionedObjectInterfaces {}

    export interface OneCrdtObjectInterfaces {}
} 
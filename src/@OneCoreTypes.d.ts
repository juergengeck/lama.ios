declare module '@OneCoreTypes' {
    import type { LLM } from './types/llm';
    import type { 
        LLMProviderConfig,
        LLMProcessingStatus,
        LLMResponse,
        LocalLLMConfig 
    } from './recipes/LLMRecipes';

    export interface OneVersionedObjectInterfaces {
        LLM: LLM;
        LLMProviderConfig: LLMProviderConfig;
    }

    export interface OneUnversionedObjectInterfaces {
        LLMProcessingStatus: LLMProcessingStatus;
        LLMResponse: LLMResponse;
    }

    export interface OneIdObjectInterfaces {
        LLMId: Pick<LLM, '$type$' | 'name'>;
    }

    export interface OneObjectTypes {
        LLM: LLM;
        LLMProviderConfig: LLMProviderConfig;
        LLMProcessingStatus: LLMProcessingStatus;
        LLMResponse: LLMResponse;
    }
}

declare module '@refinio/one.core/lib/recipes' {
    export type OneObjectTypeNames = 
        | 'Recipe'
        | 'LLM'
        | 'LLMProviderConfig'
        | 'LLMProcessingStatus'
        | 'LLMResponse'
        | OneVersionedObjectTypeNames;
} 
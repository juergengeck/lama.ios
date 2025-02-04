declare module '@OneCoreTypes' {
    import type { LLM } from './types/one';

    export interface OneVersionedObjectInterfaces {
        LLM: LLM;
    }

    export interface OneIdObjectInterfaces {
        LLMId: Pick<LLM, '$type$' | 'name'>;
    }

    export interface OneObjectTypes {
        LLM: LLM;
    }
} 
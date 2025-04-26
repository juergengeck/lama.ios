import type { LLM, LLMModelSettings, GlobalLLMSettings } from './@OneObjectInterfaces';
import type { JournalEntry } from './models';

declare module '@OneObjectInterfaces' {
  interface OneUnversionedObjectInterfaces {
    // Your unversioned objects go here
  }

  interface OneVersionedObjectInterfaces {
    LLM: LLM;
    LLMSettings: LLMModelSettings;
    GlobalLLMSettings: GlobalLLMSettings;
    JournalEntry: JournalEntry;
    MessageSignature: {
      $type$: 'MessageSignature';
      signer: string;
      timestamp: number;
      certificate: string;
    };
  }

  interface OneIdObjectInterfaces {
    // Your ID-based objects go here
  }
}

export {}; 
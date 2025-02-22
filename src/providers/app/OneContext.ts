import { createContext } from 'react';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser.js';
import type { AppModel } from '@src/models/AppModel';

export interface OneContextType {
  authenticator: MultiUser;
  model: AppModel | undefined;
  isInitializing: boolean;
}

export const OneContext = createContext<OneContextType>({
  authenticator: null as any,
  model: undefined,
  isInitializing: true
}); 
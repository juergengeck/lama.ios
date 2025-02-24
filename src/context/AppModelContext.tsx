import { createContext } from 'react';
import type { AppModel } from '@src/models/AppModel';

export const AppModelContext = createContext<AppModel | null>(null);

export const AppModelProvider = AppModelContext.Provider; 
/**
 * One Provider Component
 * 
 * Provides access to authenticator and model instances.
 * Uses centralized model management from initialization module.
 */

import React from 'react';
import type MultiUser from '@refinio/one.models/lib/models/Authenticator/MultiUser.js';
import { Model } from '@src/models/Model';
import { getModel } from '@src/initialization';

interface OneContextType {
  authenticator: MultiUser;
  model: Model | undefined;
  isInitializing: boolean;
}

const OneContext = React.createContext<OneContextType | null>(null);

export const useOne = () => {
  const context = React.useContext(OneContext);
  if (!context) {
    throw new Error('useOne must be used within OneProvider');
  }
  return context;
};

interface OneProviderProps {
  authenticator: MultiUser;
  children: React.ReactNode;
}

export function OneProvider({ authenticator, children }: OneProviderProps) {
  const [model, setModel] = React.useState<Model | undefined>(getModel());
  const [isInitializing, setIsInitializing] = React.useState(true);

  // Update model state when it changes
  React.useEffect(() => {
    const unsubscribe = authenticator.authState.onStateChange(() => {
      setIsInitializing(true);
      const model = getModel();
      setModel(model);
      setIsInitializing(false);
    });
    return unsubscribe;
  }, [authenticator]);

  // Initial setup
  React.useEffect(() => {
    const model = getModel();
    setModel(model);
    setIsInitializing(false);
  }, []);

  const value = React.useMemo(() => ({
    authenticator,
    model,
    isInitializing
  }), [authenticator, model, isInitializing]);

  return (
    <OneContext.Provider value={value}>
      {children}
    </OneContext.Provider>
  );
}

export default OneProvider; 
import React, { createContext, useContext, useState, useEffect } from 'react';
import { QuicModel } from '../../models/network/QuicModel';

type AppState = {
  appState: 'active' | 'background' | 'inactive';
  isReady: boolean;
  quicModel?: QuicModel;
};

const AppContext = createContext<AppState>({
  appState: 'active',
  isReady: true
});

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};

interface AppProviderProps {
  children: React.ReactNode;
}

export function AppProvider({ children }: AppProviderProps) {
  const [state, setState] = useState<AppState>({
    appState: 'active',
    isReady: true
  });

  // Remove QuicModel initialization from here - this will be handled by AppModel
  // The state will be updated later when AppModel is fully initialized

  return (
    <AppContext.Provider value={state}>
      {children}
    </AppContext.Provider>
  );
}

export default AppProvider; 
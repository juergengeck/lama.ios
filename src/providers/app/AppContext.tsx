import React, { createContext, useContext, useState } from 'react';

type AppState = {
  appState: 'active' | 'background' | 'inactive';
  isReady: boolean;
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
  const [state] = useState<AppState>({
    appState: 'active',
    isReady: true
  });

  return (
    <AppContext.Provider value={state}>
      {children}
    </AppContext.Provider>
  );
}

export default AppProvider; 
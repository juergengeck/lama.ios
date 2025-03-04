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

  // Initialize QuicModel
  useEffect(() => {
    const initQuicModel = async () => {
      try {
        console.log('[AppProvider] Initializing QuicModel');
        
        // Use ensureInitialized instead of direct init to prevent double initialization
        const quicModel = await QuicModel.ensureInitialized();
        
        console.log('[AppProvider] QuicModel initialization complete');
        
        // Update state with the initialized QuicModel
        setState(prevState => ({
          ...prevState,
          quicModel
        }));
      } catch (error) {
        console.error('[AppProvider] Error initializing QuicModel:', error);
      }
    };
    
    initQuicModel();
    
    // Cleanup function
    return () => {
      if (state.quicModel) {
        console.log('[AppProvider] Shutting down QuicModel');
        state.quicModel.shutdown().catch(error => {
          console.error('[AppProvider] Error shutting down QuicModel:', error);
        });
      }
    };
  }, []);

  return (
    <AppContext.Provider value={state}>
      {children}
    </AppContext.Provider>
  );
}

export default AppProvider; 
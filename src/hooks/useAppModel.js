import { useState, useEffect } from 'react';
import { useInstance } from '@src/providers/app/useInstance';

/**
 * Hook to access the AppModel from anywhere in the component tree
 * 
 * @returns {Object} Object containing the AppModel instance
 */
export const useAppModel = () => {
  const [appModel, setAppModel] = useState(null);
  const { instance } = useInstance();

  useEffect(() => {
    if (instance) {
      setAppModel(instance);
    }
  }, [instance]);

  return { appModel };
}; 
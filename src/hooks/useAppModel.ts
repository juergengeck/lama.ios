import { useOne } from '@src/providers/app';

export function useAppModel() {
    const { model } = useOne();
    if (!model) {
        throw new Error('AppModel not available - please log in');
    }
    return model;
} 
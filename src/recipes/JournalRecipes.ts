import type {Recipe} from '@refinio/one.core/lib/recipes.js';

declare module '@OneObjectInterfaces' {
    export interface OneUnversionedObjectInterfaces {
        JournalEntry: JournalEntry;
    }
}

export interface JournalEntry {
    $type$: 'JournalEntry';
    id: string;
    timestamp: number;
    type: string;
    data: object;
    userId?: string;
}

export const JournalEntryRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'JournalEntry',
    rule: [
        {
            itemprop: 'id',
            itemtype: { type: 'string' },
            isId: true
        },
        {
            itemprop: 'timestamp',
            itemtype: { type: 'number' }
        },
        {
            itemprop: 'type',
            itemtype: { type: 'string' }
        },
        {
            itemprop: 'data',
            itemtype: { type: 'stringifiable' }
        },
        {
            itemprop: 'userId',
            itemtype: { type: 'string' },
            optional: true
        }
    ]
};

const JournalRecipes: Recipe[] = [JournalEntryRecipe];
export default JournalRecipes; 
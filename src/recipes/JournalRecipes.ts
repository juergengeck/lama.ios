import type {Recipe, OneObjectTypeNames} from '@refinio/one.core/lib/recipes.js';

declare module '@refinio/one.core/lib/recipes' {
    interface RecipeTypes {
        'JournalEntry': JournalEntry;
    }

    interface OneVersionedObjectTypeNames {
        'JournalEntry': true;
    }

    interface OneVersionedObjectInterfaces {
        'JournalEntry': JournalEntry;
    }
}

export interface JournalEntry {
    $type$: 'JournalEntry';
    $version$: 1;
    id?: string;  // Optional since it's calculated from other fields
    timestamp: number;
    type: string;
    data: object;
    userId?: string;
}

export const JournalEntryRecipe: Recipe = {
    $type$: 'Recipe',
    name: 'JournalEntry' as OneObjectTypeNames,
    rule: [
        {
            itemprop: '$type$',
            itemtype: { type: 'string', regexp: /^JournalEntry$/ }
        },
        {
            itemprop: '$version$',
            itemtype: { type: 'integer' }
        },
        {
            itemprop: 'timestamp',
            itemtype: { type: 'number' },
            isId: true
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
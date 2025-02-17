import type {Recipe, OneObjectTypeNames} from '@refinio/one.core/lib/recipes.js';
import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks.js';
import type { Person } from '@refinio/one.core/lib/recipes.js';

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
    name: string;  // The name is the ID field, e.g. "journal"
    timestamp: number;  // For sorting/display only
    type: string;
    data: object;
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
            itemprop: 'name',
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
        }
    ]
};

const JournalRecipes: Recipe[] = [JournalEntryRecipe];
export default JournalRecipes; 
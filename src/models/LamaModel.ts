import type { SHA256IdHash } from '@refinio/one.core/lib/util/type-checks';
import type { Person } from '@refinio/one.core/lib/recipes.js';
import type { Someone } from '@refinio/one.models/lib/recipes/Leute/Someone';
import type LeuteModel from '@refinio/one.models/lib/models/Leute/LeuteModel';
import { Model } from '@refinio/one.models/lib/models/Model.js';
import { calculateIdHashOfObj } from '@refinio/one.core/lib/util/object';

export class LamaModel extends Model {
    constructor(private readonly leuteModel: LeuteModel) {
        super();
    }

    /**
     * Creates a new someone with a shallow identity and adds them to contacts.
     * Returns the someone ID hash. The actual Someone object can be constructed later if needed
     * using SomeoneModel.constructFromLatestVersion().
     * 
     * @param email The email address to create the identity for
     * @returns The Someone ID hash
     */
    public async createSomeoneWithShallowIdentity(
        email: string
    ): Promise<SHA256IdHash<Someone>> {
        // Create shallow identity and add to contacts
        const someoneId = await this.leuteModel.createSomeoneWithShallowIdentity(email);
        await this.leuteModel.addSomeoneElse(someoneId);
        return someoneId;
    }

    /**
     * Get the Person ID hash for an email address.
     * This is deterministic based on the email.
     * 
     * @param email The email address
     * @returns The Person ID hash
     */
    public async getPersonIdFromEmail(email: string): Promise<SHA256IdHash<Person>> {
        return await calculateIdHashOfObj({
            $type$: 'Person',
            email: email.toLowerCase()
        }) as SHA256IdHash<Person>;
    }

    /**
     * Shutdown the model.
     */
    public async shutdown(): Promise<void> {
        // No cleanup needed
    }
} 
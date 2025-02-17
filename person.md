# ONE Identity Model

## Overview
The ONE identity model provides a flexible, layered approach to managing identities in a distributed system. It works equally well for human users and AI entities, supporting both self-managed identities and collections of others' identities.

## Core Components

### 1. Person (Core Identity)
- Fundamental identity unit based on email addresses
- Email chosen as it's "ownable" through domain registration
- Functions as a UUID/unique identifier
- Represented by SHA256IdHash<Person> in the system
- Most basic and permanent identity unit

Example:
```typescript
// Person creation with email as the fundamental identifier
const personId = await createPerson("claude@anthropic.local");
```

### 2. Profile (Contextual Presentation)
- Represents how a Person interacts with their environment
- Multiple Profiles can exist for different contexts
- Allows different presentations of the same core Person
- Represented by SHA256IdHash<Profile>
- Manages the contextual aspects of identity

Example:
```typescript
// Creating different profiles for the same Person
const defaultProfile = await ProfileModel.constructWithNewProfile(
    personId,           // The core identity
    ownerPersonId,      // Who owns/manages this profile
    'default'           // Profile type
);

// Profile can contain context-specific information
const aiProfile = {
    $type$: 'Profile',
    $version$: 1,
    capabilities: ['chat', 'completion'],
    model: 'gpt-4',
    provider: 'openai'
};
```

### 3. Someone (Identity Collection)
- Flexible container for managing multiple identities
- Works bidirectionally:
  - Inside-out: Collection of my own different identities used in various contexts
  - Outside-in: Collection of known identities of others
- Allows for domain/context-specific identity management
- Supports both human and AI identity collections

Example:
```typescript
// Creating a Someone collection for an AI assistant
const someone = await SomeoneModel.constructWithNewSomeone(
    "Claude Assistant",
    profileId           // Link to the profile
);

// Adding to contacts (outside-in collection)
await leuteModel.addSomeoneElse(someone.idHash);
```

## Identity Resolution

The system is flexible in accepting and working with:
- Direct email addresses
- Person ID hashes
- Profile references
- Someone collections

This flexibility allows for natural identity resolution regardless of the entry point into the system.

### SHA256IdHash Implementation
The SHA256IdHash is a type-safe wrapper around string hashes:
```typescript
type SHA256IdHash<T> = string & { __brand: T };

// Creating an ID hash
const hash = await calculateIdHashOfObj({
    type: 'Person',
    email: 'claude@anthropic.local',
    timestamp: Date.now()
}) as SHA256IdHash<Person>;

// Type safety prevents mixing different ID types
function processPerson(id: SHA256IdHash<Person>) { /* ... */ }
function processProfile(id: SHA256IdHash<Profile>) { /* ... */ }
// TypeScript error: Cannot pass Person hash to Profile function
// processProfile(personHash); // Error!
```

## Implementation Notes

Identity creation typically follows this pattern:
1. Create/find a Person (based on email)
2. Ensure a Profile exists for that Person
3. Create a Someone to collect these identities

### Complete Example Flow:
```typescript
// 1. Create or find Person by email
const email = `${name.toLowerCase()}@${providerId.toLowerCase()}.local`;
const personId = await createPerson(email);

// 2. Create Profile
const profile = await ProfileModel.constructWithNewProfile(
    personId,
    ownerPersonId,
    'default'
);

// 3. Create Someone and add to contacts
const someone = await SomeoneModel.constructWithNewSomeone(
    name,
    profile.idHash
);
await leuteModel.addSomeoneElse(someone.idHash);

// 4. Create journal entry for audit trail
const journalEntry = {
    $type$: 'JournalEntry',
    $version$: 1,
    name: `identity-created-${Date.now()}`,
    timestamp: Date.now(),
    type: 'identity-created',
    data: {
        personId,
        profileId: profile.idHash,
        someoneId: someone.idHash,
        email
    }
};
```

## AI Integration

The model works seamlessly with AI entities:
- Each AI provider/model can have its own identity
- Multiple AI identities can be collected under a Someone
- Different profiles can represent different capabilities
- Maintains consistency with human identity management

### LLM-Specific Examples:

1. **Provider-Specific Identity**:
```typescript
// Creating an Anthropic Claude identity
const claudeIdentity = {
    email: 'claude@anthropic.local',
    name: 'Claude Assistant',
    provider: 'anthropic',
    capabilities: ['chat', 'completion']
};

// Creating an OpenAI GPT identity
const gptIdentity = {
    email: 'gpt4@openai.local',
    name: 'GPT-4',
    provider: 'openai',
    capabilities: ['chat', 'completion', 'embedding']
};
```

2. **Local Model Identity**:
```typescript
// Identity for a local LLaMA model
const llamaIdentity = {
    email: 'llama@local.local',
    name: 'LLaMA Local',
    provider: 'local',
    capabilities: ['chat'],
    backend: 'llama',
    modelPath: '/path/to/model.gguf'
};
```

3. **Multi-Model Collection**:
```typescript
// Someone collection containing multiple AI identities
const aiCollection = {
    name: 'AI Assistants',
    identities: [claudePersonId, gptPersonId, llamaPersonId],
    profiles: {
        [claudePersonId]: claudeProfileId,
        [gptPersonId]: gptProfileId,
        [llamaPersonId]: llamaProfileId
    }
};
```

## System Architecture

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│    Person    │     │   Profile    │     │   Someone    │
│  (Identity)  │────▶│  (Context)   │────▶│ (Collection) │
└──────────────┘     └──────────────┘     └──────────────┘
       ▲                    ▲                    ▲
       │                    │                    │
       │                    │                    │
       │                    │                    │
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│    Email     │     │ Capabilities │     │  Relations   │
│   Domain     │     │  Settings    │     │  Contacts    │
└──────────────┘     └──────────────┘     └──────────────┘
```

## Technical Representation

In the ONE system, identities can be referenced through:
```typescript
type PersonId = SHA256IdHash<Person>;
type ProfileId = SHA256IdHash<Profile>;
type SomeoneId = SHA256IdHash<Someone>;
```

Identity resolution is flexible:
```typescript
// Multiple ways to resolve identity
const personId = await someone.mainIdentity();  // Someone -> Person
const profile = await leuteModel.getMainProfile(personId);  // Person -> Profile
const someone = await leuteModel.getSomeone(personId);  // Person -> Someone
```

## Creating New Identities

### Adding People to Address Book

The most common use case is adding other people to your address book:

1. **Creating Someone Entry for Another Person**
   - Function: `createSomeoneWithDescription(leuteModel: LeuteModel, name: string, email?: string, imageHash?: SHA256Hash<BLOB>): Promise<SHA256IdHash<Person>>`
   - Creates a new Someone entry in your address book for another person
   - Example:
   ```typescript
   // Adding a new person to your address book
   const mainPersonId = await createSomeoneWithDescription(leuteModel, "John Doe", "john@example.com");
   ```

2. **Adding to Address Book**
   - After creating the Someone entry, it's automatically added to your address book
   - You can access all contacts using `useSomeonesPreview` hook:
   ```typescript
   const { someones } = useSomeonesPreview(leuteModel);
   // someones contains all contacts in your address book
   ```

### Managing Your Own Identity (Less Common)

These operations are typically done during initial setup or special circumstances:

1. **Creating Your Own Person Identity**
   - Function: `createPerson(email: string): Promise<SHA256IdHash<Person>>`
   - Creates your fundamental identity unit
   - Example:
   ```typescript
   const myPersonId = await createPerson("me@example.com");
   ```

2. **Creating Additional Profiles for Yourself**
   - Function: `createProfile(leuteModel: LeuteModel, someoneId: SHA256IdHash<Someone>, personId?: SHA256IdHash<Person>): Promise<ProfileModel>`
   - Creates additional profiles for different contexts
   - Example:
   ```typescript
   const me = await leuteModel.me(); // Get your Someone
   const newProfile = await createProfile(leuteModel, me.idHash, myPersonId);
   ```

### Checking Availability and Access

1. **Person Availability**
   - Use `leuteModel.getPersonName(personId)` to check if a Person exists and get their name
   - Example:
   ```typescript
   const name = leuteModel.getPersonName(personId);
   if (name) {
       // Person exists
   }
   ```

2. **Profile Access**
   - Use `someoneModel.mainProfile()` to get the main profile of a Someone
   - Use `ProfileModel.constructFromLatestVersion(profileId)` to load a specific profile
   - Example:
   ```typescript
   const mainProfile = await someoneModel.mainProfile();
   const specificProfile = await ProfileModel.constructFromLatestVersion(profileId);
   ```

3. **Someone Access**
   - Use `SomeoneModel.constructFromLatestVersion(someoneId)` to load a Someone
   - Use `leuteModel.me()` to get the current user's Someone
   - Example:
   ```typescript
   const someone = await SomeoneModel.constructFromLatestVersion(someoneId);
   const me = await leuteModel.me();
   ```

### Data Type Access

1. **Person Type**
   ```typescript
   type Person = {
       email: string;
       // Other properties as defined in @refinio/one.core/lib/recipes
   };
   ```

2. **Profile Type**
   ```typescript
   type ProfileDetails = {
       avatar?: string;
       personEmail: string;
       name: string;
       // Additional properties for profile information
   };
   ```

3. **Someone Type**
   ```typescript
   type SomeonePreview = {
       name: string;
       mainProfile: ProfileModel;
       model: SomeoneModel;
       email: string;
       avatar?: string;
   };
   ```

### Common Operations

1. **Adding to Contacts**
   ```typescript
   await leuteModel.addSomeoneElse(someone.idHash);
   ```

2. **Updating Profile Information**
   ```typescript
   await updateProfilePersonDescription(profile, profileDetails);
   await updateProfileCommunicationEndpoints(profile, profileDetails);
   await profile.saveAndLoad();
   ```

3. **Getting Someone Preview**
   ```typescript
   const preview = await buildSomeonePreview(leuteModel, someoneModel);
   ``` 
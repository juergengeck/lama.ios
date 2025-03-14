# Person, Profile, Someone, and Topic Management

This document outlines the detailed steps for creating and managing persons, profiles, someones, and topics in the system, as well as how to manage topic sequences.

## Table of Contents

1. [Entity Relationship Overview](#entity-relationship-overview)
2. [Creating a Person](#creating-a-person)
3. [Creating a Someone](#creating-a-someone)
4. [Creating a Profile](#creating-a-profile)
5. [Creating a Topic](#creating-a-topic)
6. [Managing Topic Sequences](#managing-topic-sequences)
7. [Persistence Flow](#persistence-flow)
8. [Person Description Types](#person-description-types)
9. [Reading Objects from Storage](#reading-objects-from-storage)
10. [Adding Contacts](#adding-contacts)

## Entity Relationship Overview

The system uses several related entities to represent users and communication:

- **Person**: Represents a user's identity in the system
- **Someone**: A container that can hold multiple Person identities
- **Profile**: A view/representation of a Person with specific details like name, avatar, etc.
- **Topic**: A conversation channel between users

The relationship hierarchy is:
- A Someone can contain multiple Person identities
- Each Person can have multiple Profiles
- Topics connect Profiles/Persons for communication

## Creating a Person

A Person is typically created as part of creating a Someone or directly through the LeuteModel.

### Programmatic Creation

```typescript
// A person is usually created when creating a Someone
const someoneId = await leuteModel.createSomeoneWithShallowIdentity(email);
const someone = await SomeoneModel.constructFromLatestVersion(someoneId);
const personId = await someone.mainIdentity(); // This is the person ID
```

## Creating a Someone

A Someone entity is a container that can hold multiple identities (Person entities). Creating a Someone typically also creates the main Person identity.

### UI Flow

1. Navigate to the Someone creation route (e.g., `/someone/create`)
2. Fill in the required information (name, email, optional avatar)
3. Submit the form to create the Someone

### Programmatic Creation

```typescript
// Basic creation
const someoneId = await leuteModel.createSomeoneWithShallowIdentity(email);

// Creation with description (name, email, optional avatar)
const someoneId = await createSomeoneWithDescription(
    leuteModel,
    name,
    email,
    imageHash // optional
);
```

The `createSomeoneWithDescription` utility function:
1. Creates a Someone with a shallow identity
2. Gets the Someone model
3. Gets the main profile
4. Adds person descriptions (name)
5. Adds profile image if provided
6. Adds email if provided
7. Saves the profile changes
8. Returns the main identity (Person ID)

## Creating a Profile

A Profile represents a specific view of a Person and belongs to a Someone. A Someone can have multiple profiles for different contexts.

### UI Flow

1. Navigate to the Profile creation route (e.g., `/profile/create/:someoneId`)
2. Select the Person identity if the Someone has multiple identities
3. Fill in the required profile information (name, email, optional avatar)
4. Submit the form to create the Profile

### Programmatic Creation

```typescript
// Create a profile for an existing Person
const profile = await leuteModel.createProfileForPerson(
    personId,
    undefined, // options
    someoneId
);

// Or create a profile with a new identity for the Someone
const profile = await leuteModel.createShallowIdentityForSomeone(someoneId);

// Using the utility function:
const profile = await createProfile(
    leuteModel,
    someoneId,
    personId // optional - if undefined, creates a new identity
);

// Update the profile with details
await updateProfilePersonDescription(profile, profileDetails);
await profile.saveAndLoad();
```

## Creating a Topic

Topics are conversation channels between users. There are several types of topics:

- One-to-one topics (between two persons)
- Group topics
- Everyone topics (system-wide)
- Glue topics (for system messages)

### Programmatic Creation

```typescript
// Create a one-to-one topic
const topic = await topicModel.createOneToOneTopic(myPersonId, otherPersonId);

// Create a group topic
const topic = await topicModel.createGroupTopic(groupName);

// System topics (usually created during initialization)
const everyoneTopic = await topicModel.createEveryoneTopic();
const glueTopic = await topicModel.createGlueTopic();
```

## Managing Topic Sequences

Topic sequences refer to the order and grouping of messages within a topic. The system handles messages in sequences based on the sender.

### Message Sequence Logic

Messages in a topic are grouped into sequences based on the author. A new sequence starts when:

- It's the first message in the topic
- The current message has a different author than the previous message

The sequence functionality helps in displaying messages in a chat-like interface, where consecutive messages from the same author are grouped together.

### Implementing Sequence Logic

```typescript
function isFirstMessageInSequence(index: number): boolean {
    return index > 0 
        ? messages[index].authorIdHash !== messages[index - 1].authorIdHash 
        : true;
}
```

This function determines if a message starts a new sequence by checking if it has a different author than the previous message, or if it's the first message.

### Topic Channel Settings

Topics can have various channel settings that affect how messages are handled:

```typescript
// Example channel settings
channelManager.setChannelSettingsMaxSize(topic.channel, 1024 * 1024 * 100); // 100MB
channelManager.setChannelSettingsAppendSenderProfile(topic.channel, true);
channelManager.setChannelSettingsRegisterSenderProfileAtLeute(topic.channel, true);
```

These settings control:
- Maximum channel size
- Whether to append sender profile information
- Whether to register sender profiles in the Leute system

## Persistence Flow

Understanding when entities are persisted to the database is crucial for managing the flow correctly:

### Someone Persistence

1. **Initial Creation**: When calling `leuteModel.createSomeoneWithShallowIdentity()`, the Someone object is immediately persisted to the database.

2. **Profile Association**: The main profile is automatically created and persisted as part of the Someone creation process.

3. **Updates**: After making changes to a Someone (like adding identities), you must call `await someoneModel.saveAndLoad()` to persist those changes.

### Profile Persistence

1. **Initial Creation**: Profiles are persisted when initially created through methods like `leuteModel.createProfileForPerson()` or `leuteModel.createShallowIdentityForSomeone()`.

2. **Updates**: After making changes to a Profile (like updating descriptions, adding communication endpoints, etc.), you must explicitly call `await profile.saveAndLoad()` to persist those changes.

   ```typescript
   // Example of updating and persisting profile changes
   profile.personDescriptions.push({$type$: 'PersonName', name: name});
   if (imageHash) {
       profile.personDescriptions.push({
           $type$: 'ProfileImage',
           image: imageHash
       });
   }
   await profile.saveAndLoad(); // This is when changes are actually saved to the database
   ```

3. **In UI Components**: In components like `ProfileCreate` and `CreateSomeone`, persistence occurs at the end of the workflow after all user inputs have been collected and processed.

### Topic Persistence

1. **Creation**: Topics are persisted immediately upon creation via methods like `topicModel.createOneToOneTopic()` or `topicModel.createGroupTopic()`.

2. **Channel Settings**: Channel settings are applied and persisted immediately when calling methods like `channelManager.setChannelSettingsMaxSize()`.

### Best Practices

- Always call `saveAndLoad()` after modifying an entity to ensure changes are persisted
- For bulk changes to an entity, make all changes before calling `saveAndLoad()` once
- Be aware that some creation methods persist immediately, while updates require explicit saving

## Person Description Types

Profiles store information about a person through a collection of PersonDescription objects. The system uses various PersonDescription types from the `@refinio/one.models/lib/recipes/Leute/PersonDescriptions.js` module.

### Common PersonDescription Types

1. **PersonName**: Stores the name of the person
   ```typescript
   const personName: PersonName = {
       $type$: 'PersonName',
       name: 'John Doe'
   };
   ```

2. **ProfileImage**: Stores the profile picture
   ```typescript
   const profileImage: ProfileImage = {
       $type$: 'ProfileImage',
       image: imageHash // SHA256Hash<BLOB>
   };
   ```

3. **PersonStatus**: Represents a status update for the person
   ```typescript
   const personStatus: PersonStatus = {
       $type$: 'PersonStatus',
       status: 'Available',
       timestamp: new Date()
   };
   ```

4. **OrganisationName**: Stores the organization name (if applicable)
   ```typescript
   const organisationName: OrganisationName = {
       $type$: 'OrganisationName',
       name: 'Example Corp'
   };
   ```

### Adding Person Descriptions

There are several approaches for adding person descriptions to a profile:

#### 1. Direct Addition

The simplest approach is to directly push a new description to the array:

```typescript
// Add a name description
profile.personDescriptions.push({
    $type$: 'PersonName', 
    name: 'John Doe'
});

// Add a profile image
profile.personDescriptions.push({
    $type$: 'ProfileImage',
    image: imageHash
});

// Remember to persist changes
await profile.saveAndLoad();
```

#### 2. Update or Add Pattern

For descriptions that should be unique per profile (like PersonName or ProfileImage), use a find-then-update-or-add pattern:

```typescript
// Find existing name description
const existingPersonName = profile.personDescriptions.find(
    desc => desc.$type$ === 'PersonName'
) as PersonName | undefined;

if (existingPersonName) {
    // Update existing
    existingPersonName.name = 'New Name';
} else {
    // Add new
    profile.personDescriptions.push({
        $type$: 'PersonName',
        name: 'New Name'
    });
}

// Remember to persist changes
await profile.saveAndLoad();
```

#### 3. Using Helper Functions

The system provides utility functions that handle the update-or-add pattern automatically:

```typescript
// This function handles finding, updating, or adding multiple description types
await updateProfilePersonDescription(profile, {
    name: 'John Doe',           // Updates or adds PersonName
    avatar: imageArrayBuffer,   // Updates or adds ProfileImage
    organisationName: 'Acme'    // Updates or adds OrganisationName
});

// The function handles persistence internally
```

The implementation of such a helper typically looks like:

```typescript
async function updateProfilePersonDescription(
    profile: ProfileModel,
    profileDetails: ProfileDetails
): Promise<void> {
    // Handle name
    const existingPersonName = profile.personDescriptions.find(
        personDescriptor => personDescriptor.$type$ === 'PersonName'
    ) as PersonName | undefined;

    if (existingPersonName) {
        existingPersonName.name = profileDetails.name;
    } else {
        profile.personDescriptions.push({
            $type$: 'PersonName',
            name: profileDetails.name
        });
    }

    // Handle image
    if (profileDetails.avatar) {
        const imageHash = await saveImageAsBLOB(profileDetails.avatar);
        const existingProfileImage = profile.personDescriptions.find(
            personDescriptor => personDescriptor.$type$ === 'ProfileImage'
        ) as ProfileImage | undefined;

        if (existingProfileImage) {
            existingProfileImage.image = imageHash;
        } else {
            profile.personDescriptions.push({
                $type$: 'ProfileImage',
                image: imageHash
            });
        }
    }

    // Handle other description types similarly...
}
```

#### 4. Time-Series Descriptions

For descriptions that represent a time series (like status updates), always add a new entry with a timestamp:

```typescript
// Add a new status update
profile.personDescriptions.push({
    $type$: 'PersonStatus',
    status: 'Available',
    timestamp: new Date()
});

// Later, add another status (don't replace the old one)
profile.personDescriptions.push({
    $type$: 'PersonStatus',
    status: 'Away',
    timestamp: new Date()
});

await profile.saveAndLoad();
```

When reading time-series descriptions, you typically want the most recent one:

```typescript
// Get all status descriptions
const allStatuses = profile.personDescriptions.filter(
    desc => desc.$type$ === 'PersonStatus'
) as PersonStatus[];

// Get the most recent status
const mostRecentStatus = allStatuses.reduce((latest, current) => 
    latest.timestamp > current.timestamp ? latest : current
);
```

### Retrieving Person Descriptions

To retrieve descriptions of a specific type:

```typescript
// Get all descriptions of a specific type
const personNames = profile.personDescriptions.filter(
    desc => desc.$type$ === 'PersonName'
) as PersonName[];

// Many profile models also have helper methods
const profileImages = profile.descriptionsOfType('ProfileImage');
```

### Managing PersonDescriptions

The Profile model contains an array of PersonDescription objects:

```typescript
profile.personDescriptions: PersonDescriptionTypes[]
```

This array can contain multiple descriptions of different types. When updating a profile:

1. **Adding a new description**:
   ```typescript
   profile.personDescriptions.push({
       $type$: 'PersonName', 
       name: 'John Doe'
   });
   ```

2. **Updating an existing description**:
   ```typescript
   const existingPersonName = profile.personDescriptions.find(
       desc => desc.$type$ === 'PersonName'
   ) as PersonName;
   
   if (existingPersonName) {
       existingPersonName.name = 'New Name';
   }
   ```

3. **Helper functions**:
   The system provides utility functions like `updateProfilePersonDescription()` which handle the logic of adding or updating descriptions:
   ```typescript
   await updateProfilePersonDescription(profile, {
       name: 'John Doe',
       avatar: imageArrayBuffer,
       personEmail: 'john@example.com'
   });
   ```

Remember to call `profile.saveAndLoad()` after modifying personDescriptions to persist the changes.

## Workflow Summary

1. **Create a Someone**: This creates a container with a main Person identity (persisted immediately)
2. **Create additional Profiles**: If needed, for different contexts (persisted on creation)
3. **Update Profiles with details**: Then save changes with `saveAndLoad()` (explicit persistence)
4. **Create Topics**: For communication between Persons (persisted immediately)
5. **Manage message sequences**: The system handles this automatically based on message author

Following this flow ensures proper user management, communication, and data persistence in the system.

## Reading Objects from Storage

Once objects are stored in the system, they can be retrieved using their hash. Different types of objects require different retrieval methods.

### Basic Object Retrieval

There are three main methods to read objects from storage depending on the type of object:

1. **For unversioned objects** (like message attachments, general objects):
   ```typescript
   import {getObject} from '@refinio/one.core/lib/storage-unversioned-objects.js';
   
   const object = await getObject(hash);
   ```
   
   For objects with a specific type:
   ```typescript
   import {getObjectWithType} from '@refinio/one.core/lib/storage-unversioned-objects.js';
   
   const typedObject = await getObjectWithType<MyType>(hash);
   ```

2. **For versioned ID objects** (like Person, Someone, Profile):
   ```typescript
   import {getIdObject} from '@refinio/one.core/lib/storage-versioned-objects.js';
   
   const idObject = await getIdObject(idHash);
   ```
   
   To get a specific version:
   ```typescript
   import {getObjectByIdHash} from '@refinio/one.core/lib/storage-versioned-objects.js';
   
   const versionedObject = await getObjectByIdHash(idHash);
   ```

3. **For binary data (BLOBs)** (like images, files):
   ```typescript
   import {readBlobAsArrayBuffer} from '@refinio/one.core/lib/storage-blob.js';
   
   const arrayBuffer = await readBlobAsArrayBuffer(blobHash);
   ```

### Model Object Retrieval

The system provides higher-level methods to load model objects with their functionality:

```typescript
// Load a Someone model with the latest version
const someone = await SomeoneModel.constructFromLatestVersion(someoneId);

// Load a Profile model with the latest version
const profile = await ProfileModel.constructFromLatestVersion(profileId);

// Load a Profile by specific fields
const specificProfile = await ProfileModel.constructFromLatestVersionByIdFields(
    personId,
    ownerId,
    profileId
);
```

These model constructors internally use the basic storage functions but also set up the model's methods and event listeners.

### Loading and Monitoring Someone Data Example

Here's an example of loading and monitoring Someone data for changes:

```typescript
function loadAndMonitorSomeoneData(
    someoneId: SHA256IdHash<Someone>,
    onData: (data: SomeoneData) => void,
    onError: (e: unknown) => void
): () => void {
    const someone = new SomeoneModel(someoneId);

    async function updateSomeoneData(): Promise<void> {
        try {
            await someone.loadLatestVersion();
            onData({
                identities: someone.identities(),
                profiles: await someone.profiles(),
                mainProfile: await someone.mainProfile()
            });
        } catch (e) {
            onError(e);
        }
    }

    updateSomeoneData().catch(console.error);
    return someone.onUpdate.listen(updateSomeoneData);
}
```

This function not only loads the Someone data but also sets up a listener to monitor for updates, returning an unsubscribe function.

### Best Practices

- Use the appropriate retrieval method based on the object type
- For model objects, use the model constructors (like `constructFromLatestVersion`) 
- Handle potential errors in loading, as objects might not exist or might be corrupt
- For objects that might change, consider using update listeners
- When loading binary data (BLOBs), be mindful of memory usage for large files 

## Adding Contacts

Contacts (Someone entities) can be added to the system in two ways: manually through the UI or automatically through message exchanges.

### Manual Contact Creation

Users can explicitly create new contacts through the UI:

```typescript
// Creating a contact manually
const createSomeone = async () => {
    // 1. Create a Someone entity with a shallow identity (Person)
    const someoneIdHash = await leuteModel.createSomeoneWithShallowIdentity();
    
    // 2. Load the created Someone model
    const someoneModel = await SomeoneModel.constructFromLatestVersion(someoneIdHash);
    
    // 3. Get the main profile of the Someone
    const profile = await someoneModel.mainProfile();
    
    // 4. Update the profile with details
    profile.personDescriptions.push({$type$: 'PersonName', name: 'Contact Name'});
    profile.communicationEndpoints.push({$type$: 'Email', email: 'contact@example.com'});
    
    // 5. Persist the changes
    await profile.saveAndLoad();
};
```

The UI for this functionality is typically accessed via an "Add Contact" button in the contacts list view.

### Automatic Contact Registration from Messages

The system can automatically register profiles of people who send messages as contacts:

```typescript
// In Topic Channel Settings (typically set during initialization)
channelManager.setChannelSettingsAppendSenderProfile(topic.channel, true);
channelManager.setChannelSettingsRegisterSenderProfileAtLeute(topic.channel, true);
```

These settings enable:
1. `setChannelSettingsAppendSenderProfile`: Attaches the sender's profile information to messages
2. `setChannelSettingsRegisterSenderProfileAtLeute`: Automatically adds the sender as a contact in the LeuteModel

When a message is received with an attached profile, the LeuteModel can register this profile as a contact if it doesn't already exist in the contacts list.

### Contact Storage and Retrieval

Contacts are stored in the system and can be retrieved in several ways:

```typescript
// Get all contacts (Someone objects)
const allContacts = await leuteModel.others();

// Specific contact retrieval
const specificContact = await SomeoneModel.constructFromLatestVersion(someoneId);

// Querying with filtering
const contactsIterator = leuteModel.someoneIterator({
    // Query options for filtering and pagination
    limit: 20,
    offset: 0,
    // Additional filter criteria...
});
```

The LeuteModel handles persistence of contacts internally. When adding a new contact (either manually or automatically), the model ensures the contact is properly stored and retrievable after system restarts. 
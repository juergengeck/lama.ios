# ONE.core Architecture and Implementation Overview

## Core Concepts

### Object System
- Implements an object system with versioned and unversioned objects
- Uses recipes to define object types and their properties
- Uses microdata format for object serialization (`<div itemscope itemtype="//refin.io/TYPE">`)
- Implements cryptographic security with hashing and encryption
- Deliberately avoids cyclic dependencies through careful module design
- Uses virtual attributes to differentiate ID objects from regular objects (`data-id-object="true"`)
- Content-addressed storage where object IDs are derived from content hash
- Maintains separation between object identity (ID hash) and current state (object hash)

### Type System
- Strong TypeScript integration through declaration merging
- Uses ambient module namespaces for type definitions (`@OneObjectInterfaces`, `@OneCoreTypes`)
- Supports three main interface categories:
  - OneUnversionedObjectInterfaces
  - OneVersionedObjectInterfaces
  - OneIdObjectInterfaces (special case for ID-only properties)
- Provides extensive type validation and conversion utilities
- Supports extension through declaration merging in application code
- Type-safe references using generics (`SHA256IdHash<T>`)
- Recipe-based type validation during object serialization
- Strict property type checking against recipe definitions
- Rule inheritance allows composition and reuse in recipe definitions

### Instance Management
- Single instance per JavaScript runtime environment (architectural constraint)
- Handles initialization with options for:
  - Name, email, and secret
  - Storage configuration
  - Encryption settings
  - Recipe management
  - Reverse map types
- Implements secure keychain management
- Solves initialization paradox for instance ID hash calculation
- Supports platform-specific storage implementations
- Manages recipe registration for the current instance
- Provides global access to instance metadata through module-level variables
- Guards against multiple instances in the same JavaScript runtime

### Value Types
- Primitive Types:
  - StringValue (with optional RegExp validation)
  - IntegerValue (with optional min/max)
  - NumberValue (with optional min/max)
  - BooleanValue
  - StringifiableValue (for complex values that serialize to strings)
- Reference Types:
  - ReferenceToObj (with type constraints via allowedTypes Set)
  - ReferenceToId (with versioned type constraints)
  - ReferenceToClob (UTF-8 content)
  - ReferenceToBlob (binary content)
- Collection Types:
  - MapValue (with key/value type constraints)
  - BagValue (multiset implementation allowing duplicates)
  - ArrayValue (ordered collection)
  - SetValue (unique items)
- Nested Object Type:
  - ObjectValue (for complex nested structures with rules array)

### Object Serialization
- Objects are converted to microdata format for storage
- Properties must be direct (own) properties on the object
- Properties without `optional: true` in recipes are strictly required
- Missing required properties trigger M2O-PD1 error during serialization
- Property types must match recipe definitions exactly
- Boolean properties must be directly set as boolean values
- Nested objects should be structured exactly as defined in recipe
- Special care needed for properties that might appear in prototype chain
- JavaScript object spread operations can cause property inheritance issues
- Microdata format has precise syntax requirements for consistent hashing:
  - No unnecessary whitespace
  - Exact ordering of properties based on recipe
  - HTML entity escaping for special characters
  - Specific tag structure for different value types

## Platform Support
- Supports multiple platforms:
  - Node.js (default)
  - Browser
  - React Native
  - Expo
  - Expo-Mock (Node.js-based implementation that mimics Expo)
- Platform-specific implementations in system/ directory
- Build process adapts to target platform
- Platform-specific storage and encryption implementations
- Platform detection at runtime in system/platform.ts
- QUIC transport implementation for supported platforms

## Key Features

### Storage
- Flexible storage backend
- Optional encryption for file names and contents
- Supports hierarchical storage with configurable subdirectory depth (nHashCharsForSubDirs)
- Platform-specific storage implementations
- Handles storage initialization timeouts (especially for browsers)
- Content-addressed system where object IDs are SHA256 hashes of content
- Versioned object storage with version tracking through VersionNode objects
- Support for ID objects and reference integrity
- Cache mechanisms for efficient ID hash lookup
- Supports BLOB and CLOB storage for binary and text content

### Security
- Cryptographic hashing for object identification
- Support for encryption key pairs (person and instance level)
- Secure keychain management
- Access control through owner and permissions
- Storage encryption on supporting platforms
- Platform-specific encryption implementations
- Normalized secrets for consistent security operations

### Object Management
- Recipe-based object definition
- Version control for objects through VersionHead, VersionNodeChange, and VersionNodeMerge objects
- ID object support with virtual attributes (`data-id-object="true"`)
- Reverse map functionality with configurable types and properties
- Microdata conversion utilities (object-to-microdata and microdata-to-object)
- Immutable object tracking support through createReadonlyTrackingObj
- Object creation validation against recipes
- Type-safe reference handling with SHA256Hash and SHA256IdHash
- Support for versioned and unversioned objects
- CRDT support with merging capabilities
- Rule inheritance for recipe composition

### Relationship Management
- Object relationships are maintained through independent but related entities:
  - **Person**: Represents an identity with a unique email address - the fundamental identity unit in the system
  - **Someone**: Container that manages one or more identities (Person objects), serving as the social entity representation
  - **Profile**: Contains display information for a Person (name, avatar, etc.), always associated with a specific Person

- **Critical Understanding of Object Relationships**:
  - These three object types (Person, Someone, Profile) form the foundation of the identity system
  - Each object type exists independently in the content-addressed storage system
  - Objects reference each other by ID, but the existence of one does not guarantee the existence of related objects
  - The system does NOT automatically create or maintain these relationships - explicit creation of each object is required
  - References between objects can become invalid if objects are not properly created in sequence
  - Many API calls will silently fail or return unexpected results if relationship integrity is not maintained
  - No automatic reference management or garbage collection occurs in the system
  - The association between Person and Someone is established through explicit metadata

- **Proper Object Creation Sequence**:
  1. Create a Person object (fundamental identity)
  2. Create a Profile for this Person (display information)
  3. Create a Someone object that references this Profile and associates with the Person
  4. Add the Someone to contacts if needed (for visibility in the Leute model)
  5. Verify data integrity by retrieving the Someone using the Person ID

- **Common Implementation Errors**:
  - **API Misunderstanding**: Assuming `addSomeoneElse(personId)` creates a Someone (it doesn't - it only adds an ID to a list)
  - **Existence Assumptions**: Assuming a Someone exists because a Person exists (completely independent objects)
  - **Automatic Creation Assumptions**: Expecting the system to auto-create dependent objects (it never does)
  - **Type Confusion**: Treating Person IDs and Someone IDs as interchangeable (they are distinct types)
  - **Error Suppression**: Implementing retry mechanisms or fallbacks instead of fixing underlying issues
  - **Missing Verification**: Not verifying data integrity after object creation
  - **Silent Failures**: Many API calls return undefined or fail silently when relationships are invalid
  - **Force-casting Types**: Attempting to work around type safety by force-casting between different ID types

- **Implementing Robust Creation Patterns**:
  - Always handle the case where a Person exists but no Someone exists for it
  - When creating a Someone for an existing Person, follow these exact steps:
    1. Create a Profile for the Person
    2. Create a Someone that references this Profile
    3. Add the Someone to contacts
    4. Verify the Someone can be retrieved by Person ID
  - For new Persons, use the `createSomeoneWithShallowIdentity(email)` helper which:
    1. Creates a new Person with the given email
    2. Creates a Profile for this Person
    3. Creates a Someone that references this Profile
    4. Associates the Someone with the Person
  - Always verify objects exist before attempting to use them
  - Use explicit error handling with descriptive messages that identify the specific failure point
  - Collect diagnostic information to track the sequence of operations
  - Implement comprehensive data integrity verification after creation operations

### Example: Comprehensive Contact Creation Pattern

```typescript
/**
 * Properly creates a contact in the Refinio ONE system, handling all edge cases.
 * This demonstrates the correct approach to creating and managing object relationships.
 * 
 * @param email Email address for the contact
 * @param displayName Display name for the contact profile
 * @returns The Person ID of the created or existing contact
 */
async function createContact(email: string, displayName: string): Promise<SHA256IdHash<Person>> {
  // Create a diagnostic tracking object for monitoring the process
  const diagnosticInfo = {
    email,
    steps: [] as string[],
    objectIds: {} as Record<string, string>,
    startTime: Date.now()
  };
  
  try {
    // 1. Check if Person exists - ALWAYS check existence before creation
    diagnosticInfo.steps.push('Checking if Person exists');
    let personId: SHA256IdHash<Person>;
    const personExists = await doesPersonExistByEmail(email);
    
    if (personExists) {
      // Get the existing Person - never treat existing objects as errors
      personId = await getPersonIdByEmail(email);
      diagnosticInfo.objectIds.personId = personId;
      console.log(`Person already exists with ID: ${personId}, using existing person`);
      diagnosticInfo.steps.push('Using existing Person');
    } else {
      // Create a new Person only if one doesn't exist
      personId = await createPerson(email);
      diagnosticInfo.objectIds.personId = personId;
      console.log(`Created new Person with ID: ${personId}`);
      diagnosticInfo.steps.push('Created new Person');
    }
    
    // 2. Check if Someone exists for this Person - ALWAYS verify relationship integrity
    diagnosticInfo.steps.push('Checking if Someone exists for Person');
    let someone;
    try {
      someone = await leuteModel.getSomeone(personId);
      console.log('Someone object already exists, using it');
      diagnosticInfo.steps.push('Using existing Someone');
      diagnosticInfo.objectIds.someoneId = someone.idHash;
    } catch (err) {
      // Someone doesn't exist for this Person - must create it properly
      console.log('No Someone object exists for this Person, creating one');
      diagnosticInfo.steps.push('No Someone found, creating new one');
      
      if (personExists) {
        // The CRITICAL case: Person exists but Someone doesn't
        // This requires an explicit creation sequence to maintain data integrity
        diagnosticInfo.steps.push('Creating Someone for existing Person');
        
        // Import necessary modules
        const ProfileModelImport = await import('@refinio/one.models/lib/models/Leute/ProfileModel.js');
        const SomeoneModelImport = await import('@refinio/one.models/lib/models/Leute/SomeoneModel.js');
        
        // Step A: Create a Profile for the existing Person
        console.log(`Creating profile for Person ID: ${personId}`);
        diagnosticInfo.steps.push('Creating Profile for Person');
        const profileModule = ProfileModelImport.default;
        const newProfile = await profileModule.constructWithNewProfile(
          personId,
          leuteModel.myMainIdentity(), // Owner's ID
          'default' // Profile name
        );
        console.log(`Created profile with ID: ${newProfile.idHash}`);
        diagnosticInfo.steps.push('Profile created');
        diagnosticInfo.objectIds.profileId = newProfile.idHash;
        
        // Step B: Create a Someone object with this Profile
        console.log(`Creating new Someone with profile ID: ${newProfile.idHash}`);
        diagnosticInfo.steps.push('Creating Someone with Profile');
        const someoneModule = SomeoneModelImport.default;
        const newSomeone = await someoneModule.constructWithNewSomeone(
          undefined, // Let the system generate an ID
          newProfile.idHash
        );
        console.log(`Created Someone with ID: ${newSomeone.idHash}`);
        diagnosticInfo.steps.push('Someone created');
        diagnosticInfo.objectIds.someoneId = newSomeone.idHash;
        
        // Step C: Add the Someone to contacts
        console.log(`Adding Someone to contacts with ID: ${newSomeone.idHash}`);
        diagnosticInfo.steps.push('Adding Someone to contacts');
        await leuteModel.addSomeoneElse(newSomeone.idHash);
        console.log(`Added Someone to contacts`);
        diagnosticInfo.steps.push('Someone added to contacts');
        
        // Step D: VERIFY the Someone can be retrieved by Person ID
        // This step is essential to confirm data integrity
        console.log(`Verifying Someone can be retrieved by Person ID: ${personId}`);
        diagnosticInfo.steps.push('Verifying Someone retrieval by Person ID');
        someone = await leuteModel.getSomeone(personId);
        
        // Fail explicitly if verification fails - no fallbacks
        if (!someone) {
          console.error(`DATA INTEGRITY ERROR: Created a Someone object but cannot retrieve it by Person ID`);
          console.error(`Diagnostic info:`, JSON.stringify(diagnosticInfo, null, 2));
          throw new Error(
            `Data integrity error: Someone object created (ID: ${newSomeone.idHash}) ` +
            `but cannot be retrieved using Person ID: ${personId}. ` +
            `This suggests the identity association is not correctly established.`
          );
        }
        
        console.log(`Successfully verified Someone for Person ${personId}`);
        diagnosticInfo.steps.push('Someone successfully verified');
      } else {
        // For new Persons, use createSomeoneWithShallowIdentity which handles all steps
        console.log(`Using createSomeoneWithShallowIdentity for new Person with email: ${email}`);
        diagnosticInfo.steps.push('Using createSomeoneWithShallowIdentity');
        
        // This helper method creates and associates everything properly
        const someoneId = await leuteModel.createSomeoneWithShallowIdentity(email);
        console.log(`Created Someone with ID: ${someoneId}`);
        diagnosticInfo.steps.push('Someone created with shallow identity');
        diagnosticInfo.objectIds.someoneId = someoneId;
        
        // ALWAYS verify afterwards - never assume success
        console.log(`Verifying Someone can be retrieved by Person ID: ${personId}`);
        diagnosticInfo.steps.push('Verifying Someone retrieval');
        someone = await leuteModel.getSomeone(personId);
        
        if (!someone) {
          // This is a serious system error that must be addressed
          console.error(`SYSTEM ERROR: createSomeoneWithShallowIdentity succeeded but getSomeone failed`);
          console.error(`Diagnostic info:`, JSON.stringify(diagnosticInfo, null, 2));
          throw new Error(
            `System error: createSomeoneWithShallowIdentity succeeded (someone ID: ${someoneId}) ` +
            `but getSomeone(${personId}) failed. This indicates a possible inconsistency in the ` +
            `Leute model implementation or data corruption.`
          );
        }
        
        console.log(`Successfully verified Someone for new Person ${personId}`);
        diagnosticInfo.steps.push('Someone successfully verified');
      }
    }
    
    // 3. Get or create Profile - ALWAYS handle both cases
    diagnosticInfo.steps.push('Checking for Profile');
    let profile;
    try {
      // Try to get existing profile
      profile = await someone.mainProfile();
      console.log('Using existing profile');
      diagnosticInfo.steps.push('Using existing Profile');
      diagnosticInfo.objectIds.mainProfileId = profile.idHash;
    } catch (err) {
      // Create profile if it doesn't exist
      console.log('No existing profile found, creating new one');
      diagnosticInfo.steps.push('Creating new Profile');
      profile = await someone.createProfile('default-profile', personId, await leuteModel.myMainIdentity());
      console.log(`Created new profile with ID: ${profile.idHash}`);
      diagnosticInfo.steps.push('Profile created');
      diagnosticInfo.objectIds.mainProfileId = profile.idHash;
    }
    
    // 4. Update profile properties - ALWAYS update existing objects instead of failing
    console.log(`Updating profile display name to: ${displayName}`);
    diagnosticInfo.steps.push('Updating Profile properties');
    profile.displayName = displayName;
    await profile.saveAndLoad();
    console.log('Profile updated successfully');
    diagnosticInfo.steps.push('Profile updated successfully');
    
    // Operation complete successfully
    console.log(`Contact creation/update completed successfully in ${Date.now() - diagnosticInfo.startTime}ms`);
    return personId;
  } catch (error) {
    // Provide comprehensive diagnostic information on failure
    console.error(`Error in contact creation process: ${error.message}`);
    console.error(`Diagnostic information:`, JSON.stringify(diagnosticInfo, null, 2));
    console.error(`Process failed at step: ${diagnosticInfo.steps[diagnosticInfo.steps.length - 1]}`);
    console.error(`Time spent before failure: ${Date.now() - diagnosticInfo.startTime}ms`);
    throw error; // Rethrow to allow higher-level handling
  }
}

### Key Principles for Working with Refinio ONE Object Relationships:

1. **Explicit Creation**: Never assume the system automatically creates related objects
2. **Existence Checking**: Always check if objects exist before attempting to create them
3. **Handle Existing Objects**: Treat existing objects as a normal condition, not an error
4. **Complete Creation Chain**: Create all objects in the proper sequence
5. **Reference Management**: Maintain proper references between objects
6. **Type Safety**: Respect type distinctions between different ID types
7. **Verification**: Always verify data integrity after object creation
8. **Diagnostic Tracking**: Implement detailed diagnostic tracking to pinpoint issues
9. **Precise Error Messages**: Use clear error messages that identify exactly what went wrong
10. **No Fallbacks**: Fail explicitly when object creation or retrieval fails instead of implementing workarounds

### Common Operations and Their Requirements:

| Operation | Required Object Chain | Essential Steps |
|-----------|----------------------|----------------|
| Create contact | Person → Someone → Profile | Create each object in sequence, verify after each step |
| Send message | Person + Someone + Profile | Verify complete chain exists before attempting to send |
| Add to group | Someone (with valid Person) | Ensure Someone exists before adding to group |
| Update profile | Profile (with valid Person) | Verify Profile exists before updating properties |
| Read message | Person (with valid Someone) | Verify relationships before attempting to read |

### Technical Architecture Notes on Object Relationships:

- **Storage System**: All objects are stored in a content-addressed system where IDs are derived from object content
- **Object References**: Objects reference each other by ID, not by direct containment
- **ID Derivation**: IDs are SHA256 hashes of the object content, making them immutable
- **Reference Integrity**: No automatic reference management or garbage collection occurs
- **ID Types**: Type safety is maintained through TypeScript's generic type system (`SHA256IdHash<T>`)
- **Object Lifetime**: Objects exist independently of their references - removing a reference does not delete the object
- **Identity Association**: The association between Person and Someone is established and maintained by explicit metadata

## Development Guidelines

### TypeScript Integration
1. Create platform-specific .d.ts files
2. Use ambient module namespace '@OneCoreTypes'
3. Implement required interfaces for object types
4. Configure tsconfig.json for proper module resolution
5. Leverage declaration merging for extensions

### Best Practices
1. Avoid cyclic imports
2. Use explicit type imports
3. Maintain platform compatibility
4. Follow error handling patterns
5. Implement proper testing
6. Use immutable patterns where appropriate
7. Handle platform-specific implementations carefully
8. Ensure proper object relationship management (Person, Someone, Profile)
9. Fix root causes instead of implementing workarounds

### Troubleshooting Property Serialization
1. **Recipe Compliance**: Ensure objects exactly match recipe structure
2. **Direct Properties**: Set required properties directly, not through spread operators
3. **Complete Objects**: Create complete objects that include all required fields
4. **Type Correctness**: Ensure property types match recipe definitions (e.g., boolean, not string)
5. **Error Diagnosis**: M2O-PD1 indicates missing required properties in serialization
6. **Check Properties**: Use `Object.hasOwnProperty.call(obj, 'propName')` to verify properties are directly on the object
7. **Nested Objects**: For complex objects, create nested structures exactly as defined in recipe
8. **Avoid Inheritance**: Use simple objects without complex prototype chains
9. **Follow Patterns**: Check other models for examples of proper object creation
10. **Debugging**: Log object properties before serialization to verify visibility

#### Common Error Codes
- **M2O-PD1**: Value for property is missing but there is no "optional" flag
- **O2M-COBJ2**: Unknown properties in an object
- **M2O-PVAL1**: Value violates constraints defined in recipe
- **SVO-SO2**: Non-versioned object passed to storeVersionedObject
- **IN-INIT1**: Attempted to initialize instance when one already exists
- **IN-INIT2**: Encryption requested without providing a secret
- **UO-TFM1**: Invalid microdata format - type string is empty

### Troubleshooting Relationship Management
1. **Verify object existence**: Don't assume one object type exists just because a related object exists
2. **Proper creation flow**: Follow the correct sequence to create related objects
3. **Model helper methods**: Use existing helper methods like `createSomeoneWithShallowIdentity`
4. **Independent verification**: Check that each object type (Person, Someone, Profile) exists before using it
5. **Type safety**: Respect the type system and avoid force-casting between different ID types
6. **Check model implementation**: Review one.leute and one.models implementations for guidance
7. **Avoid assumptions**: Never assume one method automatically calls another method
8. **Handle pre-existing objects**: Pre-existing objects are not error conditions - they are normal scenarios that should be handled gracefully:
   - If `createPerson` fails with "already exists", use `getObjectByIdHash` to retrieve the existing Person
   - If a Person exists but Someone doesn't, create the Someone for the existing Person
   - If both Person and Someone exist, use them instead of creating new ones
   - Update properties of existing objects rather than failing the operation
   - Implement proper "get or create" patterns for all object types

## Dependencies
- Node.js v16.x.x or higher
- TypeScript for type definitions
- Platform-specific dependencies based on target
- Careful management of runtime dependencies

## Documentation
- JSDoc comments in source code
- API documentation in ./doc/API/
- Online documentation at docs.refinio.one
- Platform-specific documentation for implementations
- Detailed type definitions and interfaces

## Testing
- Platform-specific test suites
- Browser and Node.js test environments
- Test against lib/ directory builds
- Comprehensive type checking

## Integration Notes
1. Set platform before installation
2. Configure TypeScript properly
3. Implement required interfaces
4. Follow platform-specific guidelines
5. Maintain compatibility with core patterns
6. Handle storage initialization properly
7. Manage security features appropriately 
8. Understand object relationships and their management


Please read 

one.core/src/recipes.ts, 
one.core/src/instance.ts, 
one.core/src/util/object.ts
one.core/src/object-to-microdata.ts
one.core/src/storage-versioned-objects.ts

especially the comments for more details.

### Error Handling Practices in Refinio ONE

The Refinio ONE architecture requires specific approaches to error handling that differ from traditional defensive programming patterns:

1. **Fail Fast, Fail Explicitly**
   - In a controlled development environment, errors should surface immediately
   - Each failure should provide specific, actionable error messages
   - Errors should clearly identify which component failed and why
   - Include diagnostic context with every error (object IDs, operation steps, etc.)

2. **No Fallbacks for Critical Operations**
   - Do not implement fallback behaviors that mask underlying issues
   - Never silently recover from unexpected conditions
   - Throw explicit errors instead of attempting workarounds
   - Exception: Only implement fallbacks when handling known edge cases in production

3. **Data Integrity Verification**
   - Always verify data integrity after creation operations
   - Check that objects can be retrieved by their expected relationships
   - Implement explicit assertion checks for object existence
   - Throw clear error messages if data integrity is compromised

4. **Diagnostic Information Collection**
   - Implement comprehensive diagnostic tracking in complex operations
   - Record the sequence of steps, object IDs, and timestamps
   - Log diagnostic information at every significant step
   - Include complete diagnostic context with thrown errors

5. **Type Safety and Validation**
   - Always respect the type system distinctions between different ID types
   - Validate input parameters before performing operations
   - Use explicit type assertions only when you can guarantee correctness
   - Add runtime checks to complement static type checking

### Implementation Details from Source Code

1. **Object Serialization (object-to-microdata.ts)**
   - Microdata format requires precise syntax for consistent hashing
   - No unnecessary whitespace to ensure deterministic output
   - Object properties ordered according to recipe definition
   - Special character escaping using HTML entities
   - Different serialization formats for different value types (primitives, references, collections)
   - ID objects include special attributes to differentiate from regular objects

2. **Instance Management (instance.ts)**
   - Single instance per JavaScript runtime enforced through module variables
   - Solution to the "initialization paradox" (need ID hash to initialize storage but need storage to access objects)
   - Clear lifecycle management with closeInstance and closeAndDeleteCurrentInstance
   - Platform-specific storage initialization with appropriate timeout handling
   - Management of recipe registration and reverse map type configuration

3. **Object System (util/object.ts)**
   - Clear differentiation between object hash and ID object hash
   - Virtual attributes for ID objects (`data-id-object="true"`)
   - Efficient microdata format parsing and type extraction
   - Read-only tracking object pattern for immutable references
   - Type safety through generics and specific hash types

4. **Storage System (storage-versioned-objects.ts)**
   - Versioned object storage with object history tracking
   - ID object support for consistent reference handling
   - Event-based notification of object changes
   - Proper error handling for missing objects
   - Integration with reverse map updating for efficient lookups
   - Transaction-like patterns for ensuring data consistency

5. **Type System (recipes.ts)**
   - Comprehensive type definitions for all value types
   - Recipe-based schema definition for object types
   - Declaration merging for extending the type system
   - Distinction between versioned, unversioned, and ID objects
   - Support for complex nested structures with validation
   - Reference type constraints for maintaining object relationships
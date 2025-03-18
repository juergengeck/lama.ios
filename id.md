# Contact and Identity Management in Lama

## Core Principles

The contact and identity management in Lama follows the Refinio ONE object relationship model. This document outlines the correct approach for managing contacts, ensuring compatibility with the one.leute reference implementation.

## Object Relationship Hierarchy

The core objects in the identity system have the following relationship:

1. **Person**: The foundational identity object
2. **Profile**: Contains descriptive information about a Person
3. **Someone**: Represents a contact in the system
4. **Contacts List**: Collection of Someone objects accessible via LeuteModel

## Correct Creation Sequence

When working with contact objects, always maintain the following creation sequence:

```
Person → Profile → Someone → Add to contacts
```

### Detailed Steps

1. **Create a Person object** (either directly or via API)
2. **Create a Profile** for the Person using `ProfileModel.constructWithNewProfile`
3. **Create a Someone object** with `SomeoneModel.constructWithNewSomeone`
4. **Add the Someone to contacts** with `leuteModel.addSomeoneElse(someone.idHash)`

## Implementation Guidelines

### Contact Creation

```typescript
// 1. Create a Person (already exists if we're working with an existing contact)
const person = await createPerson(); // Or retrieve existing Person

// 2. Create a Profile for the Person
const profileModel = await ProfileModel.constructWithNewProfile(person.idHash);

// 3. Create a Someone object
const someoneModel = await SomeoneModel.constructWithNewSomeone(profileModel);

// 4. Add the Someone to contacts
await leuteModel.addSomeoneElse(someoneModel.idHash);

// 5. Verify the contact was added properly
const verifiedSomeone = await leuteModel.getSomeone(someoneModel.idHash);
if (!verifiedSomeone) {
  throw new Error('Failed to add contact');
}
```

### Contact Retrieval

```typescript
// Get all contacts
const contacts = await leuteModel.others();

// Get the current user
const me = await leuteModel.me();

// Get a specific contact
const someone = await leuteModel.getSomeone(personId);
```

### Contact Persistence

To ensure contacts are properly persisted:

1. **Always use the official API methods** for adding contacts
2. **Verify data after creation** to ensure it was properly saved
3. **Use the saveLeuteState mechanism** after making changes:

```typescript
// After adding or modifying contacts, ensure persistence
await saveLeuteState();

// Implementation of saveLeuteState
async function saveLeuteState() {
  if (typeof leuteModel.saveAndLoad === 'function') {
    await leuteModel.saveAndLoad();
  } else if (typeof leuteModel.save === 'function') {
    await leuteModel.save();
  }
}
```

## Common Pitfalls to Avoid

1. **Direct Modification**: Never modify the underlying leute.other array directly
2. **Missing Steps**: Don't skip any steps in the creation sequence
3. **Implicit Assumptions**: Don't assume a Someone exists just because a Person exists
4. **Error Handling**: Always handle the case where objects don't exist as expected
5. **Premature Optimization**: Don't implement workarounds - fix the root cause of any issues

## Integrity Verification

After contact operations, verify integrity with:

```typescript
// Verify a specific contact exists
const verification = await leuteModel.getSomeone(personId);
if (!verification) {
  console.error('Contact verification failed');
}

// Verify all contacts loaded correctly
const allContacts = await leuteModel.others();
console.log(`Loaded ${allContacts.length} contacts`);
```

## Compatibility with one.leute

The one.leute application loads contacts using the same core methods:

```typescript
// In one.leute/src/hooks/contact/someoneHooks.ts
const someoneModels = [...(await leuteModel.others())];
const me = await leuteModel.me();
```

For maximum compatibility, ensure:

1. The `leuteModel.others()` method returns all contacts consistently
2. Contact objects have the expected structure and properties
3. The persistence mechanism saves contacts in a format that both applications can read

## Debugging Contact Issues

If contacts aren't persisting properly:

1. Check that the creation sequence is being followed correctly
2. Verify the `leuteModel` is being properly initialized
3. Ensure `saveAndLoad()` or equivalent is being called after changes
4. Look for error messages during the save process
5. Verify the underlying storage is working correctly

By following these guidelines, you'll ensure reliable contact management that remains compatible with the one.leute reference implementation. 
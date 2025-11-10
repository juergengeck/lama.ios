# Group Chat CHUM Sync Bug

## Summary

Group chat test fails during CHUM synchronization with microdata parsing error. The HashGroup object (unversioned) is incorrectly being parsed as an IdObject when received by Bob/Charlie.

## Error Message

```
M2O-PH1: This does not look like valid ONE microdata (isIdObj is true): <div itemscope itemtype="//refin.io/HashGroup"><ul itemprop="members"><li>...</li></ul></div>
```

## Root Cause

**one.core CHUM bug**: When a versioned object (Group) references an unversioned object (HashGroup) via `referenceToObj`, CHUM incorrectly treats the child reference as an **IdObject** instead of a regular **unversioned object**.

### Object Model

- **HashGroup**: Unversioned object (no `isId` properties)
  - Declared in `OneUnversionedObjectInterfaces`
  - Microdata format: `<span itemscope itemtype="//refin.io/HashGroup">`

- **Group**: Versioned object (`isId: true` on `name` property)
  - Declared in `OneVersionedObjectInterfaces`
  - References HashGroup via: `hashGroup: SHA256Hash<HashGroup>`
  - Recipe uses `referenceToObj` type with `allowedTypes: new Set(['HashGroup'])`

### What Happens

1. Alice creates Group object → stores HashGroup as unversioned object
2. TopicGroupManager correctly calls `storeUnversionedObject(hashGroup)`
3. Group object stores with `hashGroup` property pointing to HashGroup hash
4. CHUM starts syncing Group to Bob/Charlie
5. **BUG**: When CHUM processes `hashGroup` child reference, it incorrectly marks it as IdObject type
6. Bob/Charlie receive instruction to fetch HashGroup as IdObject
7. Bob/Charlie call `client.getIdObject(hash)` → expect `data-id-object="true"` attribute
8. HashGroup microdata lacks `data-id-object="true"` → parser throws M2O-PH1 error

## Code Locations

### Type Declarations
- packages/one.core/lib/recipes.d.ts:45 - HashGroup in OneUnversionedObjectInterfaces
- packages/one.core/lib/recipes.d.ts:3 - Group in OneVersionedObjectInterfaces

### Recipe Definitions
- packages/one.core/src/recipes.ts:1268 - HashGroup recipe (no isId properties)
- packages/one.core/src/recipes.ts:1286 - Group recipe (isId: true on name)
- packages/one.core/src/recipes.ts:1294 - hashGroup property uses referenceToObj

### CHUM Code
- packages/one.core/src/chum-exporter-service.ts:210 - getIdObject service
- packages/one.core/src/chum-importer.ts:384 - fetchIdObjectWithChildren
- packages/one.core/src/microdata-to-object.ts - Parser that throws M2O-PH1

## Test Case

Location: `/Users/gecko/src/lama/test-group-chat.js`

### Flow:
1. Start 3 instances (Alice, Bob, Charlie)
2. Establish P2P connections (all pairs)
3. Alice creates group with all 3 participants → creates Group + HashGroup
4. Alice creates AffirmationCertificate for Group
5. Alice grants access to all participants
6. **FAILS HERE**: CHUM tries to sync Group → HashGroup parsing error on Bob/Charlie

### Debug Output:
```
[CHARLIE] 🔍 [determineAccessibleHashes] Found 0 HashGroups for person 9cc266f5
[CHARLIE] 🔍 [determineAccessibleHashes] Total 0 Groups containing person, objectFilter=false
M2O-PH1: This does not look like valid ONE microdata (isIdObj is true): <div itemscope itemtype="//refin.io/HashGroup">...
```

## Expected Behavior

When Group references HashGroup:
1. CHUM should identify `hashGroup` as `referenceToObj` (not `referenceToId`)
2. CHUM should fetch HashGroup using `GET_OBJECT` service (not `GET_ID_OBJECT`)
3. Bob/Charlie should parse HashGroup with `isIdObj=false`
4. HashGroup should be stored as unversioned object

## Impact

- **Blocks group chat**: Cannot sync Group objects via CHUM
- **Affects all unversioned references**: Any versioned object referencing unversioned object will fail
- **Pre-existing one.core bug**: Not specific to lama implementation

## Workaround

None currently. This requires fixing one.core's CHUM importer logic for handling `referenceToObj` types.

## Next Steps

1. Debug CHUM child reference encoding in chum-exporter-service.ts
2. Check how `referenceToObj` vs `referenceToId` are distinguished in child arrays
3. Fix CHUM importer to correctly identify unversioned object references
4. Add test for versioned → unversioned object references in one.core test suite

## Related Files

- test-group-chat.js - Integration test (fails)
- test-group-chat-instance.js - Worker process
- chat.core/models/TopicGroupManager.ts - Group/HashGroup creation
- packages/one.core/src/recipes.ts - Object type definitions

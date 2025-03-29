# Channels in ONE

Channels are a fundamental part of the ONE system, providing a way to store and share objects between users. This document explains how channels work, their structure, and how to use them.

## Channel Structure

### Channel Creation
Channels are created using the `ChannelManager` class:

```typescript
// Create a new channel
await channelManager.createChannel(channelId, owner);
```

The channel owner can be:
- A Person ID (for owned channels)
- null (for public channels)

### Channel Entry Structure
Each entry in a channel contains:
- `dataHash`: The hash of the actual object data
- `channelInfoIdHash`: The hash of the channel info
- `channelEntryHash`: The hash of the channel entry itself
- `creationTimeHash`: The hash of the creation time
- `isNew`: A flag indicating if this is a new entry

## Access Control

Access to channels is managed through the `LeuteAccessRightsManager`. Access rights are specified using:

```typescript
type ChannelAccessRights = {
    owner: SHA256IdHash<Person> | null;  // The owner of the channels
    persons: SHA256IdHash<Person>[];     // The persons who should gain access
    groups: SHA256IdHash<Group>[];       // The groups that should gain access
    channels: string[];                  // The channels that should gain access
}
```

### Applying Access Rights
```typescript
// Example of applying access rights
await applyAccessRights([
    {
        owner: mainId,
        persons: [],
        groups: ['iom', 'leuteReplicant', 'glueReplicant'],
        channels: [channelId]
    }
]);
```

## Data Storage and Retrieval

### Storage Process
- Objects are stored directly in channels without manual pre-storage
- The `ChannelManager` handles storage automatically
- Each object is stored as a `RawChannelEntry`

### Data Retrieval
Objects in channels are retrieved using iterators and caching:

```typescript
// Using RawChannelEntriesCache for efficient retrieval
const cache = new RawChannelEntriesCache(
    channelManager,
    channelId,
    owner,
    batchSize
);

// Load next batch of entries
cache.loadNextBatch();
```

### Caching System
The `RawChannelEntriesCache` provides:
- Batch loading of channel entries
- Efficient caching of retrieved data
- Automatic updates when channel content changes
- Memory-efficient iteration through channel entries

## Channel Events

The system provides event handling for channel updates:

```typescript
channelManager.onUpdated(
    async (
        channelInfoIdHash: SHA256IdHash<ChannelInfo>,
        channelId: string,
        channelOwner: SHA256IdHash<Person> | null,
        timeOfEarliestChange: Date,
        data: Array<RawChannelEntry & {isNew: boolean}>
    ) => {
        // Handle channel updates
    }
);
```

## Best Practices

1. **Channel Creation**
   - Always specify an owner when creating private channels
   - Use null owner for public channels
   - Set appropriate access rights after creation

2. **Access Control**
   - Define clear access rights for each channel
   - Use groups for managing access to multiple users
   - Regularly review and update access rights

3. **Data Management**
   - Use the caching system for efficient data retrieval
   - Implement proper error handling for channel operations
   - Monitor channel size and performance

4. **Event Handling**
   - Implement proper event listeners for channel updates
   - Clean up event listeners when components unmount
   - Handle errors in event callbacks

## Example Usage

```typescript
// Creating and using a channel
async function setupChannel() {
    // Create channel
    await channelManager.createChannel('myChannel', ownerId);
    
    // Set up access rights
    await applyAccessRights([{
        owner: ownerId,
        persons: [userId1, userId2],
        groups: ['myGroup'],
        channels: ['myChannel']
    }]);
    
    // Set up event listener
    channelManager.onUpdated((channelInfoIdHash, channelId, owner, time, data) => {
        // Handle updates
    });
    
    // Set up cache for efficient retrieval
    const cache = new RawChannelEntriesCache(
        channelManager,
        'myChannel',
        ownerId,
        25
    );
    cache.init();
}
``` 
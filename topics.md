# Topics in one.models

## Topic Structure
- A `Topic` from `@refinio/one.models/lib/recipes/ChatRecipes.js` has:
  - `id`: string
  - `name`: string (optional)
  - `channel`: reference to a `ChannelInfo` object (SHA256IdHash)

## Getting Participants
To get the participants of a topic:
1. The topic's `channel` property is a reference (SHA256IdHash) to a `ChannelInfo` object
2. Use `channelManager.getObjectsWithType('ChannelInfo', { channelId: topic.id })` to get the channel info
3. The channel info object has a `sharedWith` array containing the list of participants (as SHA256IdHash<Person>)
4. The length of `sharedWith` array gives you the participant count

## Example Code
```typescript
// Get channel info to get participant count
const channelData = await channelManager.getObjectsWithType(
  'ChannelInfo',
  { channelId: room.topic.id }
);
const channelInfo = channelData[0];
const participantCount = channelInfo?.sharedWith?.length || 0;
```

## Note
Currently, getting topic information requires two separate calls to `channelManager.getObjectsWithType()`:
1. One for messages (to get the last message)
2. One for channel info (to get participants)

This could potentially be optimized in the future to reduce network requests. 
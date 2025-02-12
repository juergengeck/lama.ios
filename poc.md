# POC Implementation Steps

## Goal
Create a mobile app that is compatible with one.leute's chat functionality, using Claude as the AI backend.

## Core Features

### 1. Contact Management (one.leute Compatible)
- [x] Use LeuteModel from one.models
- [x] Implement basic contact list UI
- [x] Basic profile management
- [ ] Online status tracking
  - [ ] Implement presence system
  - [ ] Update UI to show online status
  - [ ] Add last seen functionality
- [ ] Avatar/image handling
  - [ ] Use BlobCollectionModel for avatar storage
  - [ ] Add image upload/edit functionality
  - [ ] Sync with one.leute
- [ ] Journal entries
  - [ ] Contact creation events
  - [ ] Profile update events
  - [ ] Connection events
  - [ ] Test sync with one.leute

### 2. Chat Implementation (one.leute Compatible)
- [ ] Review one.leute chat implementation
- [ ] Use TopicModel from one.models
- [ ] Implement chat UI components
  - [ ] Message list
  - [ ] Input toolbar
  - [ ] Message bubbles
- [ ] Message types
  - [ ] Text messages
  - [ ] System messages
  - [ ] AI responses
- [ ] Journal entries
  - [ ] Chat creation events
  - [ ] Message events
  - [ ] Participant events

### 3. Claude Integration
- [ ] Update ClaudeService to v1/messages
- [ ] Add proper error handling
- [ ] Implement streaming responses
- [ ] Add journal entries for API usage
- [ ] Test with Claude-3 models

### 4. Testing
- [ ] Contact sync with one.leute
  - [ ] Profile data
  - [ ] Online status
  - [ ] Avatars
- [ ] Chat sync with one.leute
  - [ ] Messages
  - [ ] Participants
  - [ ] Status updates
- [ ] Journal sync
  - [ ] Contact events
  - [ ] Chat events
  - [ ] API usage events

## Implementation Order
1. Complete contact management
   - Focus on online status and avatars
   - Ensure journal entries work
2. Chat implementation
   - Basic messaging first
   - Then add Claude integration
3. Testing and verification
   - Focus on sync with one.leute 
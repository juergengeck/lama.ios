# lama.one Proof of Concept

## Immediate Goal
Implement a working conversation with Claude in a ONE topic context, ensuring:
- Proper identity management (Claude as a participant)
- Persistent conversation history
- Context preservation across interactions
- Compatible with one.leute's topic system

## Core Implementation Steps

### 1. Claude Identity Setup
- [x] Create Claude's Person identity (claude@anthropic.local)
- [x] Set up Profile with capabilities
- [x] Create Someone collection
- [ ] Ensure proper journal entries for identity creation

### 2. Topic Creation and Management
- [ ] Create dedicated topic for Claude conversation
  - [ ] Use TopicModel from one.models
  - [ ] Set up proper participants (owner + Claude)
  - [ ] Configure topic metadata
- [ ] Implement topic state management
  - [ ] Track active participants
  - [ ] Manage conversation context
  - [ ] Handle topic lifecycle events

### 3. Claude Integration
- [ ] Update ClaudeService for v1/messages
  - [ ] Implement proper authentication
  - [ ] Handle rate limiting
  - [ ] Add error handling
- [ ] Message handling
  - [ ] Format messages for Claude API
  - [ ] Process responses
  - [ ] Support streaming
  - [ ] Store in topic context

### 4. Context Management
- [ ] Implement conversation history
  - [ ] Store messages in topic
  - [ ] Track message relationships
  - [ ] Maintain context window
- [ ] Handle state changes
  - [ ] Topic updates
  - [ ] Participant status
  - [ ] System messages

## Technical Details

### Topic Structure
```typescript
interface LLMTopic {
    $type$: 'Topic';
    $version$: 1;
    id: SHA256IdHash<Topic>;
    participants: {
        owner: SHA256IdHash<Person>;     // Topic owner
        assistant: SHA256IdHash<Person>;  // Claude's identity
    };
    metadata: {
        type: 'llm-conversation';
        provider: 'anthropic';
        model: 'claude-3-opus-20240229';
        capabilities: string[];
    };
    context: {
        lastMessageId?: SHA256IdHash<ChatMessage>;
        activeThread?: string;
        summary?: string;
    };
}
```

### Message Format
```typescript
interface LLMMessage {
    $type$: 'ChatMessage';
    $version$: 1;
    id: SHA256IdHash<ChatMessage>;
    topicId: SHA256IdHash<Topic>;
    sender: SHA256IdHash<Person>;
    timestamp: string;
    content: {
        role: 'user' | 'assistant' | 'system';
        content: string;
        metadata?: {
            model?: string;
            usage?: {
                prompt_tokens: number;
                completion_tokens: number;
            };
        };
    };
    references?: {
        inReplyTo?: SHA256IdHash<ChatMessage>;
        thread?: string;
    };
}
```

### Claude Service Integration
```typescript
interface ClaudeConfig {
    apiKey: string;
    model: string;
    maxTokens?: number;
    temperature?: number;
}

interface ClaudeMessage {
    role: 'user' | 'assistant' | 'system';
    content: string;
    name?: string;
}

class ClaudeService {
    constructor(
        config: ClaudeConfig,
        channelManager: ChannelManager,
        ownerPersonId: SHA256IdHash<Person>
    );
    
    async sendMessage(
        messages: ClaudeMessage[],
        options?: {
            stream?: boolean;
            metadata?: Record<string, any>;
        }
    ): Promise<ClaudeResponse>;
}
```

## Testing Priorities

1. Identity Verification
   - Claude's identity is properly created
   - Profile contains correct capabilities
   - Someone collection is accessible

2. Topic Operations
   - Topic creation succeeds
   - Participants are properly set
   - Context is maintained

3. Message Flow
   - Messages are properly stored
   - Claude responses are captured
   - Context is preserved
   - Streaming works correctly

4. Integration Tests
   - Topic syncs with one.leute
   - Journal entries are created
   - State changes are tracked

## Success Criteria
- [ ] Can create a topic with Claude
- [ ] Can send messages to Claude
- [ ] Receive and display Claude's responses
- [ ] Maintain conversation context
- [ ] Properly sync with one.leute
- [ ] All state changes logged in journal 
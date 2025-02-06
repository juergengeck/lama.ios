# Verifiable Credentials in lama.one

This document outlines how we implement verifiable credentials (VCs) for messages, topics, and journal entries in lama.one.

## Overview

We use verifiable credentials to:
1. Ensure message authenticity and integrity
2. Create provable topic histories
3. Maintain verifiable journal entries
4. Enable secure sharing of content

## Architecture

### Core Components

1. **Credential Types**
   - MessageCredential
   - TopicCredential
   - JournalCredential

2. **Issuers**
   - User Identity (for personal messages/entries)
   - AI Assistant Identity (for AI responses)
   - System Identity (for system-generated content)

3. **Verification Methods**
   - Ed25519 signatures
   - Challenge-response verification
   - Timestamp validation
   - OIDC-based verification

### Implementation Details

#### 1. Message Credentials

```typescript
interface MessageCredential {
  type: ['VerifiableCredential', 'MessageCredential'],
  issuer: string, // DID of message author
  issuanceDate: string,
  credentialSubject: {
    messageId: string,
    content: string,
    timestamp: string,
    threadId: string,
    replyTo?: string,
    context?: string
  },
  proof: {
    type: 'Ed25519Signature2020',
    created: string,
    verificationMethod: string,
    proofPurpose: 'assertionMethod',
    proofValue: string,
    nonce: string,
    challenge?: string
  }
}
```

#### 2. Topic Credentials

```typescript
interface TopicCredential {
  type: ['VerifiableCredential', 'TopicCredential'],
  issuer: string, // DID of topic creator
  issuanceDate: string,
  credentialSubject: {
    topicId: string,
    title: string,
    description: string,
    created: string,
    lastModified: string,
    messageIds: string[],
    participants: string[], // DIDs
    permissions: TopicPermissions
  },
  proof: {
    type: 'Ed25519Signature2020',
    created: string,
    verificationMethod: string,
    proofPurpose: 'assertionMethod',
    proofValue: string,
    nonce: string,
    challenge?: string
  }
}
```

#### 3. Journal Credentials

```typescript
interface JournalCredential {
  type: ['VerifiableCredential', 'JournalCredential'],
  issuer: string, // DID of journal owner
  issuanceDate: string,
  credentialSubject: {
    entryId: string,
    content: string,
    created: string,
    lastModified: string,
    tags: string[],
    visibility: 'private' | 'shared' | 'public',
    encryptionKey?: string // For encrypted entries
  },
  proof: {
    type: 'Ed25519Signature2020',
    created: string,
    verificationMethod: string,
    proofPurpose: 'assertionMethod',
    proofValue: string,
    nonce: string,
    challenge?: string
  }
}
```

## OIDC Integration

### 1. Wallet Integration

```typescript
interface WalletConfig {
  id: string;
  name: string;
  did: string;
  keys: {
    signing: string;
    encryption: string;
  };
  credentials: {
    stored: VerifiableCredential[];
    templates: CredentialTemplate[];
  };
}

interface CredentialTemplate {
  type: string;
  schema: string;
  display: {
    name: string;
    logo?: string;
    description?: string;
  };
}
```

### 2. SIOP Authorization Flow

```typescript
interface SIOPRequest {
  type: 'VerifiablePresentation',
  challenge: string,
  domain: string,
  claims: {
    vp_token: {
      presentation_definition: {
        id: string,
        input_descriptors: Array<{
          id: string,
          schema: { uri: string },
          constraints: {
            fields: Array<{
              path: string[],
              filter: {
                type: string,
                pattern: string
              }
            }>
          }
        }>
      }
    }
  }
}

interface SIOPResponse {
  type: 'VerifiablePresentation',
  challenge: string,
  domain: string,
  credentials: VerifiableCredential[],
  proof: {
    type: 'Ed25519Signature2020',
    created: string,
    verificationMethod: string,
    proofPurpose: 'authentication',
    proofValue: string
  }
}
```

## Security Considerations

### 1. Replay Attack Prevention
- Each credential includes a unique nonce
- Timestamps are validated
- SIOP challenges for presentations
- Domain binding for OIDC flows

### 2. Privacy Protection
- Credentials stored in secure wallet
- Selective disclosure using presentations
- End-to-end encryption for private content
- Zero-knowledge proofs for sensitive data

### 3. Key Management
- Secure key storage using wallet
- Key rotation policies
- Backup and recovery procedures
- Multi-device key synchronization

## Integration Flow

1. **Message Creation with OIDC**
   ```typescript
   async function createMessageWithVC(content: string, threadId: string) {
     // 1. Create message
     const message = await createMessage(content, threadId);
     
     // 2. Get wallet instance
     const wallet = await getWallet();
     
     // 3. Generate credential with wallet
     const credential = await wallet.createCredential('MessageCredential', {
       messageId: message.id,
       content: message.content,
       threadId: message.threadId
     });
     
     // 4. Store in wallet
     await wallet.storeCredential(credential);
     
     return message;
   }
   ```

2. **Presentation Flow**
   ```typescript
   async function handlePresentationRequest(request: SIOPRequest) {
     // 1. Validate request
     await validateSIOPRequest(request);
     
     // 2. Get matching credentials from wallet
     const credentials = await wallet.findCredentials(request.claims);
     
     // 3. Create presentation
     const presentation = await wallet.createPresentation(credentials, {
       challenge: request.challenge,
       domain: request.domain
     });
     
     // 4. Return signed response
     return {
       type: 'VerifiablePresentation',
       challenge: request.challenge,
       domain: request.domain,
       credentials: presentation.credentials,
       proof: presentation.proof
     };
   }
   ```

## Verification Process

1. **SIOP Verification**
   ```typescript
   async function verifySIOPResponse(response: SIOPResponse, request: SIOPRequest) {
     // 1. Verify presentation proof
     const isPresentationValid = await verifyPresentation(response);
     
     // 2. Verify challenge matches
     const isChallengeValid = response.challenge === request.challenge;
     
     // 3. Verify domain binding
     const isDomainValid = response.domain === request.domain;
     
     // 4. Verify individual credentials
     const areCredentialsValid = await Promise.all(
       response.credentials.map(verifyCredential)
     );
     
     return (
       isPresentationValid && 
       isChallengeValid && 
       isDomainValid &&
       areCredentialsValid.every(Boolean)
     );
   }
   ```

## Storage Strategy

1. **Wallet Storage**
   - Secure credential wallet
   - Encrypted storage
   - Cross-device sync
   - Backup and recovery

2. **Sharing**
   - SIOP-based sharing
   - Selective disclosure
   - Encrypted transmission
   - Access control

## Future Improvements

1. **Performance Optimization**
   - Batch credential creation
   - Caching of verification results
   - Optimized wallet queries

2. **Enhanced Privacy**
   - Zero-knowledge proofs
   - Selective disclosure
   - Revocation support
   - Encrypted search

3. **Integration**
   - Universal wallet support
   - Third-party verifier support
   - Standards compliance
   - Cross-chain compatibility 
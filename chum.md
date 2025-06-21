# Connection Establishment Between Instances (CHUM)

## Overview

This document describes the complete connection establishment process between instances of our software. The system uses a **Communication Server (CommServer)** as a central facilitator to enable secure connections between browser instances, supporting both **Internet of People (IoP)** and **Internet of Me (IoM)** connection types.

## High-Level Connection Flow

### Connection Establishment Phases Overview

**1. Registration & Discovery**
- Both instances connect to the CommServer (`wss://comm10.dev.refinio.one`)
- Each instance registers its identity (person ID, instance ID, public keys)
- CommServer maintains a routing table of active instances

**2. Invitation Creation**
- Initiating instance (A) creates an invitation with a unique token
- Invitation contains cryptographic challenge and connection metadata
- CommServer stores the invitation mapping for later lookup

**3. Invitation Distribution**
- Invitation is encoded and shared via QR code, link, or file
- The invitation contains the token that links back to the CommServer session

**4. CommServer-Mediated Connection Request**
- Target instance (B) presents the invitation token to CommServer
- CommServer validates token and identifies the initiating instance
- CommServer forwards the connection request to instance A
- Instance A acknowledges the connection back through CommServer

**5. Cryptographic Authentication**
- Instances exchange cryptographic challenges through CommServer
- Each validates the other's identity using public/private key pairs
- CommServer facilitates the secure handshake process

**6. Connection Establishment**
- Upon successful authentication, CommServer confirms the connection
- Both instances receive pairing success callbacks
- Direct communication channel is established between instances

**7. Post-Connection Setup**
- For IoP (Internet of People): Trust relationship and profile exchange
- For IoM (Internet of Me): Device authorization and IoM request creation
- Connection becomes active for data exchange

### CommServer's Key Role

The CommServer acts as a **trusted intermediary** that:
- **Discovers** instances and maintains their availability
- **Routes** messages between instances that don't have direct connectivity
- **Validates** invitation tokens and prevents unauthorized connections
- **Facilitates** the cryptographic handshake without seeing private keys
- **Confirms** successful connections and triggers callbacks

This architecture allows browser-based instances to connect securely without requiring direct network connectivity, as the CommServer handles all the discovery and initial connection establishment logistics.

## Architecture Overview

```
┌─────────────┐    ┌─────────────────┐    ┌─────────────┐
│   Instance  │    │   CommServer    │    │   Instance  │
│      A      │◄──►│ (WebSocket WSS) │◄──►│      B      │
│             │    │                 │    │             │
│  Browser    │    │ comm10.dev.     │    │  Browser    │
│  App        │    │ refinio.one     │    │  App        │
└─────────────┘    └─────────────────┘    └─────────────┘
```

## Core Components

### 1. CommServer Communication Infrastructure

The CommServer acts as the central communication hub using WebSocket Secure (WSS) connections:

- **Endpoint**: `wss://comm10.dev.refinio.one`
- **Protocol**: WebSocket Secure (WSS)
- **Purpose**: Facilitates discovery, message routing, and connection establishment

### 2. Identity System

Each instance has a unique identity defined in `.id.json` files:

```json
{
    "type": "public",
    "personEmail": "3A9ZyqMkcstGLT9rl7qG-0QgKs0viS4fOc4wYWnC0G-vpz2W3F5AmhgT_C5eHGSH",
    "instanceName": "9-1T8r2cJ8u2I84C4o0tLC1xV3U5cUqFnK2MaTTFNID38QZIUM_XN3u-rjGKsDhY",
    "personKeyPublic": "853f49f16d52fdc7d1f8d4fc2659336b651a78b41fdfdb4d92d8308ee63f4544",
    "personSignKeyPublic": "ffc31a8a32535a6fd242701a4f31b24508318509e196217a02ada67a8bbca885",
    "instanceKeyPublic": "6ef2442adb0277f9983d4d6715bcf3ddec37dfd651120ab63f3c5dbf48ac3606",
    "instanceSignKeyPublic": "0b05a6cc0b2c9ed1e2d29c451745be10f5c39ce022b788b2c0e39825b136ace9",
    "url": "wss://comm10.dev.refinio.one"
}
```

## Connection Establishment Phases

### Phase 1: Initialization and Discovery

```mermaid
graph TD
    A[Instance A Startup] --> B[Load Identity Config]
    B --> C[Connect to CommServer]
    C --> D[Register with CommServer]
    D --> E[Listen for Incoming Connections]
    
    F[Instance B Startup] --> G[Load Identity Config]
    G --> H[Connect to CommServer]
    H --> I[Register with CommServer]
    I --> J[Listen for Incoming Connections]
```

**Data Exchange Format:**
- Identity registration with CommServer
- Public keys and instance metadata
- CommServer maintains routing table of active instances

### Phase 2: Invitation Creation

When Instance A wants to connect to Instance B:

```mermaid
graph TD
    A[User Initiates Connection] --> B[Select Connection Type]
    B --> C{IoP or IoM?}
    C -->|IoP - Person| D[Create IoP Invitation]
    C -->|IoM - Device| E[Create IoM Invitation]
    D --> F[Generate Invitation Token]
    E --> F
    F --> G[Package Invitation Data]
    G --> H[Create QR Code/Link]
```

**Invitation Data Structure:**
```typescript
interface Invitation {
    token: string;                    // Unique session token
    initiatorPersonId: SHA256IdHash<Person>;
    initiatorInstanceId: SHA256IdHash<Instance>;
    timestamp: number;
    expirationMs: number;
    mode: 'iop' | 'iom';             // Connection type
    cryptographicChallenge: string;   // For authentication
}
```

**Code Reference:** `src/utils/ConnectionsHelper.ts:103`
```typescript
const pairingInformation = await connectionsModel.pairing.createInvitation();
```

### Phase 3: Invitation Distribution

```mermaid
graph TD
    A[Invitation Created] --> B[Encode as JSON]
    B --> C[URL Encode]
    C --> D{Distribution Method}
    D -->|QR Code| E[Generate QR Code]
    D -->|Link| F[Create Deep Link]
    D -->|File| G[Download JSON File]
    E --> H[Display QR Code]
    F --> I[Share Link]
    G --> J[Save to Device]
```

**URL Format:**
- IoP: `{baseUrl}/invites/invitePartner/?invited=true#{encodedInvitation}`
- IoM: `{baseUrl}/invites/inviteDevice/?invited=true#{encodedInvitation}`

### Phase 4: CommServer-Mediated Discovery

```mermaid
sequenceDiagram
    participant A as Instance A
    participant CS as CommServer
    participant B as Instance B
    
    A->>CS: Register Identity & Listen
    B->>CS: Register Identity & Listen
    A->>CS: Create Invitation (Token)
    CS->>CS: Store Invitation Mapping
    Note over A,B: Invitation shared via QR/Link
    B->>CS: Present Invitation Token
    CS->>CS: Validate Token & Lookup Initiator
    CS->>A: Forward Connection Request
    A->>CS: Acknowledge Connection
    CS->>B: Connection Approved
```

### Phase 5: Cryptographic Handshake

```mermaid
graph TD
    A[Instance B Receives Invitation] --> B[Parse Invitation Data]
    B --> C[Validate Token & Expiration]
    C --> D[Extract Cryptographic Challenge]
    D --> E[Generate Response Using Private Key]
    E --> F[Send Response via CommServer]
    F --> G[Instance A Validates Response]
    G --> H{Authentication Valid?}
    H -->|Yes| I[Establish Secure Channel]
    H -->|No| J[Reject Connection]
```

**Authentication Flow:**
1. **Challenge-Response**: Using public/private key pairs
2. **Identity Verification**: Confirm person and instance identity
3. **Token Validation**: Ensure invitation is current and unused

### Phase 6: Connection Establishment

```mermaid
sequenceDiagram
    participant A as Instance A
    participant CS as CommServer
    participant B as Instance B
    
    B->>CS: connectUsingInvitation(invitation)
    CS->>A: Connection request with token
    A->>A: Validate token matches created invitation
    A->>CS: Accept connection
    CS->>B: Connection established
    CS->>A: Pairing success callback
    CS->>B: Pairing success callback
    
    Note over A,B: Connection now active
    
    alt IoM Connection
        A->>B: Create IoM Request
        B->>A: IoM Request acknowledgment
    end
```

**Code Reference:** `src/utils/pairing.ts:79-112`
```typescript
return connectionsModel.pairing.onPairingSuccess(
    (
        _initiatedLocally: boolean,
        localPersonId: SHA256IdHash<Person>,
        _localInstanceId: SHA256IdHash<Instance>,
        remotePersonId: SHA256IdHash<Person>,
        _remoteInstanceId: SHA256IdHash<Instance>,
        token: string
    ) => {
        if (token === currentInvitation.token) {
            ioMRequestManager
                .createIoMRequest(localPersonId, remotePersonId, localPersonId, 'light')
                .catch(console.error);
        }
    }
);
```

### Phase 7: Post-Connection Setup

```mermaid
graph TD
    A[Connection Established] --> B{Connection Type}
    B -->|IoP| C[Internet of People Setup]
    B -->|IoM| D[Internet of Me Setup]
    C --> E[Create Profile Exchange]
    D --> F[Create IoM Request]
    E --> G[Trust Relationship Setup]
    F --> H[Device Authorization]
    G --> I[Connection Active]
    H --> I
```

## Data Formats and Information Exchange

### CommServer Communication Protocol

**Registration Message:**
```json
{
    "type": "register",
    "instanceId": "SHA256IdHash",
    "personId": "SHA256IdHash",
    "publicKeys": {
        "personKey": "hexString",
        "personSignKey": "hexString",
        "instanceKey": "hexString",
        "instanceSignKey": "hexString"
    }
}
```

**Connection Request:**
```json
{
    "type": "connectionRequest",
    "token": "invitationToken",
    "initiatorId": "SHA256IdHash",
    "targetId": "SHA256IdHash",
    "challenge": "cryptographicChallenge"
}
```

### Connection States

The connection process maintains several states:

1. **Uninitialized**: No connection attempt
2. **Invitation Created**: Token generated and ready
3. **Discovery**: CommServer lookup in progress  
4. **Authentication**: Cryptographic handshake
5. **Established**: Active connection
6. **Failed**: Connection attempt failed

### Error Handling and Retry Logic

**Code Reference:** `src/utils/pairing.ts:48-77`
```typescript
const tryPairing = async (invitationLink: string, maxTries: number = 4): Promise<boolean> => {
    let error: Error | undefined = undefined;
    
    for (let i = 0; i <= maxTries && error === undefined; ++i) {
        try {
            await connectionsModel.pairing.connectUsingInvitation(invitation);
            return true;
        } catch (e) {
            console.error(`Pairing ${i}`, e);
            if (i === maxTries) {
                error = e as Error;
            }
            await wait(2000); // 2-second retry delay
        }
    }
    return false;
};
```

## Security Considerations

### Encryption and Authentication

1. **Transport Security**: All communication via WSS (WebSocket Secure)
2. **Identity Verification**: Public/private key cryptography
3. **Token-based Authorization**: Time-limited invitation tokens
4. **Challenge-Response Authentication**: Prevents replay attacks

### Trust Management

The system includes a comprehensive trust management system:

- **Trust Certificates**: Digital certificates for identity verification
- **Affirmation Process**: Manual confirmation of identity claims
- **Revocation Support**: Ability to revoke trust relationships

## Connection Types

### Internet of People (IoP)
- **Purpose**: Connect different people's instances
- **Authentication**: Full identity verification required
- **Trust**: Establishment of person-to-person trust relationship
- **Use Case**: Sharing data between healthcare provider and patient

### Internet of Me (IoM)  
- **Purpose**: Connect multiple devices of the same person
- **Authentication**: Simplified device verification
- **Trust**: Automatic trust within person's device ecosystem
- **Use Case**: Syncing data between mobile app and web app

## Implementation References

### Key Files and Components

- **Connection Models**: `@refinio/one.models/lib/models/ConnectionsModel.js`
- **Pairing Manager**: `@refinio/one.models/lib/misc/ConnectionEstablishment/PairingManager.js`
- **Connection Helper**: `src/utils/ConnectionsHelper.ts`
- **Pairing Utils**: `src/utils/pairing.ts`
- **Identity Exchange**: `@refinio/one.models/lib/misc/IdentityExchange.js`

### Configuration Files

- **CommServer URL**: Defined in `config.json` files
- **Identity Files**: `.id.json` files containing cryptographic keys
- **Connection UI**: `CreateInvitation` component from `@refinio/one.ui`

## Troubleshooting Common Issues

### Connection Failures
1. **Invalid Token**: Check invitation expiration and format
2. **CommServer Unreachable**: Verify WSS endpoint accessibility  
3. **Authentication Failed**: Confirm cryptographic key integrity
4. **Network Issues**: Implement retry logic with exponential backoff

### Performance Optimization
1. **Connection Pooling**: Reuse established CommServer connections
2. **Caching**: Cache identity information and trust relationships
3. **Compression**: Use message compression for large data exchanges

This document provides a comprehensive overview of the connection establishment process, from initial discovery through the CommServer to final authenticated connection between instances. 
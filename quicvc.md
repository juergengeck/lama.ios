# QUICVC Protocol: QUIC with Verifiable Credentials

## Overview
QUICVC is a transport protocol based on QUIC (RFC 9000) that replaces TLS with Verifiable Credentials for authentication and security. This document outlines the architecture and implementation plan for a complete QUICVC stack, with initial focus on local ESP32 communications.

## Core Architecture

### 1. Protocol Layers

```
+----------------------------------+
| Application Data                 |
+----------------------------------+
| Streams & Flow Control           |
+----------------------------------+
| Connection Management            |
+----------------------------------+
| VC Authentication & Encryption   | <- Replaces TLS 1.3
+----------------------------------+
| Packet Protection & Framing      |
+----------------------------------+
| UDP                              |
+----------------------------------+
```

### 2. Packet Structure

QUICVC maintains QUIC's packet format with modifications to the crypto layer:

```
+--------------------------------------------------+
| UDP Header                                       |
+--------------------------------------------------+
| QUICVC Header                                    |
| - Version                                        |
| - Destination Connection ID                      |
| - Source Connection ID                           |
+--------------------------------------------------+
| VC Authentication Header (replaces TLS headers)  |
+--------------------------------------------------+
| Protected Payload                                |
| - Frames                                         |
|   - STREAM                                       |
|   - ACK                                          |
|   - CREDENTIAL (New frame type)                  |
|   - Other control frames                         |
+--------------------------------------------------+
```

### 3. Verifiable Credential Integration

#### Credential Structure
```json
{
  "id": "unique-credential-id",
  "iss": "issuer-id",
  "sub": "subject-id",
  "dev": "device-id",
  "typ": "device-type",
  "mac": "device-mac",
  "iat": 1234567890,
  "exp": 1234567890,
  "own": "ownership-type",
  "prm": "permissions",
  "prf": "cryptographic-proof"
}
```

#### Authentication Flow

1. **Initial Exchange**
   - Client sends Initial packet with VC_INIT frame containing client credentials
   - Server validates credential and responds with VC_RESPONSE frame
   - Both parties derive shared secrets from credentials

2. **Packet Protection Keys**
   - Initial keys: Derived from credential data
   - Handshake keys: Derived from DH exchange embedded in credentials
   - 1-RTT keys: Derived from combined secrets

## Phase 1: ESP32 Local Implementation

### Target Capabilities

- Basic packet structure and processing
- Simplified handshake with verifiable credentials
- Single bidirectional stream per connection
- Stateless design for resource-constrained devices
- Reliable delivery with basic acknowledgments

### Implementation Components

1. **UDP Socket Layer**
   - Non-blocking socket operations
   - Port management for discovery and data

2. **Packet Engine**
   - Header encoding/decoding
   - Frame processing
   - Basic loss detection

3. **Credential Manager**
   - Storage and retrieval
   - Validation logic
   - Key derivation

4. **Connection State Machine**
   ```
   Uninitialized -> Credential Exchange -> Connected -> Shutdown
   ```

5. **Basic Stream Implementation**
   - Ordered delivery
   - Flow control (simplified)
   - Data buffering

### Security Model

For Phase 1:
- Authentication through verifiable credentials
- Symmetric encryption using keys derived from credentials
- Message integrity with HMAC
- Replay protection with packet numbers

## Phase 2: Enhanced Capabilities

### Network Enhancements
- Address validation for non-local networks
- NAT traversal techniques
- Connection migration foundation

### Protocol Enhancements
- Multiple streams support
- 0-RTT connection establishment
- Improved congestion control
- Connection migration

### Security Enhancements
- Perfect forward secrecy using ephemeral keys
- Enhanced credential revocation
- Quantum-resistant options

## Phase 3: Full Protocol Implementation

### Advanced Features
- Connection migration across network changes
- Full congestion control
- Advanced loss recovery
- Quality of service handling

### Interoperability
- Protocol negotiation with standard QUIC
- Proxy capabilities for non-QUICVC endpoints
- Protocol version management

## Implementation Timeline

| Phase | Timeframe | Key Deliverables |
|-------|-----------|------------------|
| 1     | Current   | Basic credential exchange, single stream, local communication |
| 2     | Mid-term  | Multiple streams, 0-RTT, better security, limited non-local support |
| 3     | Long-term | Full feature parity with QUIC, migration, advanced congestion control |

## ESP32 Specific Considerations

### Memory Constraints
- Optimize packet buffer sizes
- Minimize connection state storage
- Credential caching strategies

### Processing Power
- Simplified cryptographic operations
- Batch processing where possible
- Offload to hardware acceleration where available

### Current Limitations
- Limited to local network communication initially
- Simplified congestion control
- Focus on reliability over throughput optimization

## Testing and Validation

1. **Functional Testing**
   - Credential exchange correctness
   - Stream data integrity
   - Connection establishment reliability

2. **Security Analysis**
   - Authentication verification
   - Encryption strength
   - Protocol vulnerabilities

3. **Performance Metrics**
   - Memory usage
   - CPU utilization
   - Latency and throughput

## Immediate Implementation Plan

### 1. Refactor Current UDP Implementation

```c
// Current discovery socket implementation to extend
static esp_err_t init_quicvc_socket(int *socket_fd, uint16_t port) {
    *socket_fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (*socket_fd < 0) {
        return ESP_FAIL;
    }
    
    // Configure non-blocking
    int flags = fcntl(*socket_fd, F_GETFL, 0);
    fcntl(*socket_fd, F_SETFL, flags | O_NONBLOCK);
    
    // Bind to port
    struct sockaddr_in addr = {
        .sin_family = AF_INET,
        .sin_addr.s_addr = htonl(INADDR_ANY),
        .sin_port = htons(port)
    };
    
    if (bind(*socket_fd, (struct sockaddr *)&addr, sizeof(addr)) < 0) {
        close(*socket_fd);
        *socket_fd = -1;
        return ESP_FAIL;
    }
    
    return ESP_OK;
}
```

### 2. Packet Format Implementation

Define the binary packet format:

```c
typedef struct {
    uint8_t flags;               // Packet type and flags
    uint32_t version;            // Protocol version
    uint8_t dcid_len;            // Destination Connection ID length
    uint8_t scid_len;            // Source Connection ID length
    uint8_t dcid[20];            // Destination Connection ID (variable length)
    uint8_t scid[20];            // Source Connection ID (variable length)
    uint64_t packet_number;      // Packet number
    // Followed by protected payload
} quicvc_packet_header_t;

typedef struct {
    uint8_t frame_type;          // Frame type
    uint16_t length;             // Length of frame payload
    uint8_t payload[];           // Frame payload (variable length)
} quicvc_frame_t;
```

### 3. Key Derivation from Credentials

```c
esp_err_t derive_keys_from_credential(const verifiable_credential_t *credential,
                                     uint8_t *initial_key,
                                     uint8_t *initial_iv) {
    // Create a context with credential values
    mbedtls_md_context_t ctx;
    mbedtls_md_setup(&ctx, mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), 0);
    mbedtls_md_starts(&ctx);
    
    // Add credential fields to the key material
    mbedtls_md_update(&ctx, (const unsigned char*)credential->id, strlen(credential->id));
    mbedtls_md_update(&ctx, (const unsigned char*)credential->issuer, strlen(credential->issuer));
    mbedtls_md_update(&ctx, (const unsigned char*)credential->subject, strlen(credential->subject));
    
    // Initial salt - could be fixed for initial keys
    const uint8_t initial_salt[16] = {
        0x38, 0x76, 0x2c, 0xf7, 0xf5, 0x59, 0x34, 0xb3,
        0x4d, 0x17, 0x9a, 0xe6, 0xa4, 0xc8, 0x0c, 0xad
    };
    mbedtls_md_update(&ctx, initial_salt, sizeof(initial_salt));
    
    // Finish HMAC and get initial key
    uint8_t key_material[64];  // SHA-256 output is 32 bytes
    mbedtls_md_finish(&ctx, key_material);
    
    // Derive separate keys for encryption and IV
    memcpy(initial_key, key_material, 32);
    
    // For IV, use a different context
    mbedtls_md_starts(&ctx);
    mbedtls_md_update(&ctx, key_material, 32);
    mbedtls_md_update(&ctx, (const unsigned char*)"quicvc_iv", 8);
    mbedtls_md_finish(&ctx, key_material);
    
    memcpy(initial_iv, key_material, 16);  // Use first 16 bytes for IV
    
    mbedtls_md_free(&ctx);
    return ESP_OK;
}
```

### 4. API Design

```c
// Connection context
typedef struct {
    int socket_fd;
    uint8_t dcid[20];
    uint8_t scid[20];
    uint8_t dcid_len;
    uint8_t scid_len;
    uint64_t next_packet_number;
    verifiable_credential_t local_credential;
    verifiable_credential_t remote_credential;
    uint8_t tx_key[32];
    uint8_t rx_key[32];
    uint8_t tx_iv[16];
    uint8_t rx_iv[16];
    // ... other state
} quicvc_connection_t;

// API functions
esp_err_t quicvc_init(quicvc_connection_t *conn, uint16_t port);
esp_err_t quicvc_connect(quicvc_connection_t *conn, const char *addr, uint16_t port);
esp_err_t quicvc_accept(quicvc_connection_t *conn);
esp_err_t quicvc_send(quicvc_connection_t *conn, const void *data, size_t len);
esp_err_t quicvc_recv(quicvc_connection_t *conn, void *data, size_t *len, uint32_t timeout_ms);
esp_err_t quicvc_close(quicvc_connection_t *conn);
```

### 5. Packet Construction and Parsing

```c
// Construction
esp_err_t quicvc_construct_packet(quicvc_connection_t *conn, 
                                 uint8_t packet_type,
                                 const uint8_t *payload, 
                                 size_t payload_len,
                                 uint8_t *packet_buffer,
                                 size_t *packet_len);

// Parsing
esp_err_t quicvc_parse_packet(quicvc_connection_t *conn,
                             const uint8_t *packet,
                             size_t packet_len,
                             uint8_t *payload,
                             size_t *payload_len);
```

## Comparison with Standard QUIC

| Feature | Standard QUIC | QUICVC (Phase 1) | QUICVC (Phase 3) |
|---------|---------------|------------------|------------------|
| Transport | UDP | UDP | UDP |
| Encryption | TLS 1.3 | Credential-derived keys | Credential-derived keys with PFS |
| Authentication | Certificates | Verifiable Credentials | Verifiable Credentials |
| Connection Setup | 1-RTT (0-RTT possible) | 1-RTT | 0-RTT / 1-RTT |
| Streams | Multiple, bidirectional | Single, bidirectional | Multiple, bidirectional |
| Connection Migration | Yes | No | Yes |
| Loss Recovery | Advanced | Basic | Advanced |
| Congestion Control | Yes | Minimal | Yes |
| Online Dependencies | CA for certificates | None | None |

## Security Considerations

### Credential Security

1. **Storage Protection**
   - Credentials must be stored securely using hardware encryption when available
   - ESP32 implementation uses NVS with optional encryption

2. **Revocation Mechanism**
   - Credentials include expiration dates
   - Future: implement revocation checking mechanism for compromised credentials

3. **Key Rotation**
   - Regular key rotation through credential updates
   - Implement timely credential refresh before expiration

### Attack Vectors

1. **Replay Attacks**
   - Mitigated by packet numbers and timestamps
   - Current implementation vulnerable to long-term replay

2. **Man-in-the-Middle**
   - Protected by credential verification
   - Credential binding to device MAC/ID

3. **Denial of Service**
   - Resource constraints make DoS a concern
   - Implement connection attempt limits and blacklisting

## Conclusion

QUICVC provides a modern transport protocol tailored for IoT and edge devices that require:
- Secure communication without online certificate authorities
- Efficient connection establishment
- Reliable data transfer

By replacing TLS with verifiable credentials while maintaining QUIC's architecture, QUICVC enables secure machine-to-machine communication in environments where traditional PKI is unavailable or undesirable.

The phased approach allows for immediate implementation on resource-constrained devices like ESP32 while establishing a foundation for growth into a full-featured transport protocol. 
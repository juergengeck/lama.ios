/**
 * @file quicvc_esp32.c
 * @brief QUICVC Protocol Implementation for ESP32
 * 
 * Implementation of QUIC with Verifiable Credentials for ESP32
 */

#include <string.h>
#include <stdlib.h>
#include <errno.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <fcntl.h>
#include <unistd.h>

#include "esp_log.h"
#include "esp_timer.h"
#include "esp_random.h"
#include "mbedtls/md.h"
#include "mbedtls/cipher.h"
#include "mbedtls/aes.h"
#include "mbedtls/gcm.h"

#include "quicvc/quicvc_esp32.h"

// Logging tag
static const char *TAG = "quicvc_esp32";

// QUICVC default port
#define QUICVC_DEFAULT_PORT 443

// Packet buffer size
#define QUICVC_PACKET_BUF_SIZE 4096

// Initial salt for key derivation
static const uint8_t QUICVC_INITIAL_SALT[16] = {
    0x38, 0x76, 0x2c, 0xf7, 0xf5, 0x59, 0x34, 0xb3,
    0x4d, 0x17, 0x9a, 0xe6, 0xa4, 0xc8, 0x0c, 0xad
};

// Forward declarations for internal functions
static esp_err_t quicvc_init_socket(int *socket_fd, uint16_t port);
static esp_err_t quicvc_derive_keys(quicvc_connection_t *conn);
static esp_err_t quicvc_send_packet(quicvc_connection_t *conn, quicvc_packet_type_t type, 
                                   const uint8_t *payload, size_t payload_len);
static esp_err_t quicvc_handle_packet(quicvc_connection_t *conn, quicvc_packet_type_t type,
                                     const uint8_t *payload, size_t payload_len);
static esp_err_t quicvc_generate_connection_id(uint8_t *cid, uint8_t *len);
static esp_err_t quicvc_init_crypto(quicvc_crypto_t *crypto);
static void quicvc_cleanup_crypto(quicvc_crypto_t *crypto);

/**
 * Initialize the QUICVC library
 */
esp_err_t quicvc_init(void) {
    ESP_LOGI(TAG, "Initializing QUICVC library (version %d)", QUICVC_VERSION);
    return ESP_OK;
}

/**
 * Create a new QUICVC connection
 */
esp_err_t quicvc_connection_create(quicvc_connection_t *conn, bool is_server, uint16_t port) {
    if (conn == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    // Initialize connection structure
    memset(conn, 0, sizeof(quicvc_connection_t));
    conn->socket_fd = -1;
    conn->state = QUICVC_STATE_UNINIT;
    conn->is_server = is_server;
    
    // Use default port if none specified
    if (port == 0) {
        port = QUICVC_DEFAULT_PORT;
    }
    
    // Initialize UDP socket
    esp_err_t err = quicvc_init_socket(&conn->socket_fd, port);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to initialize socket: %d", err);
        return err;
    }
    
    // Generate source connection ID
    if (quicvc_generate_connection_id(conn->scid, &conn->scid_len) != ESP_OK) {
        ESP_LOGE(TAG, "Failed to generate connection ID");
        close(conn->socket_fd);
        conn->socket_fd = -1;
        return ESP_FAIL;
    }
    
    // Initialize packet number
    conn->next_packet_number = 0;
    conn->largest_received = 0;
    
    // Set current time as last activity
    conn->last_activity_ms = esp_timer_get_time() / 1000;
    
    // Initialize crypto context
    err = quicvc_init_crypto(&conn->crypto);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to initialize crypto context: %d", err);
        close(conn->socket_fd);
        conn->socket_fd = -1;
        return err;
    }
    
    // Mark as initialized
    conn->state = QUICVC_STATE_INIT;
    
    ESP_LOGI(TAG, "Created QUICVC connection (server: %d, port: %d)", is_server, port);
    ESP_LOGI(TAG, "Connection ID: %02x%02x%02x%02x...", 
            conn->scid[0], conn->scid[1], conn->scid[2], conn->scid[3]);
    
    return ESP_OK;
}

/**
 * Initialize socket for QUICVC
 */
static esp_err_t quicvc_init_socket(int *socket_fd, uint16_t port) {
    if (socket_fd == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    // Create UDP socket
    *socket_fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (*socket_fd < 0) {
        ESP_LOGE(TAG, "Failed to create socket: %d", errno);
        return ESP_FAIL;
    }
    
    // Set socket to non-blocking
    int flags = fcntl(*socket_fd, F_GETFL, 0);
    fcntl(*socket_fd, F_SETFL, flags | O_NONBLOCK);
    
    // Bind to specified port
    struct sockaddr_in addr = {
        .sin_family = AF_INET,
        .sin_port = htons(port),
        .sin_addr.s_addr = htonl(INADDR_ANY)
    };
    
    if (bind(*socket_fd, (struct sockaddr *)&addr, sizeof(addr)) < 0) {
        ESP_LOGE(TAG, "Failed to bind socket to port %d: %d", port, errno);
        close(*socket_fd);
        *socket_fd = -1;
        return ESP_FAIL;
    }
    
    return ESP_OK;
}

/**
 * Generate a random connection ID
 */
static esp_err_t quicvc_generate_connection_id(uint8_t *cid, uint8_t *len) {
    if (cid == NULL || len == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    // Use 16 bytes for connection ID
    *len = 16;
    
    // Generate random bytes
    esp_fill_random(cid, *len);
    
    return ESP_OK;
}

/**
 * Initialize crypto context
 */
static esp_err_t quicvc_init_crypto(quicvc_crypto_t *crypto) {
    if (crypto == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    // Initialize GCM contexts
    mbedtls_gcm_init(&crypto->gcm_tx);
    mbedtls_gcm_init(&crypto->gcm_rx);
    
    // Generate random IV values
    esp_fill_random(crypto->tx_iv, sizeof(crypto->tx_iv));
    esp_fill_random(crypto->rx_iv, sizeof(crypto->rx_iv));
    
    // Keys will be derived when credentials are set
    
    crypto->initialized = true;
    
    return ESP_OK;
}

/**
 * Cleanup crypto context
 */
static void quicvc_cleanup_crypto(quicvc_crypto_t *crypto) {
    if (crypto == NULL) {
        return;
    }
    
    mbedtls_gcm_free(&crypto->gcm_tx);
    mbedtls_gcm_free(&crypto->gcm_rx);
    
    crypto->initialized = false;
}

/**
 * Set local credential for a connection
 */
esp_err_t quicvc_set_credential(quicvc_connection_t *conn, const quicvc_credential_t *credential) {
    if (conn == NULL || credential == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->state == QUICVC_STATE_UNINIT) {
        ESP_LOGE(TAG, "Connection not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Copy credential
    memcpy(&conn->local_credential, credential, sizeof(quicvc_credential_t));
    
    // Derive keys if we have both credentials
    if (conn->has_remote_credential) {
        return quicvc_derive_keys(conn);
    }
    
    return ESP_OK;
}

/**
 * Derive keys from credentials
 */
static esp_err_t quicvc_derive_keys(quicvc_connection_t *conn) {
    if (conn == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!conn->crypto.initialized) {
        ESP_LOGE(TAG, "Crypto context not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Create a context with credential values
    mbedtls_md_context_t ctx;
    const mbedtls_md_info_t *md_info = mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
    
    mbedtls_md_init(&ctx);
    if (mbedtls_md_setup(&ctx, md_info, 0) != 0) {
        ESP_LOGE(TAG, "Failed to set up MD context");
        mbedtls_md_free(&ctx);
        return ESP_FAIL;
    }
    
    mbedtls_md_starts(&ctx);
    
    // Add credential fields to the key material
    // Local credential ID
    mbedtls_md_update(&ctx, (const unsigned char*)conn->local_credential.id, 
                     strlen(conn->local_credential.id));
    // Remote credential ID
    mbedtls_md_update(&ctx, (const unsigned char*)conn->remote_credential.id, 
                     strlen(conn->remote_credential.id));
    // Local device ID
    mbedtls_md_update(&ctx, (const unsigned char*)conn->local_credential.device_id, 
                     strlen(conn->local_credential.device_id));
    // Remote device ID
    mbedtls_md_update(&ctx, (const unsigned char*)conn->remote_credential.device_id, 
                     strlen(conn->remote_credential.device_id));
    
    // Add initial salt
    mbedtls_md_update(&ctx, QUICVC_INITIAL_SALT, sizeof(QUICVC_INITIAL_SALT));
    
    // Determine which is client and which is server for key separation
    const unsigned char *client_label = (unsigned char*)"client";
    const unsigned char *server_label = (unsigned char*)"server";
    
    // Compute base key material
    uint8_t base_key[32];
    mbedtls_md_finish(&ctx, base_key);
    
    // Derive separate keys for transmit and receive
    mbedtls_md_starts(&ctx);
    mbedtls_md_update(&ctx, base_key, 32);
    mbedtls_md_update(&ctx, conn->is_server ? server_label : client_label, 
                     conn->is_server ? 6 : 6);
    mbedtls_md_finish(&ctx, conn->crypto.tx_key);
    
    mbedtls_md_starts(&ctx);
    mbedtls_md_update(&ctx, base_key, 32);
    mbedtls_md_update(&ctx, conn->is_server ? client_label : server_label, 
                     conn->is_server ? 6 : 6);
    mbedtls_md_finish(&ctx, conn->crypto.rx_key);
    
    // Set up GCM with the derived keys
    if (mbedtls_gcm_setkey(&conn->crypto.gcm_tx, MBEDTLS_CIPHER_ID_AES, 
                         conn->crypto.tx_key, 256) != 0) {
        ESP_LOGE(TAG, "Failed to set TX key");
        mbedtls_md_free(&ctx);
        return ESP_FAIL;
    }
    
    if (mbedtls_gcm_setkey(&conn->crypto.gcm_rx, MBEDTLS_CIPHER_ID_AES, 
                         conn->crypto.rx_key, 256) != 0) {
        ESP_LOGE(TAG, "Failed to set RX key");
        mbedtls_md_free(&ctx);
        return ESP_FAIL;
    }
    
    mbedtls_md_free(&ctx);
    
    ESP_LOGI(TAG, "Derived keys from credentials");
    
    return ESP_OK;
}

/**
 * Connect to a remote endpoint
 */
esp_err_t quicvc_connect(quicvc_connection_t *conn, const char *addr, uint16_t port) {
    if (conn == NULL || addr == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->state == QUICVC_STATE_UNINIT) {
        ESP_LOGE(TAG, "Connection not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (conn->is_server) {
        ESP_LOGE(TAG, "Cannot connect server connection");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Save remote address and port
    strncpy(conn->remote_addr, addr, sizeof(conn->remote_addr) - 1);
    conn->remote_port = port;
    
    // Change state to handshake
    conn->state = QUICVC_STATE_HANDSHAKE;
    
    // Prepare initial packet with our credential
    uint8_t payload[1024];
    uint16_t payload_len = 0;
    
    // Add frame type
    payload[payload_len++] = QUICVC_FRAME_CREDENTIAL;
    
    // Add credential size (2 bytes, little-endian)
    uint16_t cred_size = sizeof(quicvc_credential_t);
    payload[payload_len++] = cred_size & 0xFF;
    payload[payload_len++] = (cred_size >> 8) & 0xFF;
    
    // Add credential data
    memcpy(&payload[payload_len], &conn->local_credential, sizeof(quicvc_credential_t));
    payload_len += sizeof(quicvc_credential_t);
    
    // Send initial packet
    ESP_LOGI(TAG, "Sending initial packet to %s:%d", addr, port);
    return quicvc_send_packet(conn, QUICVC_PACKET_INITIAL, payload, payload_len);
}

/**
 * Send a packet over the UDP socket
 */
static esp_err_t quicvc_send_packet(quicvc_connection_t *conn, quicvc_packet_type_t type, 
                                   const uint8_t *payload, size_t payload_len) {
    if (conn == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->socket_fd < 0) {
        ESP_LOGE(TAG, "Socket not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (!conn->crypto.initialized) {
        ESP_LOGE(TAG, "Crypto not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Allocate buffer for the packet (header + payload + auth tag)
    uint8_t packet_buf[QUICVC_MAX_PACKET_SIZE];
    size_t packet_len = 0;
    
    // Packet header:
    // Flags (1 byte: type)
    // Version (4 bytes)
    // DCID Len (1 byte)
    // SCID Len (1 byte)
    // DCID (variable)
    // SCID (variable)
    // Packet Number (8 bytes)
    
    size_t header_len = 1 + 4 + 1 + 1 + conn->dcid_len + conn->scid_len + 8;
    if (header_len + payload_len + 16 > QUICVC_MAX_PACKET_SIZE) { // 16 bytes for GCM tag
        ESP_LOGE(TAG, "Packet too large: header=%zu, payload=%zu", header_len, payload_len);
        return ESP_ERR_INVALID_SIZE;
    }
    
    // --- Construct Packet Header ---
    uint8_t *p = packet_buf;
    *p++ = (uint8_t)type;                                  // Flags (Packet type)
    uint32_t version_net = htonl(QUICVC_VERSION);
    memcpy(p, &version_net, 4); p += 4;                   // Version
    *p++ = conn->dcid_len;                                // DCID Len
    *p++ = conn->scid_len;                                // SCID Len
    memcpy(p, conn->dcid, conn->dcid_len); p += conn->dcid_len; // DCID
    memcpy(p, conn->scid, conn->scid_len); p += conn->scid_len; // SCID
    uint64_t pn_net = htobe64(conn->next_packet_number);  // Packet Number (network byte order)
    memcpy(p, &pn_net, 8); p += 8;
    
    packet_len = header_len;
    
    // --- Encrypt Payload ---
    uint8_t encrypted_payload[payload_len + 16]; // Payload + GCM tag
    size_t encrypted_payload_len = 0;
    uint8_t nonce[12];
    
    // Create nonce from packet number and IV
    memset(nonce, 0, sizeof(nonce));
    memcpy(nonce, conn->crypto.tx_iv, 4); // First 4 bytes from IV
    uint64_t pn_le = htole64(conn->next_packet_number); // Use little-endian PN for nonce XORing
    for (int i = 0; i < 8; ++i) {
        nonce[4 + i] = conn->crypto.tx_iv[4 + i] ^ ((pn_le >> (i * 8)) & 0xFF);
    }

    int ret = mbedtls_gcm_crypt_and_tag(&conn->crypto.gcm_tx,
                                       MBEDTLS_GCM_ENCRYPT,
                                       payload_len,
                                       nonce, sizeof(nonce),
                                       packet_buf, header_len, // Additional authenticated data (header)
                                       payload,
                                       encrypted_payload,
                                       16, encrypted_payload + payload_len); // Tag appended

    if (ret != 0) {
        ESP_LOGE(TAG, "Failed to encrypt packet: -0x%04x", -ret);
        return ESP_FAIL;
    }
    encrypted_payload_len = payload_len + 16;

    // Copy encrypted payload + tag to packet buffer
    memcpy(p, encrypted_payload, encrypted_payload_len);
    packet_len += encrypted_payload_len;
    
    // --- Send Packet ---
    struct sockaddr_in dest_addr;
    dest_addr.sin_family = AF_INET;
    dest_addr.sin_port = htons(conn->remote_port);
    if (inet_pton(AF_INET, conn->remote_addr, &dest_addr.sin_addr) <= 0) {
        ESP_LOGE(TAG, "Invalid remote address: %s", conn->remote_addr);
        return ESP_ERR_INVALID_ARG;
    }

    ssize_t sent = sendto(conn->socket_fd, packet_buf, packet_len, 0,
                         (struct sockaddr *)&dest_addr, sizeof(dest_addr));

    if (sent < 0) {
        ESP_LOGE(TAG, "Failed to send packet: %d", errno);
        return ESP_FAIL;
    }
    
    if (sent != packet_len) {
        ESP_LOGW(TAG, "Partial packet sent: %zd/%zu", sent, packet_len);
        // Handle partial send? For UDP, likely indicates an issue.
        return ESP_FAIL;
    }
    
    conn->next_packet_number++;
    // Update stats (implement later)
    
    // Update last activity time
    conn->last_activity_ms = esp_timer_get_time() / 1000;
    
    return ESP_OK;
}

/**
 * Process incoming packets for a connection
 */
esp_err_t quicvc_process_packets(quicvc_connection_t *conn, uint32_t timeout_ms) {
    if (conn == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->socket_fd < 0) {
        ESP_LOGE(TAG, "Socket not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Set socket receive timeout
    struct timeval tv;
    tv.tv_sec = timeout_ms / 1000;
    tv.tv_usec = (timeout_ms % 1000) * 1000;
    
    if (setsockopt(conn->socket_fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv)) < 0) {
        ESP_LOGE(TAG, "Failed to set socket timeout: %d", errno);
        return ESP_FAIL; 
    }
    
    uint8_t packet_buf[QUICVC_MAX_PACKET_SIZE];
    struct sockaddr_in from_addr;
    socklen_t from_len = sizeof(from_addr);
    
    ssize_t received = recvfrom(conn->socket_fd, packet_buf, sizeof(packet_buf), 0,
                               (struct sockaddr *)&from_addr, &from_len);
    
    if (received < 0) {
        if (errno == EAGAIN || errno == EWOULDBLOCK) {
            // Timeout - expected, not an error
            return ESP_ERR_TIMEOUT;
        }
        ESP_LOGE(TAG, "Failed to receive packet: %d", errno);
        return ESP_FAIL;
    }
    
    if (received == 0) {
        // Should not happen with UDP?
        return ESP_ERR_TIMEOUT; 
    }
    
    // --- Parse Packet Header ---
    if (received < 1 + 4 + 1 + 1 + 8) { // Minimum header size (no CIDs)
        ESP_LOGW(TAG, "Received packet too small for header: %zd bytes", received);
        return ESP_ERR_INVALID_SIZE;
    }
    
    uint8_t *p = packet_buf;
    quicvc_packet_type_t packet_type = (quicvc_packet_type_t)*p++;
    
    uint32_t version;
    memcpy(&version, p, 4); version = ntohl(version); p += 4;
    if (version != QUICVC_VERSION) {
        ESP_LOGW(TAG, "Received packet with wrong version: %u", version);
        // TODO: Send version negotiation?
        return ESP_ERR_INVALID_VERSION;
    }
    
    uint8_t dcid_len = *p++;
    uint8_t scid_len = *p++;
    
    if (dcid_len > QUICVC_MAX_CID_LEN || scid_len > QUICVC_MAX_CID_LEN) {
        ESP_LOGW(TAG, "Received packet with invalid CID lengths: DCID=%u, SCID=%u", dcid_len, scid_len);
        return ESP_ERR_INVALID_SIZE;
    }
    
    size_t header_len = 1 + 4 + 1 + 1 + dcid_len + scid_len + 8;
    if (received < header_len + 16) { // Must have header and GCM tag
        ESP_LOGW(TAG, "Received packet too small for payload/tag: %zd bytes, header %zu", received, header_len);
        return ESP_ERR_INVALID_SIZE;
    }
    
    uint8_t dcid[QUICVC_MAX_CID_LEN];
    uint8_t scid[QUICVC_MAX_CID_LEN];
    memcpy(dcid, p, dcid_len); p += dcid_len;
    memcpy(scid, p, scid_len); p += scid_len;
    
    uint64_t packet_number;
    memcpy(&packet_number, p, 8); packet_number = be64toh(packet_number); p += 8;

    // --- Validate Connection ---
    // Check if DCID matches our SCID
    if (dcid_len != conn->scid_len || memcmp(dcid, conn->scid, conn->scid_len) != 0) {
        ESP_LOGW(TAG, "Received packet for wrong connection ID");
        // TODO: Handle potentially new connections for server?
        return ESP_ERR_NOT_FOUND;
    }

    // If this is the first packet from the peer, store SCID as our DCID
    if (conn->dcid_len == 0 && conn->state != QUICVC_STATE_HANDSHAKE && conn->is_server) {
        conn->dcid_len = scid_len;
        memcpy(conn->dcid, scid, scid_len);
        // Store remote address
        inet_ntop(AF_INET, &from_addr.sin_addr, conn->remote_addr, sizeof(conn->remote_addr));
        conn->remote_port = ntohs(from_addr.sin_port);
        ESP_LOGI(TAG, "Received first packet from %s:%d, setting DCID", conn->remote_addr, conn->remote_port);
    } else if (conn->state == QUICVC_STATE_HANDSHAKE && !conn->is_server) {
        // Client expecting handshake response, store server's SCID as DCID
        conn->dcid_len = scid_len;
        memcpy(conn->dcid, scid, scid_len);
    }

    // --- Decrypt Payload ---
    size_t encrypted_payload_len = received - header_len;
    if (encrypted_payload_len < 16) { // Must have at least the GCM tag
        ESP_LOGW(TAG, "Received packet with no encrypted payload (only tag?)");
        return ESP_ERR_INVALID_SIZE;
    }
    size_t payload_len = encrypted_payload_len - 16;
    uint8_t payload[payload_len > 0 ? payload_len : 1]; // Avoid zero-size array
    
    uint8_t nonce[12];
    memset(nonce, 0, sizeof(nonce));
    memcpy(nonce, conn->crypto.rx_iv, 4);
    uint64_t pn_le = htole64(packet_number);
    for (int i = 0; i < 8; ++i) {
        nonce[4 + i] = conn->crypto.rx_iv[4 + i] ^ ((pn_le >> (i * 8)) & 0xFF);
    }

    int ret = mbedtls_gcm_auth_decrypt(&conn->crypto.gcm_rx,
                                      payload_len,
                                      nonce, sizeof(nonce),
                                      packet_buf, header_len,      // AAD (header)
                                      p + payload_len, 16,        // Tag is after payload
                                      p,                         // Ciphertext
                                      payload);                  // Plaintext output

    if (ret != 0) {
        ESP_LOGE(TAG, "Failed to decrypt/authenticate packet %llu: -0x%04x", packet_number, -ret);
        return ESP_ERR_INVALID_MAC;
    }

    // Update largest received packet number
    if (packet_number > conn->largest_received) {
        conn->largest_received = packet_number;
    }
    // TODO: ACK handling

    // --- Handle Packet Content ---
    esp_err_t handle_err = quicvc_handle_packet(conn, packet_type, payload, payload_len);
    
    // Update last activity time
    conn->last_activity_ms = esp_timer_get_time() / 1000;
    
    return handle_err;
}

/**
 * Handle the content of a decrypted packet
 */
static esp_err_t quicvc_handle_packet(quicvc_connection_t *conn, quicvc_packet_type_t type,
                                     const uint8_t *payload, size_t payload_len) {
    ESP_LOGD(TAG, "Handling packet type %d, len %zu", type, payload_len);

    switch (type) {
        case QUICVC_PACKET_INITIAL:
        case QUICVC_PACKET_HANDSHAKE:
            // Handle frames within the packet (expecting CREDENTIAL frame)
            if (payload_len < 1) {
                ESP_LOGW(TAG, "Handshake packet too small");
                return ESP_ERR_INVALID_SIZE;
            }
            if (payload[0] == QUICVC_FRAME_CREDENTIAL) {
                if (payload_len < 3) {
                    ESP_LOGW(TAG, "Credential frame header too small");
                    return ESP_ERR_INVALID_SIZE;
                }
                uint16_t cred_size = payload[1] | (payload[2] << 8);
                if (cred_size != sizeof(quicvc_credential_t)) {
                    ESP_LOGW(TAG, "Credential frame size mismatch: expected %zu, got %u", 
                             sizeof(quicvc_credential_t), cred_size);
                    return ESP_ERR_INVALID_SIZE;
                }
                if (payload_len < 3 + cred_size) {
                    ESP_LOGW(TAG, "Credential frame payload too small");
                    return ESP_ERR_INVALID_SIZE;
                }
                
                // Copy remote credential
                memcpy(&conn->remote_credential, payload + 3, sizeof(quicvc_credential_t));
                conn->has_remote_credential = true;
                ESP_LOGI(TAG, "Received credential from peer: ID=%s, Device=%s",
                         conn->remote_credential.id, conn->remote_credential.device_id);
                
                // Derive keys now that we have both credentials
                esp_err_t key_err = quicvc_derive_keys(conn);
                if (key_err != ESP_OK) {
                    return key_err;
                }
                
                // Server responds with its own credential in a HANDSHAKE packet
                if (conn->is_server) {
                    uint8_t response_payload[1024];
                    uint16_t response_payload_len = 0;
                    
                    response_payload[response_payload_len++] = QUICVC_FRAME_CREDENTIAL;
                    uint16_t local_cred_size = sizeof(quicvc_credential_t);
                    response_payload[response_payload_len++] = local_cred_size & 0xFF;
                    response_payload[response_payload_len++] = (local_cred_size >> 8) & 0xFF;
                    memcpy(&response_payload[response_payload_len], &conn->local_credential, sizeof(quicvc_credential_t));
                    response_payload_len += sizeof(quicvc_credential_t);
                    
                    ESP_LOGI(TAG, "Sending handshake response with credential");
                    quicvc_send_packet(conn, QUICVC_PACKET_HANDSHAKE, response_payload, response_payload_len);
                    
                    // Server moves to connected state after sending response
                    conn->state = QUICVC_STATE_CONNECTED;
                    ESP_LOGI(TAG, "Server connection established with %s:%d", conn->remote_addr, conn->remote_port);
                } else {
                    // Client moves to connected state after receiving handshake response
                    conn->state = QUICVC_STATE_CONNECTED;
                    ESP_LOGI(TAG, "Client connection established with %s:%d", conn->remote_addr, conn->remote_port);
                    // Client should potentially send an ACK here?
                }
            } else {
                ESP_LOGW(TAG, "Unexpected frame type in handshake packet: %d", payload[0]);
                return ESP_ERR_INVALID_STATE;
            }
            break;

        case QUICVC_PACKET_DATA:
            if (conn->state != QUICVC_STATE_CONNECTED) {
                ESP_LOGW(TAG, "Received data packet before connection established");
                return ESP_ERR_INVALID_STATE;
            }
            // Handle frames (expecting STREAM frame)
            // Simple Phase 1: assume single STREAM frame occupies the whole payload
            if (payload_len < 1) {
                 ESP_LOGW(TAG, "Data packet too small for frame type");
                 return ESP_ERR_INVALID_SIZE;
            }
            if (payload[0] == QUICVC_FRAME_STREAM) {
                 if (payload_len < 3) { // Type + Length
                     ESP_LOGW(TAG, "Stream frame header too small");
                     return ESP_ERR_INVALID_SIZE;
                 }
                 uint16_t stream_len = payload[1] | (payload[2] << 8);
                 if (payload_len < 3 + stream_len) {
                     ESP_LOGW(TAG, "Stream frame payload too small");
                     return ESP_ERR_INVALID_SIZE;
                 }
                 
                 // Append data to receive buffer
                 size_t space_available = sizeof(conn->rx_buffer) - conn->rx_buffer_len;
                 size_t to_copy = (stream_len < space_available) ? stream_len : space_available;
                 
                 if (to_copy < stream_len) {
                     ESP_LOGW(TAG, "Receive buffer full, discarding %zu bytes", stream_len - to_copy);
                     // TODO: Implement flow control
                 }
                 
                 if (to_copy > 0) {
                    memcpy(conn->rx_buffer + conn->rx_buffer_len, payload + 3, to_copy);
                    conn->rx_buffer_len += to_copy;
                    ESP_LOGD(TAG, "Received %u stream bytes, buffer now %u bytes", (unsigned)to_copy, conn->rx_buffer_len);
                 }
            } else {
                 ESP_LOGW(TAG, "Unexpected frame type in data packet: %d", payload[0]);
                 return ESP_ERR_INVALID_STATE;
            }
            break;

        case QUICVC_PACKET_ACK:
            // TODO: Handle ACKs to manage retransmissions
            ESP_LOGD(TAG, "Received ACK packet (handling not implemented)");
            break;

        case QUICVC_PACKET_CLOSE:
            ESP_LOGI(TAG, "Received CLOSE packet");
            conn->state = QUICVC_STATE_CLOSED;
            // Respond with CLOSE? (If not already closed)
            break;

        case QUICVC_PACKET_RETRY:
            ESP_LOGW(TAG, "Received RETRY packet (handling not implemented)");
            // TODO: Handle retry packets (address validation)
            break;

        default:
            ESP_LOGW(TAG, "Received unknown packet type: %d", type);
            return ESP_ERR_NOT_SUPPORTED;
    }

    return ESP_OK;
}

/**
 * Accept an incoming connection
 */
esp_err_t quicvc_accept(quicvc_connection_t *conn, uint32_t timeout_ms) {
    if (conn == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->state == QUICVC_STATE_UNINIT) {
        ESP_LOGE(TAG, "Connection not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (!conn->is_server) {
        ESP_LOGE(TAG, "Cannot accept client connection");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Process packets until handshake complete or timeout
    uint64_t start_time = esp_timer_get_time() / 1000;
    while (conn->state != QUICVC_STATE_CONNECTED) {
        uint32_t remaining_timeout = 0;
        if (timeout_ms > 0) {
            uint64_t elapsed = (esp_timer_get_time() / 1000) - start_time;
            if (elapsed >= timeout_ms) {
                ESP_LOGW(TAG, "Accept timed out after %llu ms", elapsed);
                return ESP_ERR_TIMEOUT;
            }
            remaining_timeout = timeout_ms - elapsed;
        }
        
        esp_err_t err = quicvc_process_packets(conn, remaining_timeout > 100 ? 100 : remaining_timeout); // Poll with smaller interval
        
        if (err != ESP_OK && err != ESP_ERR_TIMEOUT) {
            // Real error during packet processing
            ESP_LOGE(TAG, "Error processing packets during accept: %d", err);
            return err;
        }
        
        // Check state again after processing packet
        if (conn->state == QUICVC_STATE_CONNECTED) {
            break;
        }
    }
    
    ESP_LOGI(TAG, "Connection accepted from %s:%d", conn->remote_addr, conn->remote_port);
    return ESP_OK;
}

/**
 * Send data over a QUICVC connection
 */
esp_err_t quicvc_send(quicvc_connection_t *conn, const void *data, size_t len) {
    if (conn == NULL || (data == NULL && len > 0)) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->state != QUICVC_STATE_CONNECTED) {
        ESP_LOGE(TAG, "Connection not established for sending");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Prepare data packet with stream frame
    // Max payload per packet: QUICVC_MAX_PACKET_SIZE - header_len - crypto_overhead (GCM tag)
    // For simplicity in Phase 1, send data in one STREAM frame if it fits.
    
    size_t frame_header_len = 1 + 2; // Type + Length
    size_t max_data_in_frame = QUICVC_MAX_PACKET_SIZE - (1 + 4 + 1 + 1 + conn->dcid_len + conn->scid_len + 8) - 16 - frame_header_len;
    
    if (len > max_data_in_frame) {
        ESP_LOGE(TAG, "Data too large for single packet/frame: %zu bytes (max %zu)", len, max_data_in_frame);
        // TODO: Implement stream segmentation across multiple packets
        return ESP_ERR_INVALID_SIZE;
    }

    uint8_t payload[frame_header_len + len];
    uint16_t payload_len = 0;
    
    // Add frame type
    payload[payload_len++] = QUICVC_FRAME_STREAM;
    
    // Add frame length (2 bytes, little-endian)
    payload[payload_len++] = len & 0xFF;
    payload[payload_len++] = (len >> 8) & 0xFF;
    
    // Add data
    memcpy(&payload[payload_len], data, len);
    payload_len += len;
    
    // Send data packet
    return quicvc_send_packet(conn, QUICVC_PACKET_DATA, payload, payload_len);
}

/**
 * Receive data from a QUICVC connection
 */
esp_err_t quicvc_recv(quicvc_connection_t *conn, void *data, size_t *len, uint32_t timeout_ms) {
    if (conn == NULL || data == NULL || len == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->state != QUICVC_STATE_CONNECTED && conn->state != QUICVC_STATE_CLOSING) {
        ESP_LOGE(TAG, "Connection not established for receiving");
        return ESP_ERR_INVALID_STATE;
    }
    
    size_t max_read = *len;
    *len = 0; // Initialize bytes received to 0
    
    uint64_t start_time = esp_timer_get_time() / 1000;
    
    while (true) {
        // Check if data is already available in the buffer
        if (conn->rx_buffer_len > conn->rx_buffer_pos) {
            size_t available = conn->rx_buffer_len - conn->rx_buffer_pos;
            size_t to_copy = (available < max_read) ? available : max_read;
            
            memcpy(data, conn->rx_buffer + conn->rx_buffer_pos, to_copy);
            conn->rx_buffer_pos += to_copy;
            *len = to_copy;
            
            // Reset buffer if fully consumed
            if (conn->rx_buffer_pos == conn->rx_buffer_len) {
                conn->rx_buffer_pos = 0;
                conn->rx_buffer_len = 0;
            }
            return ESP_OK;
        }
        
        // If no data in buffer, try processing packets
        if (conn->state == QUICVC_STATE_CLOSING || conn->state == QUICVC_STATE_CLOSED) {
            // Don't try to receive more if closing/closed and buffer is empty
            return ESP_FAIL; // Or a specific error like ESP_ERR_CONN_CLOSED?
        }

        uint32_t remaining_timeout = 0;
        if (timeout_ms > 0) {
            uint64_t elapsed = (esp_timer_get_time() / 1000) - start_time;
            if (elapsed >= timeout_ms) {
                return ESP_ERR_TIMEOUT; // Timeout occurred
            }
            remaining_timeout = timeout_ms - elapsed;
        }
        
        esp_err_t err = quicvc_process_packets(conn, remaining_timeout > 10 ? 10 : remaining_timeout); // Short poll
        
        if (err != ESP_OK && err != ESP_ERR_TIMEOUT) {
            // Real error during packet processing
            ESP_LOGE(TAG, "Error processing packets during recv: %d", err);
            return err;
        }
        
        // If timeout is 0 (non-blocking), return immediately if no data after one poll
        if (timeout_ms == 0 && err == ESP_ERR_TIMEOUT) {
            return ESP_ERR_TIMEOUT;
        }
        
        // Loop again to check buffer after processing packets
    }
}

/**
 * Close a QUICVC connection
 */
esp_err_t quicvc_close(quicvc_connection_t *conn) {
    if (conn == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->state == QUICVC_STATE_CLOSED || conn->state == QUICVC_STATE_UNINIT) {
        return ESP_OK; // Already closed or never initialized
    }
    
    ESP_LOGI(TAG, "Closing connection");
    conn->state = QUICVC_STATE_CLOSING;
    
    // Send CLOSE packet (empty payload)
    esp_err_t err = quicvc_send_packet(conn, QUICVC_PACKET_CLOSE, NULL, 0);
    if (err != ESP_OK) {
        ESP_LOGW(TAG, "Failed to send CLOSE packet: %d", err);
        // Continue with cleanup anyway
    }
    
    conn->state = QUICVC_STATE_CLOSED;
    
    // Cleanup resources associated with the connection (socket, crypto)
    if (conn->socket_fd >= 0) {
        close(conn->socket_fd);
        conn->socket_fd = -1;
    }
    quicvc_cleanup_crypto(&conn->crypto);
    
    return ESP_OK;
}

/**
 * Cleanup a QUICVC connection and free resources
 */
void quicvc_connection_destroy(quicvc_connection_t *conn) {
    if (conn == NULL) {
        return;
    }
    
    // Ensure connection is closed first
    if (conn->state != QUICVC_STATE_CLOSED && conn->state != QUICVC_STATE_UNINIT) {
        quicvc_close(conn);
    }
    
    // No dynamic allocations in quicvc_connection_t itself currently
    // If dynamic memory were used (e.g., larger buffers), free it here.
    memset(conn, 0, sizeof(quicvc_connection_t)); // Clear structure
    conn->state = QUICVC_STATE_UNINIT;
}

/**
 * Get statistics for a QUICVC connection
 * Note: Statistics are not implemented yet.
 */
esp_err_t quicvc_get_stats(const quicvc_connection_t *conn, quicvc_stats_t *stats) {
    if (conn == NULL || stats == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    // TODO: Implement actual statistics tracking
    memset(stats, 0, sizeof(quicvc_stats_t));
    
    ESP_LOGW(TAG, "Statistics gathering not implemented yet");
    
    return ESP_OK;
} 
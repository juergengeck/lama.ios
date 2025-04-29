/**
 * @file quicvc.c
 * @brief QUICVC Protocol Implementation
 * 
 * Implementation of QUIC with Verifiable Credentials for ESP32
 * Phase 1: Basic functionality for local communication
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
#include "mbedtls/md.h"
#include "mbedtls/cipher.h"
#include "mbedtls/aes.h"
#include "mbedtls/gcm.h"

#include "quicvc.h"

// Logging tag
static const char *TAG = "quicvc";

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
static esp_err_t quicvc_parse_packet(quicvc_connection_t *conn, const uint8_t *packet, 
                                    size_t packet_len, uint8_t *payload, size_t *payload_len);
static esp_err_t quicvc_handle_packet(quicvc_connection_t *conn, quicvc_packet_type_t type,
                                     const uint8_t *payload, size_t payload_len);
static esp_err_t quicvc_generate_connection_id(uint8_t *cid, uint8_t *len);

/**
 * Initialize the QUICVC library
 */
esp_err_t quicvc_init(void) {
    ESP_LOGI(TAG, "Initializing QUICVC library (version %d)", QUICVC_VERSION);
    // Nothing specific to initialize yet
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
    
    // Mark as initialized
    conn->state = QUICVC_STATE_INIT;
    
    ESP_LOGI(TAG, "Created QUICVC connection (server: %d, port: %d)", is_server, port);
    ESP_LOGI(TAG, "Connection ID: %02x%02x%02x%02x...", 
            conn->scid[0], conn->scid[1], conn->scid[2], conn->scid[3]);
    
    return ESP_OK;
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
        esp_err_t err = quicvc_process_packets(conn, 100); // 100ms polling interval
        
        if (err == ESP_OK) {
            // Packet processed, reset timer
            start_time = esp_timer_get_time() / 1000;
        } else if (err != ESP_ERR_TIMEOUT) {
            // Real error
            ESP_LOGE(TAG, "Error processing packets: %d", err);
            return err;
        }
        
        // Check for timeout
        if (timeout_ms > 0) {
            uint64_t elapsed = (esp_timer_get_time() / 1000) - start_time;
            if (elapsed >= timeout_ms) {
                ESP_LOGW(TAG, "Accept timed out after %llu ms", elapsed);
                return ESP_ERR_TIMEOUT;
            }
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
        ESP_LOGE(TAG, "Connection not established");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Prepare data packet with stream frame
    uint8_t payload[2048];
    uint16_t payload_len = 0;
    
    // Ensure we have room for the data
    if (len > sizeof(payload) - 3) {
        ESP_LOGE(TAG, "Data too large to send: %d bytes", len);
        return ESP_ERR_INVALID_SIZE;
    }
    
    // Add frame type
    payload[payload_len++] = QUICVC_FRAME_STREAM;
    
    // Add data length (2 bytes, little-endian)
    payload[payload_len++] = len & 0xFF;
    payload[payload_len++] = (len >> 8) & 0xFF;
    
    // Add data
    if (len > 0) {
        memcpy(&payload[payload_len], data, len);
        payload_len += len;
    }
    
    // Send data packet
    ESP_LOGI(TAG, "Sending %d bytes of data", len);
    return quicvc_send_packet(conn, QUICVC_PACKET_DATA, payload, payload_len);
}

/**
 * Receive data from a QUICVC connection
 */
esp_err_t quicvc_recv(quicvc_connection_t *conn, void *data, size_t *len, uint32_t timeout_ms) {
    if (conn == NULL || data == NULL || len == NULL || *len == 0) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->state != QUICVC_STATE_CONNECTED) {
        ESP_LOGE(TAG, "Connection not established");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Check if we have data in the buffer
    if (conn->rx_buffer_len > 0 && conn->rx_buffer_pos < conn->rx_buffer_len) {
        // We have data, copy it to output buffer
        size_t remain = conn->rx_buffer_len - conn->rx_buffer_pos;
        size_t copy_len = (remain < *len) ? remain : *len;
        
        memcpy(data, &conn->rx_buffer[conn->rx_buffer_pos], copy_len);
        conn->rx_buffer_pos += copy_len;
        
        // Update output length
        *len = copy_len;
        
        // If we've consumed all data, reset buffer
        if (conn->rx_buffer_pos >= conn->rx_buffer_len) {
            conn->rx_buffer_len = 0;
            conn->rx_buffer_pos = 0;
        }
        
        return ESP_OK;
    }
    
    // No data in buffer, process packets until we receive data or timeout
    uint64_t start_time = esp_timer_get_time() / 1000;
    while (conn->rx_buffer_len == 0) {
        esp_err_t err = quicvc_process_packets(conn, 100); // 100ms polling interval
        
        if (err == ESP_OK) {
            // Packet processed, check if we got data
            if (conn->rx_buffer_len > 0) {
                // We have data, copy it to output buffer
                size_t copy_len = (conn->rx_buffer_len < *len) ? conn->rx_buffer_len : *len;
                
                memcpy(data, conn->rx_buffer, copy_len);
                conn->rx_buffer_pos = copy_len;
                
                // Update output length
                *len = copy_len;
                
                // If we've consumed all data, reset buffer
                if (conn->rx_buffer_pos >= conn->rx_buffer_len) {
                    conn->rx_buffer_len = 0;
                    conn->rx_buffer_pos = 0;
                }
                
                return ESP_OK;
            }
        } else if (err != ESP_ERR_TIMEOUT) {
            // Real error
            ESP_LOGE(TAG, "Error processing packets: %d", err);
            return err;
        }
        
        // Check for timeout
        if (timeout_ms > 0) {
            uint64_t elapsed = (esp_timer_get_time() / 1000) - start_time;
            if (elapsed >= timeout_ms) {
                ESP_LOGW(TAG, "Receive timed out after %llu ms", elapsed);
                *len = 0;
                return ESP_ERR_TIMEOUT;
            }
        }
    }
    
    // This shouldn't be reached
    *len = 0;
    return ESP_ERR_TIMEOUT;
}

/**
 * Process incoming packets for a connection
 */
esp_err_t quicvc_process_packets(quicvc_connection_t *conn, uint32_t timeout_ms) {
    if (conn == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->state == QUICVC_STATE_UNINIT) {
        ESP_LOGE(TAG, "Connection not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Set up select timeout
    struct timeval tv;
    tv.tv_sec = timeout_ms / 1000;
    tv.tv_usec = (timeout_ms % 1000) * 1000;
    
    // Set up select set
    fd_set readfds;
    FD_ZERO(&readfds);
    FD_SET(conn->socket_fd, &readfds);
    
    // Wait for data
    int result = select(conn->socket_fd + 1, &readfds, NULL, NULL, &tv);
    if (result < 0) {
        ESP_LOGE(TAG, "Select failed: errno %d", errno);
        return ESP_FAIL;
    } else if (result == 0) {
        // Timeout
        return ESP_ERR_TIMEOUT;
    }
    
    // Receive packet
    uint8_t packet_buf[QUICVC_PACKET_BUF_SIZE];
    struct sockaddr_in from_addr;
    socklen_t from_len = sizeof(from_addr);
    
    int len = recvfrom(conn->socket_fd, packet_buf, sizeof(packet_buf), 0, 
                      (struct sockaddr *)&from_addr, &from_len);
    
    if (len < 0) {
        if (errno == EAGAIN || errno == EWOULDBLOCK) {
            return ESP_ERR_TIMEOUT;
        }
        ESP_LOGE(TAG, "Receive failed: errno %d", errno);
        return ESP_FAIL;
    }
    
    // If this is the first packet, save remote address
    if (conn->remote_addr[0] == 0) {
        inet_ntop(AF_INET, &from_addr.sin_addr, conn->remote_addr, sizeof(conn->remote_addr));
        conn->remote_port = ntohs(from_addr.sin_port);
        ESP_LOGI(TAG, "Received packet from %s:%d", conn->remote_addr, conn->remote_port);
    } else {
        // Verify source address
        char addr_str[16];
        inet_ntop(AF_INET, &from_addr.sin_addr, addr_str, sizeof(addr_str));
        
        if (strcmp(addr_str, conn->remote_addr) != 0 || ntohs(from_addr.sin_port) != conn->remote_port) {
            ESP_LOGW(TAG, "Received packet from unexpected source: %s:%d (expected %s:%d)",
                    addr_str, ntohs(from_addr.sin_port), conn->remote_addr, conn->remote_port);
            return ESP_ERR_INVALID_RESPONSE;
        }
    }
    
    // Parse packet
    uint8_t payload[QUICVC_PACKET_BUF_SIZE];
    size_t payload_len = sizeof(payload);
    quicvc_packet_type_t packet_type;
    
    // For now, packet type is the first byte
    packet_type = packet_buf[0] & 0x0F;
    
    // Extract payload (simple for now, no encryption in Phase 1)
    if (len < 1) {
        ESP_LOGW(TAG, "Packet too small: %d bytes", len);
        return ESP_ERR_INVALID_SIZE;
    }
    
    // In Phase 1, payload starts after header (just type byte for now)
    memcpy(payload, &packet_buf[1], len - 1);
    payload_len = len - 1;
    
    // Update last activity time
    conn->last_activity_ms = esp_timer_get_time() / 1000;
    
    // Handle the packet
    return quicvc_handle_packet(conn, packet_type, payload, payload_len);
}

/**
 * Close a QUICVC connection
 */
esp_err_t quicvc_close(quicvc_connection_t *conn) {
    if (conn == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->state == QUICVC_STATE_UNINIT || conn->state == QUICVC_STATE_CLOSED) {
        ESP_LOGW(TAG, "Connection already closed or not initialized");
        return ESP_OK;
    }
    
    // Send close frame if connected
    if (conn->state == QUICVC_STATE_CONNECTED || conn->state == QUICVC_STATE_HANDSHAKE) {
        uint8_t payload[3] = {QUICVC_FRAME_CLOSE, 0, 0}; // Close with reason 0
        quicvc_send_packet(conn, QUICVC_PACKET_DATA, payload, 3);
    }
    
    // Close socket
    if (conn->socket_fd >= 0) {
        close(conn->socket_fd);
        conn->socket_fd = -1;
    }
    
    // Update state
    conn->state = QUICVC_STATE_CLOSED;
    
    ESP_LOGI(TAG, "QUICVC connection closed");
    return ESP_OK;
}

/**
 * Cleanup a QUICVC connection and free resources
 */
void quicvc_connection_destroy(quicvc_connection_t *conn) {
    if (conn == NULL) {
        return;
    }
    
    // Make sure the connection is closed
    quicvc_close(conn);
}

/* ===== Internal functions ===== */

/**
 * Initialize a UDP socket for QUICVC
 */
static esp_err_t quicvc_init_socket(int *socket_fd, uint16_t port) {
    if (socket_fd == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    // Create a socket
    *socket_fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (*socket_fd < 0) {
        ESP_LOGE(TAG, "Unable to create socket: errno %d", errno);
        return ESP_FAIL;
    }
    
    // Configure socket to be non-blocking
    int flags = fcntl(*socket_fd, F_GETFL, 0);
    fcntl(*socket_fd, F_SETFL, flags | O_NONBLOCK);
    
    // Bind socket if port specified
    if (port > 0) {
        struct sockaddr_in addr = {
            .sin_family = AF_INET,
            .sin_addr.s_addr = htonl(INADDR_ANY),
            .sin_port = htons(port)
        };
        
        // Set socket option to reuse address/port
        int opt = 1;
        if (setsockopt(*socket_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt)) < 0) {
            ESP_LOGE(TAG, "Failed to set SO_REUSEADDR: errno %d", errno);
            close(*socket_fd);
            *socket_fd = -1;
            return ESP_FAIL;
        }
        
        if (bind(*socket_fd, (struct sockaddr *)&addr, sizeof(addr)) < 0) {
            ESP_LOGE(TAG, "Socket unable to bind to port %d: errno %d", port, errno);
            close(*socket_fd);
            *socket_fd = -1;
            return ESP_FAIL;
        }
        
        ESP_LOGI(TAG, "Socket bound to port %d", port);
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
    
    // For Phase 1, use a fixed-length 8-byte CID
    *len = 8;
    
    // Generate 8 random bytes
    for (int i = 0; i < *len; i++) {
        cid[i] = (uint8_t)rand();
    }
    
    return ESP_OK;
}

/**
 * Derive cryptographic keys from credentials
 */
static esp_err_t quicvc_derive_keys(quicvc_connection_t *conn) {
    if (conn == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    // In Phase 1, we'll derive simple keys from credential data
    
    // Create a context with credential values
    mbedtls_md_context_t ctx;
    mbedtls_md_init(&ctx);
    mbedtls_md_setup(&ctx, mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), 0);
    mbedtls_md_starts(&ctx);
    
    // Add credential fields to the key material
    mbedtls_md_update(&ctx, (const unsigned char*)conn->local_credential.id, 
                     strlen(conn->local_credential.id));
    mbedtls_md_update(&ctx, (const unsigned char*)conn->local_credential.issuer, 
                     strlen(conn->local_credential.issuer));
    mbedtls_md_update(&ctx, (const unsigned char*)conn->local_credential.subject, 
                     strlen(conn->local_credential.subject));
    
    // Add remote credential fields
    mbedtls_md_update(&ctx, (const unsigned char*)conn->remote_credential.id, 
                     strlen(conn->remote_credential.id));
    mbedtls_md_update(&ctx, (const unsigned char*)conn->remote_credential.issuer, 
                     strlen(conn->remote_credential.issuer));
    mbedtls_md_update(&ctx, (const unsigned char*)conn->remote_credential.subject, 
                     strlen(conn->remote_credential.subject));
    
    // Add initial salt
    mbedtls_md_update(&ctx, QUICVC_INITIAL_SALT, sizeof(QUICVC_INITIAL_SALT));
    
    // Get the key material
    uint8_t key_material[64];
    mbedtls_md_finish(&ctx, key_material);
    
    // Derive TX key
    mbedtls_md_starts(&ctx);
    mbedtls_md_update(&ctx, key_material, 32);
    mbedtls_md_update(&ctx, (const unsigned char*)"quicvc_tx_key", 12);
    mbedtls_md_finish(&ctx, conn->tx_key);
    
    // Derive RX key
    mbedtls_md_starts(&ctx);
    mbedtls_md_update(&ctx, key_material, 32);
    mbedtls_md_update(&ctx, (const unsigned char*)"quicvc_rx_key", 12);
    mbedtls_md_finish(&ctx, conn->rx_key);
    
    // Derive TX IV
    mbedtls_md_starts(&ctx);
    mbedtls_md_update(&ctx, key_material, 32);
    mbedtls_md_update(&ctx, (const unsigned char*)"quicvc_tx_iv", 11);
    uint8_t tx_iv_temp[32];
    mbedtls_md_finish(&ctx, tx_iv_temp);
    memcpy(conn->tx_iv, tx_iv_temp, 16);
    
    // Derive RX IV
    mbedtls_md_starts(&ctx);
    mbedtls_md_update(&ctx, key_material, 32);
    mbedtls_md_update(&ctx, (const unsigned char*)"quicvc_rx_iv", 11);
    uint8_t rx_iv_temp[32];
    mbedtls_md_finish(&ctx, rx_iv_temp);
    memcpy(conn->rx_iv, rx_iv_temp, 16);
    
    // Clean up
    mbedtls_md_free(&ctx);
    
    ESP_LOGI(TAG, "Derived cryptographic keys");
    return ESP_OK;
}

/**
 * Send a QUICVC packet
 */
static esp_err_t quicvc_send_packet(quicvc_connection_t *conn, quicvc_packet_type_t type, 
                                  const uint8_t *payload, size_t payload_len) {
    if (conn == NULL || (payload == NULL && payload_len > 0)) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (conn->socket_fd < 0) {
        ESP_LOGE(TAG, "Socket not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Prepare packet buffer
    uint8_t packet_buf[QUICVC_PACKET_BUF_SIZE];
    size_t packet_len = 0;
    
    // In Phase 1, packet format is simple:
    // [type (1 byte)][payload]
    packet_buf[packet_len++] = type & 0x0F;
    
    // Add payload (no encryption in Phase 1)
    if (payload_len > 0) {
        if (payload_len + packet_len > sizeof(packet_buf)) {
            ESP_LOGE(TAG, "Packet too large: %d bytes", payload_len + packet_len);
            return ESP_ERR_INVALID_SIZE;
        }
        
        memcpy(&packet_buf[packet_len], payload, payload_len);
        packet_len += payload_len;
    }
    
    // Send packet
    struct sockaddr_in dest_addr;
    dest_addr.sin_family = AF_INET;
    dest_addr.sin_port = htons(conn->remote_port);
    inet_pton(AF_INET, conn->remote_addr, &dest_addr.sin_addr);
    
    int err = sendto(conn->socket_fd, packet_buf, packet_len, 0, 
                   (struct sockaddr *)&dest_addr, sizeof(dest_addr));
    
    if (err < 0) {
        ESP_LOGE(TAG, "Error sending packet: errno %d", errno);
        return ESP_FAIL;
    }
    
    ESP_LOGI(TAG, "Sent %d-byte packet (type %d) to %s:%d", 
            packet_len, type, conn->remote_addr, conn->remote_port);
    
    // Update packet number and last activity
    conn->next_packet_number++;
    conn->last_activity_ms = esp_timer_get_time() / 1000;
    
    return ESP_OK;
}

/**
 * Handle a received packet
 */
static esp_err_t quicvc_handle_packet(quicvc_connection_t *conn, quicvc_packet_type_t type,
                                    const uint8_t *payload, size_t payload_len) {
    if (conn == NULL || (payload == NULL && payload_len > 0)) {
        return ESP_ERR_INVALID_ARG;
    }
    
    ESP_LOGI(TAG, "Handling packet type %d, length %d", type, payload_len);
    
    // Handle based on packet type
    switch (type) {
        case QUICVC_PACKET_INITIAL: {
            // Initial packets should contain a credential frame
            if (payload_len < 3 || payload[0] != QUICVC_FRAME_CREDENTIAL) {
                ESP_LOGW(TAG, "Initial packet missing credential frame");
                return ESP_ERR_INVALID_RESPONSE;
            }
            
            // Extract credential size
            uint16_t cred_size = payload[1] | (payload[2] << 8);
            
            // Validate size
            if (cred_size != sizeof(quicvc_credential_t) || payload_len < 3 + cred_size) {
                ESP_LOGW(TAG, "Invalid credential size: %d (expected %d)", 
                        cred_size, sizeof(quicvc_credential_t));
                return ESP_ERR_INVALID_SIZE;
            }
            
            // Extract credential
            memcpy(&conn->remote_credential, &payload[3], sizeof(quicvc_credential_t));
            conn->has_remote_credential = true;
            
            ESP_LOGI(TAG, "Received credential from: %s (device: %s)", 
                    conn->remote_credential.issuer, conn->remote_credential.device_id);
            
            // If server, send handshake packet
            if (conn->is_server) {
                // Prepare handshake packet with our credential
                uint8_t resp_payload[1024];
                uint16_t resp_len = 0;
                
                // Add frame type
                resp_payload[resp_len++] = QUICVC_FRAME_CREDENTIAL;
                
                // Add credential size (2 bytes, little-endian)
                uint16_t resp_cred_size = sizeof(quicvc_credential_t);
                resp_payload[resp_len++] = resp_cred_size & 0xFF;
                resp_payload[resp_len++] = (resp_cred_size >> 8) & 0xFF;
                
                // Add credential data
                memcpy(&resp_payload[resp_len], &conn->local_credential, sizeof(quicvc_credential_t));
                resp_len += sizeof(quicvc_credential_t);
                
                // Send handshake packet
                ESP_LOGI(TAG, "Sending handshake packet");
                quicvc_send_packet(conn, QUICVC_PACKET_HANDSHAKE, resp_payload, resp_len);
            }
            
            // Derive keys if we have both credentials
            if (conn->has_remote_credential) {
                quicvc_derive_keys(conn);
            }
            
            break;
        }
        
        case QUICVC_PACKET_HANDSHAKE: {
            // Handle handshake packet
            if (payload_len < 3 || payload[0] != QUICVC_FRAME_CREDENTIAL) {
                ESP_LOGW(TAG, "Handshake packet missing credential frame");
                return ESP_ERR_INVALID_RESPONSE;
            }
            
            // Extract credential size
            uint16_t cred_size = payload[1] | (payload[2] << 8);
            
            // Validate size
            if (cred_size != sizeof(quicvc_credential_t) || payload_len < 3 + cred_size) {
                ESP_LOGW(TAG, "Invalid credential size: %d (expected %d)", 
                        cred_size, sizeof(quicvc_credential_t));
                return ESP_ERR_INVALID_SIZE;
            }
            
            // Extract credential
            memcpy(&conn->remote_credential, &payload[3], sizeof(quicvc_credential_t));
            conn->has_remote_credential = true;
            
            ESP_LOGI(TAG, "Received credential from: %s (device: %s)", 
                    conn->remote_credential.issuer, conn->remote_credential.device_id);
            
            // Derive keys
            quicvc_derive_keys(conn);
            
            // Transition to connected state
            conn->state = QUICVC_STATE_CONNECTED;
            ESP_LOGI(TAG, "Connection established with %s:%d", 
                    conn->remote_addr, conn->remote_port);
            
            break;
        }
        
        case QUICVC_PACKET_DATA: {
            // Process data frames
            size_t pos = 0;
            
            while (pos < payload_len) {
                // Extract frame type
                uint8_t frame_type = payload[pos++];
                
                // Handle based on frame type
                switch (frame_type) {
                    case QUICVC_FRAME_STREAM: {
                        // Stream frame should contain data
                        if (pos + 2 > payload_len) {
                            ESP_LOGW(TAG, "Stream frame too short");
                            return ESP_ERR_INVALID_SIZE;
                        }
                        
                        // Extract data length
                        uint16_t data_len = payload[pos] | (payload[pos + 1] << 8);
                        pos += 2;
                        
                        // Validate length
                        if (pos + data_len > payload_len) {
                            ESP_LOGW(TAG, "Stream frame data too short: %d (expected %d)", 
                                    payload_len - pos, data_len);
                            return ESP_ERR_INVALID_SIZE;
                        }
                        
                        // Copy data to receive buffer
                        if (data_len > 0) {
                            if (data_len > sizeof(conn->rx_buffer)) {
                                ESP_LOGW(TAG, "Stream data too large for buffer: %d bytes", data_len);
                                return ESP_ERR_INVALID_SIZE;
                            }
                            
                            memcpy(conn->rx_buffer, &payload[pos], data_len);
                            conn->rx_buffer_len = data_len;
                            conn->rx_buffer_pos = 0;
                            
                            ESP_LOGI(TAG, "Received %d bytes of stream data", data_len);
                        }
                        
                        pos += data_len;
                        break;
                    }
                    
                    case QUICVC_FRAME_CLOSE: {
                        // Connection close frame
                        ESP_LOGI(TAG, "Received connection close frame");
                        conn->state = QUICVC_STATE_CLOSING;
                        break;
                    }
                    
                    default:
                        ESP_LOGW(TAG, "Unknown frame type: %d", frame_type);
                        return ESP_ERR_INVALID_RESPONSE;
                }
            }
            
            break;
        }
        
        default:
            ESP_LOGW(TAG, "Unknown packet type: %d", type);
            return ESP_ERR_INVALID_RESPONSE;
    }
    
    return ESP_OK;
} 
/**
 * @file quicvc_esp32.h
 * @brief QUICVC Protocol Implementation for ESP32
 * 
 * This file defines the QUICVC (QUIC with Verifiable Credentials) protocol
 * implementation for ESP32 devices, focusing on secure local communications
 * with mutual authentication using verifiable credentials instead of TLS.
 */

#pragma once

#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"
#include "mbedtls/md.h"
#include "mbedtls/cipher.h"
#include "mbedtls/gcm.h"

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief Maximum length for connection IDs 
 */
#define QUICVC_MAX_CID_LEN 20

/**
 * @brief QUICVC Protocol version 
 */
#define QUICVC_VERSION 1

/**
 * @brief Maximum packet size 
 */
#define QUICVC_MAX_PACKET_SIZE 1472

/**
 * @brief Verifiable Credential data structure 
 */
typedef struct {
    char id[128];              // Credential ID
    char issuer[64];           // Issuer identifier (Person ID)
    char subject[64];          // Subject identifier (Person ID)
    char device_id[64];        // Device identifier
    char device_type[32];      // Device type
    char device_mac[18];       // MAC address
    uint32_t issued_at;        // Issuance timestamp
    uint32_t expires_at;       // Expiration timestamp
    char ownership[16];        // Ownership type
    char permissions[128];     // Permissions
    char proof[256];           // Proof/signature
    bool is_valid;             // Whether the credential is valid
} quicvc_credential_t;

/**
 * @brief QUICVC packet types
 */
typedef enum {
    QUICVC_PACKET_INITIAL = 0x01,     // Initial packet for connection establishment
    QUICVC_PACKET_HANDSHAKE = 0x02,   // Handshake packet
    QUICVC_PACKET_DATA = 0x03,        // Regular data packet
    QUICVC_PACKET_RETRY = 0x04,       // Retry packet
    QUICVC_PACKET_ACK = 0x05,         // Acknowledgement packet
    QUICVC_PACKET_CLOSE = 0x06,       // Connection close packet
} quicvc_packet_type_t;

/**
 * @brief QUICVC frame types
 */
typedef enum {
    QUICVC_FRAME_PADDING = 0x00,      // Padding frame
    QUICVC_FRAME_CREDENTIAL = 0x01,   // Credential frame
    QUICVC_FRAME_ACK = 0x02,          // ACK frame
    QUICVC_FRAME_STREAM = 0x10,       // Stream frame
    QUICVC_FRAME_CLOSE = 0x20,        // Connection close frame
} quicvc_frame_type_t;

/**
 * @brief QUICVC connection state
 */
typedef enum {
    QUICVC_STATE_UNINIT = 0,     // Uninitialized
    QUICVC_STATE_INIT = 1,       // Initialized but not connected
    QUICVC_STATE_HANDSHAKE = 2,  // Handshake in progress
    QUICVC_STATE_CONNECTED = 3,  // Connected
    QUICVC_STATE_CLOSING = 4,    // Closing
    QUICVC_STATE_CLOSED = 5,     // Closed
} quicvc_state_t;

/**
 * @brief Cryptographic context for QUICVC
 */
typedef struct {
    // Encryption keys
    uint8_t tx_key[32];          // Transmit encryption key
    uint8_t rx_key[32];          // Receive encryption key
    uint8_t tx_iv[16];           // Transmit initialization vector
    uint8_t rx_iv[16];           // Receive initialization vector
    
    // mbedTLS contexts
    mbedtls_gcm_context gcm_tx;  // GCM context for transmit
    mbedtls_gcm_context gcm_rx;  // GCM context for receive
    
    // State
    bool initialized;            // Whether context is initialized
} quicvc_crypto_t;

/**
 * @brief QUICVC connection context
 */
typedef struct {
    int socket_fd;               // Socket file descriptor
    quicvc_state_t state;        // Connection state
    
    // Connection identifiers
    uint8_t dcid[QUICVC_MAX_CID_LEN];  // Destination Connection ID
    uint8_t scid[QUICVC_MAX_CID_LEN];  // Source Connection ID
    uint8_t dcid_len;            // Destination Connection ID length
    uint8_t scid_len;            // Source Connection ID length
    
    // Packet numbers
    uint64_t next_packet_number; // Next packet number to use
    uint64_t largest_received;   // Largest received packet number
    
    // Credentials
    quicvc_credential_t local_credential;  // Local credential
    quicvc_credential_t remote_credential; // Remote credential
    bool has_remote_credential;            // Whether remote credential is set
    
    // Cryptographic context
    quicvc_crypto_t crypto;      // Crypto context
    
    // Remote address
    char remote_addr[16];        // Remote IP address
    uint16_t remote_port;        // Remote port
    
    // Stream buffer
    uint8_t rx_buffer[2048];     // Receive buffer
    uint16_t rx_buffer_len;      // Bytes in receive buffer
    uint16_t rx_buffer_pos;      // Current position in receive buffer
    
    // Timing information
    uint64_t last_activity_ms;   // Timestamp of last activity
    
    // Flags
    bool is_server;              // Whether this is a server connection
} quicvc_connection_t;

/**
 * @brief Statistics for QUICVC
 */
typedef struct {
    uint32_t packets_sent;       // Total packets sent
    uint32_t packets_received;   // Total packets received
    uint32_t bytes_sent;         // Total bytes sent
    uint32_t bytes_received;     // Total bytes received
    uint32_t errors;             // Error count
    uint32_t retransmissions;    // Retransmission count
} quicvc_stats_t;

/**
 * @brief Initialize the QUICVC library
 * 
 * Must be called before any other QUICVC function.
 * 
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_init(void);

/**
 * @brief Create a new QUICVC connection
 *
 * @param[out] conn Pointer to connection structure to initialize
 * @param[in] is_server Whether this is a server connection
 * @param[in] port Local port to bind to (0 for client to use ephemeral port)
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_connection_create(quicvc_connection_t *conn, bool is_server, uint16_t port);

/**
 * @brief Set local credential for a connection
 *
 * @param[in,out] conn Connection context
 * @param[in] credential Credential to use
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_set_credential(quicvc_connection_t *conn, const quicvc_credential_t *credential);

/**
 * @brief Connect to a remote endpoint
 *
 * @param[in,out] conn Connection context
 * @param[in] addr Remote address to connect to
 * @param[in] port Remote port to connect to
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_connect(quicvc_connection_t *conn, const char *addr, uint16_t port);

/**
 * @brief Accept an incoming connection
 *
 * For server connections, waits for and processes an incoming connection
 * attempt. This is a blocking call with a timeout.
 *
 * @param[in,out] conn Connection context
 * @param[in] timeout_ms Timeout in milliseconds, or 0 for non-blocking
 * @return ESP_OK if successful, ESP_ERR_TIMEOUT if timed out, or another error code
 */
esp_err_t quicvc_accept(quicvc_connection_t *conn, uint32_t timeout_ms);

/**
 * @brief Send data over a QUICVC connection
 *
 * @param[in,out] conn Connection context
 * @param[in] data Data to send
 * @param[in] len Length of data to send
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_send(quicvc_connection_t *conn, const void *data, size_t len);

/**
 * @brief Receive data from a QUICVC connection
 *
 * @param[in,out] conn Connection context
 * @param[out] data Buffer to receive data
 * @param[in,out] len On input, size of buffer; on output, bytes received
 * @param[in] timeout_ms Timeout in milliseconds, or 0 for non-blocking
 * @return ESP_OK if successful, ESP_ERR_TIMEOUT if timed out, or another error code
 */
esp_err_t quicvc_recv(quicvc_connection_t *conn, void *data, size_t *len, uint32_t timeout_ms);

/**
 * @brief Process incoming packets for a connection
 *
 * This function checks for and processes incoming packets for a connection.
 * It handles packet parsing, decryption, and handling based on packet type.
 *
 * @param[in,out] conn Connection context
 * @param[in] timeout_ms Timeout in milliseconds, or 0 for non-blocking
 * @return ESP_OK if a packet was processed, ESP_ERR_TIMEOUT if timed out, or another error code
 */
esp_err_t quicvc_process_packets(quicvc_connection_t *conn, uint32_t timeout_ms);

/**
 * @brief Close a QUICVC connection
 *
 * @param[in,out] conn Connection context
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_close(quicvc_connection_t *conn);

/**
 * @brief Cleanup a QUICVC connection and free resources
 *
 * @param[in,out] conn Connection context
 */
void quicvc_connection_destroy(quicvc_connection_t *conn);

/**
 * @brief Get statistics for a QUICVC connection
 *
 * @param[in] conn Connection context
 * @param[out] stats Statistics structure to fill
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_get_stats(const quicvc_connection_t *conn, quicvc_stats_t *stats);

#ifdef __cplusplus
}
#endif 
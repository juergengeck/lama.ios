/**
 * @file quicvc.h
 * @brief QUICVC Protocol Implementation - Main Header
 * 
 * Implementation of QUIC with Verifiable Credentials for ESP32
 * Phase 1: Basic functionality for local communication
 */

#ifndef QUICVC_H
#define QUICVC_H

#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

/** @brief Maximum length for connection IDs */
#define QUICVC_MAX_CID_LEN 20

/** @brief QUICVC Protocol version */
#define QUICVC_VERSION 1

/** 
 * @brief Verifiable Credential data structure 
 * Used for authentication and key derivation
 */
typedef struct {
    char id[128];              // Credential ID
    char issuer[64];           // Issuer (Person ID)
    char subject[64];          // Subject (Person ID)
    char device_id[64];        // Device ID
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
 * @brief QUICVC packet header
 */
typedef struct {
    uint8_t flags;               // Packet type and flags
    uint32_t version;            // Protocol version
    uint8_t dcid_len;            // Destination Connection ID length
    uint8_t scid_len;            // Source Connection ID length
    uint8_t dcid[QUICVC_MAX_CID_LEN]; // Destination Connection ID
    uint8_t scid[QUICVC_MAX_CID_LEN]; // Source Connection ID
    uint64_t packet_number;      // Packet number
} quicvc_packet_header_t;

/**
 * @brief QUICVC frame header
 */
typedef struct {
    uint8_t frame_type;          // Frame type
    uint16_t length;             // Length of frame payload
} quicvc_frame_header_t;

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
    
    // Cryptographic material
    uint8_t tx_key[32];          // Transmit encryption key
    uint8_t rx_key[32];          // Receive encryption key
    uint8_t tx_iv[16];           // Transmit initialization vector
    uint8_t rx_iv[16];           // Receive initialization vector
    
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
 * @brief Initialize the QUICVC library
 *
 * This function initializes the QUICVC library and prepares
 * it for use. Must be called before any other QUICVC function.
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

#ifdef __cplusplus
}
#endif

#endif /* QUICVC_H */ 
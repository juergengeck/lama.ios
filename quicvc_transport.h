/**
 * @file quicvc_transport.h
 * @brief QUICVC Transport Implementation for ESP32
 * 
 * This module provides a transport API that integrates QUICVC into
 * existing ESP32 applications. It can be used as a drop-in replacement
 * for the existing discovery and credential operations.
 */

#ifndef QUICVC_TRANSPORT_H
#define QUICVC_TRANSPORT_H

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "quicvc.h"

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief QUICVC Transport context
 */
typedef struct {
    quicvc_connection_t connection;       // The QUICVC connection
    quicvc_credential_t credential;       // Local credential
    bool has_credential;                  // Whether a local credential is set
    uint16_t discovery_port;              // Port for discovery operations
    uint16_t credential_port;             // Port for credential operations
    bool is_initialized;                  // Whether transport is initialized
} quicvc_transport_t;

/**
 * @brief Initialize the QUICVC transport
 *
 * @param transport Pointer to the transport structure to initialize
 * @param discovery_port Port to use for discovery (typically 49497)
 * @param credential_port Port to use for credentials (typically 49499)
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_init(quicvc_transport_t *transport, 
                               uint16_t discovery_port, 
                               uint16_t credential_port);

/**
 * @brief Set the credential for QUICVC transport
 *
 * This function sets the verifiable credential to use for 
 * authentication during connection establishment.
 *
 * @param transport Pointer to the transport structure
 * @param id Credential ID
 * @param issuer Issuer identifier
 * @param subject Subject identifier
 * @param device_id Device identifier
 * @param device_type Device type
 * @param device_mac Device MAC address
 * @param issued_at Issuance timestamp
 * @param expires_at Expiration timestamp (0 for no expiration)
 * @param ownership Ownership type
 * @param permissions Permission string
 * @param proof Proof/signature
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_set_credential(quicvc_transport_t *transport,
                                         const char *id,
                                         const char *issuer,
                                         const char *subject,
                                         const char *device_id,
                                         const char *device_type,
                                         const char *device_mac,
                                         uint32_t issued_at,
                                         uint32_t expires_at,
                                         const char *ownership,
                                         const char *permissions,
                                         const char *proof);

/**
 * @brief Send discovery broadcast
 *
 * This function sends a discovery broadcast to discover devices on the network.
 * It sends the packet to the specified IP address, or broadcast if NULL.
 *
 * @param transport Pointer to the transport structure
 * @param ip Target IP address, or NULL for broadcast
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_send_discovery(quicvc_transport_t *transport, const char *ip);

/**
 * @brief Check for discovery packets
 *
 * This function checks for incoming discovery packets and calls the specified
 * callback function when a packet is received.
 *
 * @param transport Pointer to the transport structure
 * @param callback Function to call when a discovery packet is received
 * @param user_data User data to pass to the callback function
 * @param timeout_ms Timeout in milliseconds (0 for non-blocking)
 * @return ESP_OK if a packet was received, ESP_ERR_TIMEOUT if timed out, or another error code
 */
esp_err_t quicvc_transport_check_discovery(quicvc_transport_t *transport,
                                          void (*callback)(const char *addr, uint16_t port, 
                                                         const char *device_id, void *user_data),
                                          void *user_data,
                                          uint32_t timeout_ms);

/**
 * @brief Send a credential to a device
 *
 * This function sends a credential to a device for authentication and authorization.
 *
 * @param transport Pointer to the transport structure
 * @param addr Device IP address
 * @param port Device port
 * @param json_credential JSON-formatted credential to send
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_send_credential(quicvc_transport_t *transport,
                                          const char *addr,
                                          uint16_t port,
                                          const char *json_credential);

/**
 * @brief Check for credential responses
 *
 * This function checks for responses to credential operations and calls the
 * specified callback function when a response is received.
 *
 * @param transport Pointer to the transport structure
 * @param callback Function to call when a credential response is received
 * @param user_data User data to pass to the callback function
 * @param timeout_ms Timeout in milliseconds (0 for non-blocking)
 * @return ESP_OK if a response was received, ESP_ERR_TIMEOUT if timed out, or another error code
 */
esp_err_t quicvc_transport_check_credential_response(quicvc_transport_t *transport,
                                                   void (*callback)(const char *addr, uint16_t port,
                                                                  bool success, const char *message,
                                                                  const char *device_id, void *user_data),
                                                   void *user_data,
                                                   uint32_t timeout_ms);

/**
 * @brief Create a secure connection with a device
 *
 * This function establishes a secure connection with a device using QUICVC.
 * It performs the credential exchange and key derivation.
 *
 * @param transport Pointer to the transport structure
 * @param addr Device IP address
 * @param port Device port
 * @param timeout_ms Connection timeout in milliseconds
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_connect(quicvc_transport_t *transport,
                                  const char *addr,
                                  uint16_t port,
                                  uint32_t timeout_ms);

/**
 * @brief Start listening for secure connections
 *
 * This function starts listening for incoming secure connections from devices.
 * It sets up the server-side of the QUICVC connection.
 *
 * @param transport Pointer to the transport structure
 * @param port Port to listen on
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_listen(quicvc_transport_t *transport, uint16_t port);

/**
 * @brief Accept an incoming secure connection
 *
 * This function accepts an incoming secure connection from a device.
 * It performs the credential exchange and key derivation.
 *
 * @param transport Pointer to the transport structure
 * @param timeout_ms Accept timeout in milliseconds
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_accept(quicvc_transport_t *transport, uint32_t timeout_ms);

/**
 * @brief Send data over the secure connection
 *
 * This function sends data over the established secure connection.
 *
 * @param transport Pointer to the transport structure
 * @param data Data to send
 * @param len Length of data to send
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_send(quicvc_transport_t *transport, const void *data, size_t len);

/**
 * @brief Receive data from the secure connection
 *
 * This function receives data from the established secure connection.
 *
 * @param transport Pointer to the transport structure
 * @param data Buffer to receive data
 * @param len On input, size of buffer; on output, bytes received
 * @param timeout_ms Receive timeout in milliseconds
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_recv(quicvc_transport_t *transport, void *data, size_t *len, uint32_t timeout_ms);

/**
 * @brief Close the secure connection
 *
 * This function closes the secure connection and releases resources.
 *
 * @param transport Pointer to the transport structure
 * @return ESP_OK if successful, otherwise an error code
 */
esp_err_t quicvc_transport_close(quicvc_transport_t *transport);

#ifdef __cplusplus
}
#endif

#endif /* QUICVC_TRANSPORT_H */ 
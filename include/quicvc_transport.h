/**
 * @file quicvc_transport.h
 * @brief Transport layer for QUICVC protocol
 *
 * This file defines the transport layer interface for the QUICVC protocol,
 * which implements a lightweight QUIC-like protocol using verifiable credentials
 * for authentication instead of TLS.
 */

#ifndef QUICVC_TRANSPORT_H
#define QUICVC_TRANSPORT_H

#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"
#include "quicvc.h"
#include "quicvc_credential.h"

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief Default ports used by QUICVC protocol
 */
#define QUICVC_DISCOVERY_PORT        49497  /*!< Discovery broadcast port */
#define QUICVC_CREDENTIAL_PORT       49499  /*!< Credential exchange port */
#define QUICVC_DATA_PORT             49500  /*!< Data communication port */

/**
 * @brief Maximum packet sizes
 */
#define QUICVC_MAX_PACKET_SIZE       1452   /*!< Maximum packet size */
#define QUICVC_MAX_PAYLOAD_SIZE      1400   /*!< Maximum payload size */

/**
 * @brief Connection state enumeration
 */
typedef enum {
    QUICVC_CONN_STATE_CLOSED = 0,         /*!< Connection closed */
    QUICVC_CONN_STATE_LISTENING,          /*!< Listening for connections */
    QUICVC_CONN_STATE_CONNECTING,         /*!< Connection in progress */
    QUICVC_CONN_STATE_AUTHENTICATING,     /*!< Authentication in progress */
    QUICVC_CONN_STATE_ESTABLISHED,        /*!< Connection established */
    QUICVC_CONN_STATE_ERROR              /*!< Connection error */
} quicvc_conn_state_t;

/**
 * @brief Packet type enumeration
 */
typedef enum {
    QUICVC_PACKET_TYPE_DISCOVERY = 0,     /*!< Discovery packet */
    QUICVC_PACKET_TYPE_INITIAL,           /*!< Initial connection packet */
    QUICVC_PACKET_TYPE_CREDENTIAL,        /*!< Credential exchange packet */
    QUICVC_PACKET_TYPE_HANDSHAKE,         /*!< Handshake packet */
    QUICVC_PACKET_TYPE_DATA,              /*!< Data packet */
    QUICVC_PACKET_TYPE_ACK,               /*!< Acknowledgment packet */
    QUICVC_PACKET_TYPE_RESET,             /*!< Connection reset packet */
    QUICVC_PACKET_TYPE_MAX               /*!< Maximum packet type value */
} quicvc_packet_type_t;

/**
 * @brief Stream direction enumeration
 */
typedef enum {
    QUICVC_STREAM_BIDIRECTIONAL = 0,      /*!< Bidirectional stream */
    QUICVC_STREAM_UNIDIRECTIONAL          /*!< Unidirectional stream */
} quicvc_stream_direction_t;

/**
 * @brief Connection handle
 */
typedef struct quicvc_conn_s* quicvc_conn_handle_t;

/**
 * @brief Stream handle
 */
typedef struct quicvc_stream_s* quicvc_stream_handle_t;

/**
 * @brief Connection configuration
 */
typedef struct {
    bool is_server;                        /*!< Server mode if true, client if false */
    uint16_t local_port;                   /*!< Local port to bind to */
    uint16_t remote_port;                  /*!< Remote port to connect to (client mode) */
    char *remote_host;                     /*!< Remote hostname or IP (client mode) */
    uint32_t idle_timeout_ms;              /*!< Connection idle timeout in milliseconds */
    uint32_t handshake_timeout_ms;         /*!< Handshake timeout in milliseconds */
    uint32_t retry_timeout_ms;             /*!< Retry timeout in milliseconds */
    uint8_t max_retries;                   /*!< Maximum number of retries */
    bool verify_credentials;               /*!< Verify credentials if true */
} quicvc_conn_config_t;

/**
 * @brief Packet receive callback
 *
 * @param conn Connection handle
 * @param data Received data buffer
 * @param len Length of the received data
 * @param user_ctx User context pointer
 */
typedef void (*quicvc_data_recv_cb_t)(quicvc_conn_handle_t conn, 
                                     const uint8_t *data, 
                                     size_t len, 
                                     void *user_ctx);

/**
 * @brief Connection state change callback
 *
 * @param conn Connection handle
 * @param state New connection state
 * @param user_ctx User context pointer
 */
typedef void (*quicvc_conn_state_cb_t)(quicvc_conn_handle_t conn, 
                                      quicvc_conn_state_t state,
                                      void *user_ctx);

/**
 * @brief Discovery packet callback
 *
 * @param src_addr Source IP address
 * @param src_port Source port
 * @param data Received data buffer
 * @param len Length of the received data
 * @param user_ctx User context pointer
 */
typedef void (*quicvc_discovery_cb_t)(const char *src_addr,
                                     uint16_t src_port,
                                     const uint8_t *data,
                                     size_t len,
                                     void *user_ctx);

/**
 * @brief Initialize the QUICVC transport layer
 *
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_init(void);

/**
 * @brief Deinitialize the QUICVC transport layer
 *
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_deinit(void);

/**
 * @brief Start discovery service
 *
 * @param port Port to listen on for discovery packets
 * @param discovery_cb Callback function for discovery packets
 * @param user_ctx User context pointer
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_start_discovery(uint16_t port,
                                          quicvc_discovery_cb_t discovery_cb,
                                          void *user_ctx);

/**
 * @brief Stop discovery service
 *
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_stop_discovery(void);

/**
 * @brief Send discovery broadcast
 *
 * @param port Destination port
 * @param data Data buffer to send
 * @param len Length of the data buffer
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_send_discovery(uint16_t port,
                                         const uint8_t *data,
                                         size_t len);

/**
 * @brief Create a connection
 *
 * @param config Connection configuration
 * @param state_cb Connection state callback
 * @param data_cb Data receive callback
 * @param user_ctx User context pointer
 * @param conn_out Pointer to store the connection handle
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_connect(const quicvc_conn_config_t *config,
                                  quicvc_conn_state_cb_t state_cb,
                                  quicvc_data_recv_cb_t data_cb,
                                  void *user_ctx,
                                  quicvc_conn_handle_t *conn_out);

/**
 * @brief Close a connection
 *
 * @param conn Connection handle
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_close(quicvc_conn_handle_t conn);

/**
 * @brief Send data over a connection
 *
 * @param conn Connection handle
 * @param data Data buffer to send
 * @param len Length of the data buffer
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_send(quicvc_conn_handle_t conn,
                               const uint8_t *data,
                               size_t len);

/**
 * @brief Create a new stream
 *
 * @param conn Connection handle
 * @param direction Stream direction
 * @param stream_out Pointer to store the stream handle
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_stream_new(quicvc_conn_handle_t conn,
                                     quicvc_stream_direction_t direction,
                                     quicvc_stream_handle_t *stream_out);

/**
 * @brief Close a stream
 *
 * @param stream Stream handle
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_stream_close(quicvc_stream_handle_t stream);

/**
 * @brief Send data over a stream
 *
 * @param stream Stream handle
 * @param data Data buffer to send
 * @param len Length of the data buffer
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_stream_send(quicvc_stream_handle_t stream,
                                      const uint8_t *data,
                                      size_t len);

/**
 * @brief Set credential for a connection
 *
 * @param conn Connection handle
 * @param credential Credential to use for this connection
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_set_credential(quicvc_conn_handle_t conn,
                                         const quicvc_credential_t *credential);

/**
 * @brief Get connection state
 *
 * @param conn Connection handle
 * @param state_out Pointer to store the connection state
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_get_state(quicvc_conn_handle_t conn,
                                    quicvc_conn_state_t *state_out);

/**
 * @brief Get remote address of a connection
 *
 * @param conn Connection handle
 * @param addr_out Buffer to store the remote address
 * @param addr_size Size of the address buffer
 * @param port_out Pointer to store the remote port
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_get_remote_addr(quicvc_conn_handle_t conn,
                                          char *addr_out,
                                          size_t addr_size,
                                          uint16_t *port_out);

/**
 * @brief Process transport layer packets
 *
 * This function should be called periodically to process transport layer
 * events, handle timeouts, and perform retransmissions.
 *
 * @param timeout_ms Maximum time to wait for events in milliseconds
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_transport_process(uint32_t timeout_ms);

#ifdef __cplusplus
}
#endif

#endif /* QUICVC_TRANSPORT_H */ 
/**
 * @file quicvc.h
 * @brief Main header file for QUICVC protocol
 *
 * QUICVC is a lightweight protocol based on QUIC that uses verifiable credentials
 * for authentication instead of TLS certificates. This protocol provides secure,
 * multiplexed connections with low overhead, suitable for IoT and embedded systems.
 */

#ifndef QUICVC_H
#define QUICVC_H

#include <stdint.h>
#include <stdbool.h>
#include "esp_err.h"

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief QUICVC protocol configuration
 */
typedef struct {
    bool enable_discovery;               /*!< Enable device discovery */
    uint16_t discovery_port;             /*!< Port for discovery broadcasts */
    uint16_t credential_port;            /*!< Port for credential exchange */
    uint16_t data_port;                  /*!< Port for data communication */
    bool verify_credentials;             /*!< Verify credentials if true */
    uint32_t idle_timeout_ms;            /*!< Connection idle timeout in milliseconds */
    uint32_t retry_timeout_ms;           /*!< Retry timeout in milliseconds */
    uint8_t max_retries;                 /*!< Maximum number of retries */
    const char *device_id;               /*!< Device identifier */
    const char *device_type;             /*!< Device type identifier */
    const char *version;                 /*!< Device firmware version */
    const char *capabilities;            /*!< JSON string of device capabilities */
} quicvc_config_t;

/**
 * @brief Default QUICVC configuration
 */
#define QUICVC_DEFAULT_CONFIG() { \
    .enable_discovery = true, \
    .discovery_port = 49497, \
    .credential_port = 49499, \
    .data_port = 49500, \
    .verify_credentials = true, \
    .idle_timeout_ms = 30000, \
    .retry_timeout_ms = 1000, \
    .max_retries = 5, \
    .device_id = NULL, \
    .device_type = "ESP32", \
    .version = "1.0.0", \
    .capabilities = "{}" \
}

/**
 * @brief Error codes specific to QUICVC protocol
 */
typedef enum {
    QUICVC_ERR_BASE = 0x8000,            /*!< Base error code for QUICVC errors */
    QUICVC_ERR_INVALID_PACKET,           /*!< Invalid packet format */
    QUICVC_ERR_INVALID_STATE,            /*!< Operation not valid in current state */
    QUICVC_ERR_TIMEOUT,                  /*!< Operation timed out */
    QUICVC_ERR_AUTH_FAILED,              /*!< Authentication failed */
    QUICVC_ERR_CONN_CLOSED,              /*!< Connection closed */
    QUICVC_ERR_NO_MEMORY,                /*!< Out of memory */
    QUICVC_ERR_INVALID_CREDENTIAL,       /*!< Invalid credential */
    QUICVC_ERR_EXPIRED_CREDENTIAL,       /*!< Expired credential */
} quicvc_err_t;

/**
 * @brief Discovery event data
 */
typedef struct {
    char ip_addr[16];                    /*!< Device IP address */
    uint16_t port;                       /*!< Device port */
    char device_id[64];                  /*!< Device identifier */
    char device_type[32];                /*!< Device type */
    char version[16];                    /*!< Device firmware version */
    char capabilities[256];              /*!< Device capabilities as JSON string */
} quicvc_discovery_event_t;

/**
 * @brief Connect event data
 */
typedef struct {
    char ip_addr[16];                    /*!< Remote IP address */
    uint16_t port;                       /*!< Remote port */
    bool authenticated;                  /*!< Authentication status */
} quicvc_connect_event_t;

/**
 * @brief Data event data
 */
typedef struct {
    uint8_t *data;                       /*!< Received data */
    size_t data_len;                     /*!< Length of received data */
    uint32_t stream_id;                  /*!< Stream identifier */
} quicvc_data_event_t;

/**
 * @brief Event types
 */
typedef enum {
    QUICVC_EVENT_DISCOVERY,              /*!< Device discovered */
    QUICVC_EVENT_CONNECT,                /*!< Connection established */
    QUICVC_EVENT_DISCONNECT,             /*!< Connection closed */
    QUICVC_EVENT_DATA,                   /*!< Data received */
    QUICVC_EVENT_ERROR                   /*!< Error occurred */
} quicvc_event_type_t;

/**
 * @brief Event data
 */
typedef struct {
    quicvc_event_type_t type;            /*!< Event type */
    union {
        quicvc_discovery_event_t discovery; /*!< Discovery event data */
        quicvc_connect_event_t connect;     /*!< Connect event data */
        quicvc_data_event_t data;           /*!< Data event data */
        esp_err_t error;                    /*!< Error code */
    };
} quicvc_event_t;

/**
 * @brief Event callback
 *
 * @param event Event data
 * @param user_ctx User context pointer
 */
typedef void (*quicvc_event_cb_t)(const quicvc_event_t *event, void *user_ctx);

/**
 * @brief Initialize the QUICVC protocol
 *
 * @param config Protocol configuration
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_init(const quicvc_config_t *config);

/**
 * @brief Deinitialize the QUICVC protocol
 *
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_deinit(void);

/**
 * @brief Register event handler
 *
 * @param cb Event callback function
 * @param user_ctx User context pointer
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_register_event_handler(quicvc_event_cb_t cb, void *user_ctx);

/**
 * @brief Start discovery service
 *
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_start_discovery(void);

/**
 * @brief Stop discovery service
 *
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_stop_discovery(void);

/**
 * @brief Send discovery broadcast
 *
 * @param include_credentials Whether to include credential information
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_send_discovery(bool include_credentials);

/**
 * @brief Connect to a remote device
 *
 * @param ip_addr Remote IP address
 * @param port Remote port
 * @param conn_id_out Pointer to store the connection ID
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_connect(const char *ip_addr, uint16_t port, uint32_t *conn_id_out);

/**
 * @brief Disconnect from a remote device
 *
 * @param conn_id Connection ID
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_disconnect(uint32_t conn_id);

/**
 * @brief Send data to a remote device
 *
 * @param conn_id Connection ID
 * @param data Data buffer to send
 * @param len Length of the data buffer
 * @param stream_id Stream ID to use (0 for default stream)
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_send(uint32_t conn_id, const uint8_t *data, size_t len, uint32_t stream_id);

/**
 * @brief Process QUICVC events
 *
 * This function should be called periodically to process incoming packets,
 * handle timeouts, and perform retransmissions.
 *
 * @param timeout_ms Maximum time to wait for events in milliseconds
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_process(uint32_t timeout_ms);

/**
 * @brief Get string representation of an error code
 *
 * @param err_code Error code
 * @return String representation of the error code
 */
const char *quicvc_err_to_str(esp_err_t err_code);

#ifdef __cplusplus
}
#endif

#endif /* QUICVC_H */
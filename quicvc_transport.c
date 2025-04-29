/**
 * @file quicvc_transport.c
 * @brief QUICVC Transport Implementation for ESP32
 * 
 * This module provides a transport API that integrates QUICVC into
 * existing ESP32 applications. It can be used as a drop-in replacement
 * for the existing discovery and credential operations.
 */

#include <string.h>
#include <stdlib.h>
#include <stdio.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>

#include "esp_log.h"
#include "esp_err.h"
#include "esp_timer.h"
#include "mbedtls/base64.h"
#include "cJSON.h"

#include "quicvc_transport.h"

// Logging tag
static const char *TAG = "quicvc_transport";

// Discovery and credential socket
static int discovery_socket = -1;
static int credential_socket = -1;

// Buffer sizes
#define DISCOVERY_BUFFER_SIZE 2048
#define CREDENTIAL_BUFFER_SIZE 4096

// JSON buffer size for credentials
#define JSON_BUFFER_SIZE 2048

/**
 * Initialize the UDP socket for discovery or credentials
 */
static esp_err_t init_socket(int *socket_fd, uint16_t port) {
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
    
    // Set socket option to reuse address/port
    int opt = 1;
    if (setsockopt(*socket_fd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt)) < 0) {
        ESP_LOGE(TAG, "Failed to set SO_REUSEADDR: errno %d", errno);
        close(*socket_fd);
        *socket_fd = -1;
        return ESP_FAIL;
    }
    
    // Bind socket to address
    struct sockaddr_in addr = {
        .sin_family = AF_INET,
        .sin_addr.s_addr = htonl(INADDR_ANY),
        .sin_port = htons(port)
    };
    
    if (bind(*socket_fd, (struct sockaddr *)&addr, sizeof(addr)) < 0) {
        ESP_LOGE(TAG, "Socket unable to bind to port %d: errno %d", port, errno);
        close(*socket_fd);
        *socket_fd = -1;
        return ESP_FAIL;
    }
    
    ESP_LOGI(TAG, "Socket bound to port %d", port);
    return ESP_OK;
}

/**
 * Initialize the QUICVC transport
 */
esp_err_t quicvc_transport_init(quicvc_transport_t *transport, 
                               uint16_t discovery_port, 
                               uint16_t credential_port) {
    if (transport == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    // Initialize transport structure
    memset(transport, 0, sizeof(quicvc_transport_t));
    transport->discovery_port = discovery_port;
    transport->credential_port = credential_port;
    
    // Initialize QUICVC library
    esp_err_t err = quicvc_init();
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to initialize QUICVC library: %d", err);
        return err;
    }
    
    // Initialize discovery socket
    err = init_socket(&discovery_socket, discovery_port);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to initialize discovery socket: %d", err);
        return err;
    }
    
    // Initialize credential socket
    err = init_socket(&credential_socket, credential_port);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to initialize credential socket: %d", err);
        close(discovery_socket);
        discovery_socket = -1;
        return err;
    }
    
    // Mark as initialized
    transport->is_initialized = true;
    
    ESP_LOGI(TAG, "QUICVC transport initialized (discovery: %d, credential: %d)",
            discovery_port, credential_port);
    
    return ESP_OK;
}

/**
 * Set the credential for QUICVC transport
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
                                         const char *proof) {
    if (transport == NULL || id == NULL || issuer == NULL || subject == NULL || 
        device_id == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Set credential fields
    strncpy(transport->credential.id, id, sizeof(transport->credential.id) - 1);
    strncpy(transport->credential.issuer, issuer, sizeof(transport->credential.issuer) - 1);
    strncpy(transport->credential.subject, subject, sizeof(transport->credential.subject) - 1);
    strncpy(transport->credential.device_id, device_id, sizeof(transport->credential.device_id) - 1);
    
    if (device_type != NULL) {
        strncpy(transport->credential.device_type, device_type, sizeof(transport->credential.device_type) - 1);
    } else {
        strncpy(transport->credential.device_type, "unknown", sizeof(transport->credential.device_type) - 1);
    }
    
    if (device_mac != NULL) {
        strncpy(transport->credential.device_mac, device_mac, sizeof(transport->credential.device_mac) - 1);
    } else {
        strncpy(transport->credential.device_mac, "00:00:00:00:00:00", sizeof(transport->credential.device_mac) - 1);
    }
    
    transport->credential.issued_at = issued_at;
    transport->credential.expires_at = expires_at;
    
    if (ownership != NULL) {
        strncpy(transport->credential.ownership, ownership, sizeof(transport->credential.ownership) - 1);
    } else {
        strncpy(transport->credential.ownership, "owner", sizeof(transport->credential.ownership) - 1);
    }
    
    if (permissions != NULL) {
        strncpy(transport->credential.permissions, permissions, sizeof(transport->credential.permissions) - 1);
    } else {
        strncpy(transport->credential.permissions, "control,configure,monitor", sizeof(transport->credential.permissions) - 1);
    }
    
    if (proof != NULL) {
        strncpy(transport->credential.proof, proof, sizeof(transport->credential.proof) - 1);
    } else {
        transport->credential.proof[0] = '\0';
    }
    
    // Mark as valid
    transport->credential.is_valid = true;
    transport->has_credential = true;
    
    ESP_LOGI(TAG, "Credential set: id=%s, issuer=%s, subject=%s, device=%s",
            id, issuer, subject, device_id);
    
    return ESP_OK;
}

/**
 * Send discovery broadcast
 */
esp_err_t quicvc_transport_send_discovery(quicvc_transport_t *transport, const char *ip) {
    if (transport == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (discovery_socket < 0) {
        ESP_LOGE(TAG, "Discovery socket not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Prepare JSON packet
    cJSON *root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "type", "discovery");
    cJSON_AddStringToObject(root, "deviceId", transport->credential.device_id);
    
    // Add device name (use device type if no device ID)
    char device_name[32];
    snprintf(device_name, sizeof(device_name), "%s", 
             transport->credential.device_type);
    cJSON_AddStringToObject(root, "deviceName", device_name);
    
    // Add MAC address
    cJSON_AddStringToObject(root, "mac", transport->credential.device_mac);
    
    // Add device type
    cJSON_AddStringToObject(root, "deviceType", transport->credential.device_type);
    
    // Add version
    cJSON_AddStringToObject(root, "version", "1.0.0");
    
    // Add capabilities
    cJSON *capabilities = cJSON_CreateArray();
    cJSON_AddItemToArray(capabilities, cJSON_CreateString("wifi"));
    cJSON_AddItemToArray(capabilities, cJSON_CreateString("quicvc"));
    cJSON_AddItemToObject(root, "capabilities", capabilities);
    
    // Add timestamp
    cJSON_AddNumberToObject(root, "timestamp", esp_timer_get_time() / 1000);
    
    // Add credential info if available
    if (transport->has_credential) {
        cJSON_AddStringToObject(root, "credentialId", transport->credential.id);
        cJSON_AddBoolToObject(root, "credentialIsValid", transport->credential.is_valid);
        cJSON_AddStringToObject(root, "credentialOwner", transport->credential.issuer);
        cJSON_AddStringToObject(root, "credentialSubject", transport->credential.subject);
        cJSON_AddNumberToObject(root, "credentialTimestamp", transport->credential.issued_at);
    }
    
    // Convert to string
    char *json_str = cJSON_PrintUnformatted(root);
    if (json_str == NULL) {
        ESP_LOGE(TAG, "Failed to create JSON string");
        cJSON_Delete(root);
        return ESP_FAIL;
    }
    
    ESP_LOGI(TAG, "Discovery packet: %s", json_str);
    
    // Prepare destination address
    struct sockaddr_in dest_addr;
    dest_addr.sin_family = AF_INET;
    dest_addr.sin_port = htons(transport->discovery_port);
    
    if (ip != NULL) {
        inet_pton(AF_INET, ip, &dest_addr.sin_addr);
    } else {
        // Use broadcast address
        dest_addr.sin_addr.s_addr = htonl(INADDR_BROADCAST);
        
        // Set socket option for broadcast
        int broadcast = 1;
        if (setsockopt(discovery_socket, SOL_SOCKET, SO_BROADCAST, &broadcast, sizeof(broadcast)) < 0) {
            ESP_LOGE(TAG, "Failed to set broadcast option: errno %d", errno);
            free(json_str);
            cJSON_Delete(root);
            return ESP_FAIL;
        }
    }
    
    // Send packet
    int err = sendto(discovery_socket, json_str, strlen(json_str), 0,
                   (struct sockaddr *)&dest_addr, sizeof(dest_addr));
    
    // Clean up
    free(json_str);
    cJSON_Delete(root);
    
    if (err < 0) {
        ESP_LOGE(TAG, "Failed to send discovery packet: errno %d", errno);
        return ESP_FAIL;
    }
    
    ESP_LOGI(TAG, "Discovery packet sent to %s:%d", 
            ip ? ip : "255.255.255.255", transport->discovery_port);
    
    return ESP_OK;
}

/**
 * Check for discovery packets
 */
esp_err_t quicvc_transport_check_discovery(quicvc_transport_t *transport,
                                          void (*callback)(const char *addr, uint16_t port, 
                                                         const char *device_id, void *user_data),
                                          void *user_data,
                                          uint32_t timeout_ms) {
    if (transport == NULL || callback == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (discovery_socket < 0) {
        ESP_LOGE(TAG, "Discovery socket not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Set up select timeout
    struct timeval tv;
    tv.tv_sec = timeout_ms / 1000;
    tv.tv_usec = (timeout_ms % 1000) * 1000;
    
    // Set up select set
    fd_set readfds;
    FD_ZERO(&readfds);
    FD_SET(discovery_socket, &readfds);
    
    // Wait for data
    int result = select(discovery_socket + 1, &readfds, NULL, NULL, &tv);
    if (result < 0) {
        ESP_LOGE(TAG, "Select failed: errno %d", errno);
        return ESP_FAIL;
    } else if (result == 0) {
        // Timeout
        return ESP_ERR_TIMEOUT;
    }
    
    // Receive packet
    char rx_buffer[DISCOVERY_BUFFER_SIZE];
    struct sockaddr_in client_addr;
    socklen_t addr_len = sizeof(client_addr);
    
    int len = recvfrom(discovery_socket, rx_buffer, sizeof(rx_buffer) - 1, 0,
                      (struct sockaddr *)&client_addr, &addr_len);
    
    if (len < 0) {
        if (errno == EAGAIN || errno == EWOULDBLOCK) {
            return ESP_ERR_TIMEOUT;
        }
        ESP_LOGE(TAG, "Receive failed: errno %d", errno);
        return ESP_FAIL;
    }
    
    // Null-terminate the received data
    rx_buffer[len] = '\0';
    
    // Convert address to string
    char addr_str[16];
    inet_ntop(AF_INET, &client_addr.sin_addr, addr_str, sizeof(addr_str));
    uint16_t port = ntohs(client_addr.sin_port);
    
    ESP_LOGI(TAG, "Received %d bytes from %s:%d", len, addr_str, port);
    ESP_LOGI(TAG, "Data: %s", rx_buffer);
    
    // Check if it's a JSON packet
    if (len > 0 && rx_buffer[0] == '{') {
        // Try to parse as JSON
        cJSON *root = cJSON_Parse(rx_buffer);
        if (root == NULL) {
            ESP_LOGW(TAG, "Failed to parse JSON");
            return ESP_ERR_INVALID_RESPONSE;
        }
        
        // Check if it's a discovery packet
        cJSON *type = cJSON_GetObjectItem(root, "type");
        if (type == NULL || !cJSON_IsString(type) || strcmp(type->valuestring, "discovery") != 0) {
            ESP_LOGW(TAG, "Not a discovery packet");
            cJSON_Delete(root);
            return ESP_ERR_INVALID_RESPONSE;
        }
        
        // Extract device ID
        cJSON *device_id = cJSON_GetObjectItem(root, "deviceId");
        if (device_id == NULL || !cJSON_IsString(device_id)) {
            ESP_LOGW(TAG, "Missing deviceId field");
            cJSON_Delete(root);
            return ESP_ERR_INVALID_RESPONSE;
        }
        
        // Call the callback
        callback(addr_str, port, device_id->valuestring, user_data);
        
        // Clean up
        cJSON_Delete(root);
        
        return ESP_OK;
    }
    
    ESP_LOGW(TAG, "Received packet is not JSON");
    return ESP_ERR_INVALID_RESPONSE;
}

/**
 * Send a credential to a device
 */
esp_err_t quicvc_transport_send_credential(quicvc_transport_t *transport,
                                          const char *addr,
                                          uint16_t port,
                                          const char *json_credential) {
    if (transport == NULL || addr == NULL || json_credential == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (credential_socket < 0) {
        ESP_LOGE(TAG, "Credential socket not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Encode credential as base64
    size_t cred_len = strlen(json_credential);
    size_t b64_len;
    unsigned char *b64_buf = malloc(cred_len * 2); // Allocate enough space for base64
    
    if (b64_buf == NULL) {
        ESP_LOGE(TAG, "Failed to allocate memory for base64 buffer");
        return ESP_ERR_NO_MEM;
    }
    
    if (mbedtls_base64_encode(b64_buf, cred_len * 2, &b64_len, 
                            (const unsigned char *)json_credential, cred_len) != 0) {
        ESP_LOGE(TAG, "Base64 encoding failed");
        free(b64_buf);
        return ESP_FAIL;
    }
    
    // Create credential packet
    cJSON *root = cJSON_CreateObject();
    cJSON_AddStringToObject(root, "type", "credential_flash");
    cJSON_AddStringToObject(root, "credential", (const char *)b64_buf);
    
    // Convert to string
    char *packet_str = cJSON_PrintUnformatted(root);
    if (packet_str == NULL) {
        ESP_LOGE(TAG, "Failed to create JSON string");
        free(b64_buf);
        cJSON_Delete(root);
        return ESP_FAIL;
    }
    
    // Prepare destination address
    struct sockaddr_in dest_addr;
    dest_addr.sin_family = AF_INET;
    dest_addr.sin_port = htons(port);
    inet_pton(AF_INET, addr, &dest_addr.sin_addr);
    
    // Send packet
    int err = sendto(credential_socket, packet_str, strlen(packet_str), 0,
                   (struct sockaddr *)&dest_addr, sizeof(dest_addr));
    
    // Clean up
    free(b64_buf);
    free(packet_str);
    cJSON_Delete(root);
    
    if (err < 0) {
        ESP_LOGE(TAG, "Failed to send credential packet: errno %d", errno);
        return ESP_FAIL;
    }
    
    ESP_LOGI(TAG, "Credential packet sent to %s:%d", addr, port);
    
    return ESP_OK;
}

/**
 * Check for credential responses
 */
esp_err_t quicvc_transport_check_credential_response(quicvc_transport_t *transport,
                                                   void (*callback)(const char *addr, uint16_t port,
                                                                  bool success, const char *message,
                                                                  const char *device_id, void *user_data),
                                                   void *user_data,
                                                   uint32_t timeout_ms) {
    if (transport == NULL || callback == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (credential_socket < 0) {
        ESP_LOGE(TAG, "Credential socket not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Set up select timeout
    struct timeval tv;
    tv.tv_sec = timeout_ms / 1000;
    tv.tv_usec = (timeout_ms % 1000) * 1000;
    
    // Set up select set
    fd_set readfds;
    FD_ZERO(&readfds);
    FD_SET(credential_socket, &readfds);
    
    // Wait for data
    int result = select(credential_socket + 1, &readfds, NULL, NULL, &tv);
    if (result < 0) {
        ESP_LOGE(TAG, "Select failed: errno %d", errno);
        return ESP_FAIL;
    } else if (result == 0) {
        // Timeout
        return ESP_ERR_TIMEOUT;
    }
    
    // Receive packet
    char rx_buffer[CREDENTIAL_BUFFER_SIZE];
    struct sockaddr_in client_addr;
    socklen_t addr_len = sizeof(client_addr);
    
    int len = recvfrom(credential_socket, rx_buffer, sizeof(rx_buffer) - 1, 0,
                      (struct sockaddr *)&client_addr, &addr_len);
    
    if (len < 0) {
        if (errno == EAGAIN || errno == EWOULDBLOCK) {
            return ESP_ERR_TIMEOUT;
        }
        ESP_LOGE(TAG, "Receive failed: errno %d", errno);
        return ESP_FAIL;
    }
    
    // Null-terminate the received data
    rx_buffer[len] = '\0';
    
    // Convert address to string
    char addr_str[16];
    inet_ntop(AF_INET, &client_addr.sin_addr, addr_str, sizeof(addr_str));
    uint16_t port = ntohs(client_addr.sin_port);
    
    ESP_LOGI(TAG, "Received %d bytes from %s:%d", len, addr_str, port);
    ESP_LOGI(TAG, "Data: %s", rx_buffer);
    
    // Check if it's a JSON packet
    if (len > 0 && rx_buffer[0] == '{') {
        // Try to parse as JSON
        cJSON *root = cJSON_Parse(rx_buffer);
        if (root == NULL) {
            ESP_LOGW(TAG, "Failed to parse JSON");
            return ESP_ERR_INVALID_RESPONSE;
        }
        
        // Check if it's a credential acknowledgment
        cJSON *type = cJSON_GetObjectItem(root, "type");
        if (type == NULL || !cJSON_IsString(type) || strcmp(type->valuestring, "credential_ack") != 0) {
            ESP_LOGW(TAG, "Not a credential acknowledgment");
            cJSON_Delete(root);
            return ESP_ERR_INVALID_RESPONSE;
        }
        
        // Extract success flag
        cJSON *success = cJSON_GetObjectItem(root, "success");
        if (success == NULL || !cJSON_IsBool(success)) {
            ESP_LOGW(TAG, "Missing success field");
            cJSON_Delete(root);
            return ESP_ERR_INVALID_RESPONSE;
        }
        
        // Extract message (optional)
        const char *message = NULL;
        cJSON *msg = cJSON_GetObjectItem(root, "message");
        if (msg != NULL && cJSON_IsString(msg)) {
            message = msg->valuestring;
        }
        
        // Extract device ID (optional)
        const char *device_id = NULL;
        cJSON *dev_id = cJSON_GetObjectItem(root, "deviceId");
        if (dev_id != NULL && cJSON_IsString(dev_id)) {
            device_id = dev_id->valuestring;
        }
        
        // Call the callback
        callback(addr_str, port, cJSON_IsTrue(success), message, device_id, user_data);
        
        // Clean up
        cJSON_Delete(root);
        
        return ESP_OK;
    }
    
    ESP_LOGW(TAG, "Received packet is not JSON");
    return ESP_ERR_INVALID_RESPONSE;
}

/**
 * Create a secure connection with a device
 */
esp_err_t quicvc_transport_connect(quicvc_transport_t *transport,
                                  const char *addr,
                                  uint16_t port,
                                  uint32_t timeout_ms) {
    if (transport == NULL || addr == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (!transport->has_credential) {
        ESP_LOGE(TAG, "No credential set");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Create QUICVC connection
    esp_err_t err = quicvc_connection_create(&transport->connection, false, 0);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to create QUICVC connection: %d", err);
        return err;
    }
    
    // Set local credential
    err = quicvc_set_credential(&transport->connection, &transport->credential);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to set credential: %d", err);
        quicvc_connection_destroy(&transport->connection);
        return err;
    }
    
    // Connect to remote endpoint
    ESP_LOGI(TAG, "Connecting to %s:%d", addr, port);
    err = quicvc_connect(&transport->connection, addr, port);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to initiate connection: %d", err);
        quicvc_connection_destroy(&transport->connection);
        return err;
    }
    
    // Wait for connection to be established
    uint64_t start_time = esp_timer_get_time() / 1000;
    while (transport->connection.state != QUICVC_STATE_CONNECTED) {
        err = quicvc_process_packets(&transport->connection, 100); // 100ms polling interval
        
        if (err != ESP_OK && err != ESP_ERR_TIMEOUT) {
            ESP_LOGE(TAG, "Error processing packets: %d", err);
            quicvc_connection_destroy(&transport->connection);
            return err;
        }
        
        // Check for timeout
        if (timeout_ms > 0) {
            uint64_t elapsed = (esp_timer_get_time() / 1000) - start_time;
            if (elapsed >= timeout_ms) {
                ESP_LOGW(TAG, "Connection timed out after %llu ms", elapsed);
                quicvc_connection_destroy(&transport->connection);
                return ESP_ERR_TIMEOUT;
            }
        }
    }
    
    ESP_LOGI(TAG, "Connected to %s:%d", addr, port);
    return ESP_OK;
}

/**
 * Start listening for secure connections
 */
esp_err_t quicvc_transport_listen(quicvc_transport_t *transport, uint16_t port) {
    if (transport == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (!transport->has_credential) {
        ESP_LOGE(TAG, "No credential set");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Create QUICVC connection
    esp_err_t err = quicvc_connection_create(&transport->connection, true, port);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to create QUICVC connection: %d", err);
        return err;
    }
    
    // Set local credential
    err = quicvc_set_credential(&transport->connection, &transport->credential);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to set credential: %d", err);
        quicvc_connection_destroy(&transport->connection);
        return err;
    }
    
    ESP_LOGI(TAG, "Listening on port %d", port);
    return ESP_OK;
}

/**
 * Accept an incoming secure connection
 */
esp_err_t quicvc_transport_accept(quicvc_transport_t *transport, uint32_t timeout_ms) {
    if (transport == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (transport->connection.state != QUICVC_STATE_INIT) {
        ESP_LOGE(TAG, "Connection not in init state");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Accept connection
    esp_err_t err = quicvc_accept(&transport->connection, timeout_ms);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to accept connection: %d", err);
        return err;
    }
    
    ESP_LOGI(TAG, "Connection accepted from %s:%d", 
            transport->connection.remote_addr, transport->connection.remote_port);
    
    return ESP_OK;
}

/**
 * Send data over the secure connection
 */
esp_err_t quicvc_transport_send(quicvc_transport_t *transport, const void *data, size_t len) {
    if (transport == NULL || (data == NULL && len > 0)) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (transport->connection.state != QUICVC_STATE_CONNECTED) {
        ESP_LOGE(TAG, "Connection not established");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Send data
    esp_err_t err = quicvc_send(&transport->connection, data, len);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to send data: %d", err);
        return err;
    }
    
    ESP_LOGI(TAG, "Sent %d bytes of data", len);
    return ESP_OK;
}

/**
 * Receive data from the secure connection
 */
esp_err_t quicvc_transport_recv(quicvc_transport_t *transport, void *data, size_t *len, uint32_t timeout_ms) {
    if (transport == NULL || data == NULL || len == NULL || *len == 0) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    if (transport->connection.state != QUICVC_STATE_CONNECTED) {
        ESP_LOGE(TAG, "Connection not established");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Receive data
    esp_err_t err = quicvc_recv(&transport->connection, data, len, timeout_ms);
    if (err != ESP_OK) {
        if (err != ESP_ERR_TIMEOUT) {
            ESP_LOGE(TAG, "Failed to receive data: %d", err);
        }
        return err;
    }
    
    ESP_LOGI(TAG, "Received %d bytes of data", *len);
    return ESP_OK;
}

/**
 * Close the secure connection
 */
esp_err_t quicvc_transport_close(quicvc_transport_t *transport) {
    if (transport == NULL) {
        return ESP_ERR_INVALID_ARG;
    }
    
    if (!transport->is_initialized) {
        ESP_LOGE(TAG, "Transport not initialized");
        return ESP_ERR_INVALID_STATE;
    }
    
    // Close QUICVC connection
    esp_err_t err = quicvc_close(&transport->connection);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to close QUICVC connection: %d", err);
        return err;
    }
    
    // Close sockets
    if (discovery_socket >= 0) {
        close(discovery_socket);
        discovery_socket = -1;
    }
    
    if (credential_socket >= 0) {
        close(credential_socket);
        credential_socket = -1;
    }
    
    // Mark as uninitialized
    transport->is_initialized = false;
    
    ESP_LOGI(TAG, "QUICVC transport closed");
    return ESP_OK;
} 
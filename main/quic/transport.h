#ifndef QUIC_TRANSPORT_H
#define QUIC_TRANSPORT_H

#include <stdint.h>
#include <stdbool.h>
#include <stdlib.h>
#include "esp_err.h"

// Define the QUIC transport structure
typedef struct {
    int socket;
    void *context;
} quic_transport_t;

// Function prototypes
esp_err_t quic_transport_init(quic_transport_t *transport, uint16_t port);
esp_err_t quic_transport_start(quic_transport_t *transport);
esp_err_t quic_transport_send_discovery_to_ip(quic_transport_t *transport, uint32_t ip);

#endif /* QUIC_TRANSPORT_H */ 
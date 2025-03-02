#include <stdio.h>
#include "esp_system.h"
#include "spi_flash_mmap.h"
#include "esp_wifi.h"
#include "esp_event.h"
#include "esp_log.h"
#include "nvs_flash.h"
#include "esp_netif.h"
#include "quic/transport.h"
#include "driver/gpio.h"
#include "esp_mac.h"

#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "freertos/event_groups.h"
#include "sdkconfig.h"

// For socket operations
#include "lwip/err.h"
#include "lwip/sockets.h"
#include "lwip/sys.h"
#include <lwip/netdb.h>

// Define LED pin now that we've confirmed which one works
#define LED_PIN 2    // Built-in blue LED on ESP32 dev board

// LED logic - we'll use simple definitions for clarity
#define LED_ON  1   // HIGH
#define LED_OFF 0   // LOW

// Discovery event indicators
#define DISCOVERY_EVENT_NONE    0
#define DISCOVERY_EVENT_SEND    1
#define DISCOVERY_EVENT_RECEIVE 2

// Discovery packet structure (for device identification)
#define DISCOVERY_PACKET_HEADER "ONECORE_DISCOVERY"  // Keep the same header for compatibility
#define DISCOVERY_PACKET_VERSION 1

// Define discovery port as a constant (fix: use a valid port number)
#define DISCOVERY_PORT 49497
// Use a separate port for QUIC transport
#define QUIC_PORT 443

#define JSON_BUFFER_SIZE 512

// Function prototype for our custom discovery function
esp_err_t quic_transport_send_discovery_to_ip(quic_transport_t *transport, uint32_t ip);
esp_err_t safe_handle_packet(quic_transport_t *transport);

static const char *TAG = "main";
static quic_transport_t transport;
static EventGroupHandle_t wifi_event_group;
static bool is_connected = false;  // Track WiFi connection state
static volatile int discovery_event = DISCOVERY_EVENT_NONE; // Shared between tasks
static uint8_t our_mac_address[6] = {0}; // Store our MAC address for packet identification
static volatile uint32_t last_discovery_sender_ip = 0; // Store IP of the last sender
static char device_id[32] = {0}; // Store device ID based on MAC address
static int discovery_socket = -1; // Global socket for discovery

/* The event group allows multiple bits for each event, but we only care about two events:
 * - we are connected to the AP with an IP
 * - we failed to connect after the maximum amount of retries */
#define WIFI_CONNECTED_BIT BIT0
#define WIFI_FAIL_BIT      BIT1

static int s_retry_num = 0;

static void event_handler(void* arg, esp_event_base_t event_base,
                         int32_t event_id, void* event_data)
{
    if (event_base == WIFI_EVENT && event_id == WIFI_EVENT_STA_START) {
        esp_wifi_connect();
    } else if (event_base == WIFI_EVENT && event_id == WIFI_EVENT_STA_DISCONNECTED) {
        is_connected = false;  // Update connection state
        if (s_retry_num < CONFIG_ESP_MAXIMUM_RETRY) {
            esp_wifi_connect();
            s_retry_num++;
            ESP_LOGI(TAG, "retry to connect to the AP");
        } else {
            xEventGroupSetBits(wifi_event_group, WIFI_FAIL_BIT);
        }
        ESP_LOGI(TAG,"connect to the AP fail");
    } else if (event_base == IP_EVENT && event_id == IP_EVENT_STA_GOT_IP) {
        ip_event_got_ip_t* event = (ip_event_got_ip_t*) event_data;
        ESP_LOGI(TAG, "got ip:" IPSTR, IP2STR(&event->ip_info.ip));
        s_retry_num = 0;
        is_connected = true;  // Update connection state
        xEventGroupSetBits(wifi_event_group, WIFI_CONNECTED_BIT);
    }
}

// LED blinking task for status indication
static void led_blink_task(void *pvParameters) {
    // Configure LED pin
    gpio_reset_pin(LED_PIN);
    gpio_set_direction(LED_PIN, GPIO_MODE_OUTPUT);
    gpio_set_level(LED_PIN, LED_OFF);
    
    ESP_LOGI(TAG, "Starting LED indicator task");
    
    int status_counter = 0;
    int event_counter = 0;
    int showing_event = DISCOVERY_EVENT_NONE;
    
    while (1) {
        // Check if we have a discovery event to show
        if (discovery_event != DISCOVERY_EVENT_NONE && showing_event == DISCOVERY_EVENT_NONE) {
            showing_event = discovery_event;
            discovery_event = DISCOVERY_EVENT_NONE;
            event_counter = 0;
            
            // Turn LED off initially when showing a new event
            gpio_set_level(LED_PIN, LED_OFF);
            
            if (showing_event == DISCOVERY_EVENT_SEND) {
                ESP_LOGI(TAG, "LED EVENT: BLINKING ONCE (SEND)");
            } else if (showing_event == DISCOVERY_EVENT_RECEIVE) {
                ESP_LOGI(TAG, "LED EVENT: BLINKING TWICE (RECEIVE) from " IPSTR, 
                         IP2STR((esp_ip4_addr_t*)&last_discovery_sender_ip));
            }
        }
        
        // Handle any active discovery event display
        if (showing_event != DISCOVERY_EVENT_NONE) {
            event_counter++;
            
            if (showing_event == DISCOVERY_EVENT_SEND) {
                // Blink once for send: ON for 200ms, then OFF
                if (event_counter == 1) {
                    gpio_set_level(LED_PIN, LED_ON);
                    ESP_LOGI(TAG, "LED: ON (send blink)");
                } else if (event_counter >= 3) {
                    gpio_set_level(LED_PIN, LED_OFF);
                    ESP_LOGI(TAG, "LED: OFF (send blink complete)");
                    showing_event = DISCOVERY_EVENT_NONE; // Done showing event
                }
            } else if (showing_event == DISCOVERY_EVENT_RECEIVE) {
                // Blink twice for receive: ON-OFF-ON-OFF pattern (faster)
                if (event_counter == 1) {
                    gpio_set_level(LED_PIN, LED_ON);
                    ESP_LOGI(TAG, "LED: ON (receive blink 1/2)");
                } else if (event_counter == 2) {
                    gpio_set_level(LED_PIN, LED_OFF);
                    ESP_LOGI(TAG, "LED: OFF (receive blink 1/2)");
                } else if (event_counter == 3) {
                    gpio_set_level(LED_PIN, LED_ON);
                    ESP_LOGI(TAG, "LED: ON (receive blink 2/2)");
                } else if (event_counter >= 4) {
                    gpio_set_level(LED_PIN, LED_OFF);
                    ESP_LOGI(TAG, "LED: OFF (receive blink complete)");
                    showing_event = DISCOVERY_EVENT_NONE; // Done showing event
                }
            }
        } 
        // If no event is being displayed, show connection status
        else {
            status_counter = (status_counter + 1) % 20;  // 20 * 100ms = 2 second cycle
            
            // Simple connection indication
            if (!is_connected) {
                // Not connected - slow blink (1Hz)
                if (status_counter < 5) {
                    gpio_set_level(LED_PIN, LED_ON);
                } else {
                    gpio_set_level(LED_PIN, LED_OFF);
                }
            } else {
                // Connected - very short blink every 2 seconds
                if (status_counter == 0) {
                    gpio_set_level(LED_PIN, LED_ON);
                } else {
                    gpio_set_level(LED_PIN, LED_OFF);
                }
            }
        }
        
        // Adjust delay based on what we're showing
        if (showing_event != DISCOVERY_EVENT_NONE) {
            vTaskDelay(pdMS_TO_TICKS(100)); // Faster updates during events
        } else {
            vTaskDelay(pdMS_TO_TICKS(100)); // Standard timing
        }
    }
}

// Initialize a dedicated discovery socket
static esp_err_t init_discovery_socket() {
    // Create a socket for receiving discovery packets
    discovery_socket = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (discovery_socket < 0) {
        ESP_LOGE(TAG, "Unable to create discovery socket: errno %d", errno);
        return ESP_FAIL;
    }
    
    // Configure socket to be non-blocking
    int flags = fcntl(discovery_socket, F_GETFL, 0);
    fcntl(discovery_socket, F_SETFL, flags | O_NONBLOCK);
    
    // Configure socket address
    struct sockaddr_in server_addr = {
        .sin_family = AF_INET,
        .sin_addr.s_addr = htonl(INADDR_ANY),
        .sin_port = htons(DISCOVERY_PORT)
    };
    
    // Set socket option to reuse address/port
    int opt = 1;
    if (setsockopt(discovery_socket, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt)) < 0) {
        ESP_LOGE(TAG, "Failed to set SO_REUSEADDR: errno %d", errno);
        close(discovery_socket);
        discovery_socket = -1;
        return ESP_FAIL;
    }
    
    // Bind socket to address
    if (bind(discovery_socket, (struct sockaddr *)&server_addr, sizeof(server_addr)) < 0) {
        ESP_LOGW(TAG, "Socket unable to bind: errno %d - will try different approach", errno);
        // Don't return failure yet, we'll try a different approach
    } else {
        ESP_LOGI(TAG, "Discovery socket successfully bound to port %d", DISCOVERY_PORT);
        return ESP_OK;
    }
    
    // If we couldn't bind, try creating a socket with a different port for receiving
    close(discovery_socket);
    discovery_socket = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (discovery_socket < 0) {
        ESP_LOGE(TAG, "Unable to create fallback discovery socket: errno %d", errno);
        return ESP_FAIL;
    }
    
    // Make non-blocking again
    flags = fcntl(discovery_socket, F_GETFL, 0);
    fcntl(discovery_socket, F_SETFL, flags | O_NONBLOCK);
    
    // Try binding to a different port
    server_addr.sin_port = htons(DISCOVERY_PORT + 1);
    
    if (bind(discovery_socket, (struct sockaddr *)&server_addr, sizeof(server_addr)) < 0) {
        ESP_LOGE(TAG, "Fallback socket also failed to bind: errno %d", errno);
        close(discovery_socket);
        discovery_socket = -1;
        return ESP_FAIL;
    }
    
    ESP_LOGI(TAG, "Discovery socket bound to fallback port %d", DISCOVERY_PORT + 1);
    return ESP_OK;
}

// Safe packet handler that catches exceptions
esp_err_t safe_handle_packet(quic_transport_t *transport) {
    // Check if our discovery socket is valid
    if (discovery_socket < 0) {
        ESP_LOGW(TAG, "Discovery socket not initialized, trying to initialize it now");
        if (init_discovery_socket() != ESP_OK) {
            ESP_LOGE(TAG, "Failed to initialize discovery socket");
            return ESP_FAIL;
        }
    }
    
    // Try to receive data
    char rx_buffer[128];
    struct sockaddr_in client_addr;
    socklen_t addr_len = sizeof(client_addr);
    
    int len = recvfrom(discovery_socket, rx_buffer, sizeof(rx_buffer) - 1, 0, 
                      (struct sockaddr *)&client_addr, &addr_len);
    
    if (len < 0) {
        if (errno == EAGAIN || errno == EWOULDBLOCK) {
            // No data available, not an error
            return ESP_ERR_TIMEOUT;
        }
        ESP_LOGE(TAG, "recvfrom failed: errno %d", errno);
        return ESP_FAIL;
    }
    
    // Null-terminate the received data
    rx_buffer[len] = 0;
    
    // Debug: Print received data info
    ESP_LOGI(TAG, "Received packet of length %d from " IPSTR, len, 
             IP2STR((esp_ip4_addr_t*)&client_addr.sin_addr.s_addr));
    
    // Check if it's our discovery packet
    if (len >= 17 && strncmp(rx_buffer, DISCOVERY_PACKET_HEADER, strlen(DISCOVERY_PACKET_HEADER)) == 0) {
        // Check if this is our own packet by comparing MAC address
        // The MAC address is located after header + version byte (17 + 1 = 18)
        bool is_our_own_packet = false;
        
        if (len >= 24) { // Header(17) + Version(1) + MAC(6)
            // Compare MAC addresses to check if this is our own packet
            if (memcmp(&rx_buffer[18], our_mac_address, 6) == 0) {
                is_our_own_packet = true;
                ESP_LOGI(TAG, "Ignored our own discovery packet from " IPSTR, 
                        IP2STR((esp_ip4_addr_t*)&client_addr.sin_addr.s_addr));
            }
        }
        
        if (!is_our_own_packet) {
            // Store sender's IP address for LED event
            last_discovery_sender_ip = client_addr.sin_addr.s_addr;
            
            ESP_LOGI(TAG, "*** DISCOVERY PACKET RECEIVED from " IPSTR " ***", 
                    IP2STR((esp_ip4_addr_t*)&client_addr.sin_addr.s_addr));
            
            // Show MAC address of sender if present
            if (len >= 24) {
                ESP_LOGI(TAG, "Sender MAC: %02x:%02x:%02x:%02x:%02x:%02x",
                        (uint8_t)rx_buffer[18], (uint8_t)rx_buffer[19], 
                        (uint8_t)rx_buffer[20], (uint8_t)rx_buffer[21],
                        (uint8_t)rx_buffer[22], (uint8_t)rx_buffer[23]);
            }
            
            return ESP_OK; // Valid packet from another device
        }
    } else {
        ESP_LOGW(TAG, "Received unknown packet format, ignoring");
        return ESP_ERR_INVALID_RESPONSE;
    }
    
    return ESP_ERR_TIMEOUT; // No valid discovery packet found
}

// Discovery task that broadcasts presence periodically
static void discovery_task(void *pvParameters) {
    int discovery_count = 0;
    int packets_received = 0;
    int check_counter = 0;
    
    // Get our IP address for debugging
    esp_netif_t *netif = esp_netif_get_handle_from_ifkey("WIFI_STA_DEF");
    esp_netif_ip_info_t ip_info;
    
    // Wait for WiFi connection
    vTaskDelay(5000 / portTICK_PERIOD_MS);
    
    while (1) {
        check_counter++;
        
        // Only send discovery broadcasts every 12 seconds (120 cycles of 100ms)
        if (check_counter >= 120) {
            discovery_count++;
            ESP_LOGI(TAG, "=== SENDING DISCOVERY BROADCAST #%d ===", discovery_count);
            
            // Signal that we're sending a discovery packet
            discovery_event = DISCOVERY_EVENT_SEND;
            
            // Get current IP info for logging
            if (netif != NULL && esp_netif_get_ip_info(netif, &ip_info) == ESP_OK) {
                char ip_str[16];
                sprintf(ip_str, IPSTR, IP2STR(&ip_info.ip));
                ESP_LOGI(TAG, "Our IP: %s, broadcasting discovery", ip_str);
                
                // Send broadcast using our custom function
                uint32_t broadcast_ip = (ip_info.ip.addr & ip_info.netmask.addr) | ~ip_info.netmask.addr;
                if (quic_transport_send_discovery_to_ip(&transport, broadcast_ip) == ESP_OK) {
                    ESP_LOGI(TAG, "Discovery broadcast sent successfully to " IPSTR, 
                             IP2STR((esp_ip4_addr_t*)&broadcast_ip));
                } else {
                    ESP_LOGW(TAG, "Failed to send discovery broadcast");
                }
            } else {
                ESP_LOGE(TAG, "Failed to get IP info");
            }
            
            check_counter = 0;
        }
        
        // Check for incoming packets much more frequently (every 100ms)
        esp_err_t err = safe_handle_packet(&transport);
        if (err == ESP_OK) {
            // Packet was handled successfully
            packets_received++;
            ESP_LOGI(TAG, "=== DISCOVERY PACKET RECEIVED! Total: %d ===", packets_received);
            
            // Signal a receive event to the LED task
            discovery_event = DISCOVERY_EVENT_RECEIVE;
        }
        
        // Short delay between checks
        vTaskDelay(100 / portTICK_PERIOD_MS);
    }
}

void app_main(void)
{
    // Initialize NVS
    esp_err_t ret = nvs_flash_init();
    if (ret == ESP_ERR_NVS_NO_FREE_PAGES || ret == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        ret = nvs_flash_init();
    }
    ESP_ERROR_CHECK(ret);

    // Get MAC address for device identification
    ESP_ERROR_CHECK(esp_efuse_mac_get_default(our_mac_address));
    ESP_LOGI(TAG, "Device MAC: %02x:%02x:%02x:%02x:%02x:%02x",
             our_mac_address[0], our_mac_address[1], our_mac_address[2],
             our_mac_address[3], our_mac_address[4], our_mac_address[5]);
             
    // Generate device ID from MAC address
    sprintf(device_id, "esp32-%02X%02X%02X%02X%02X%02X", 
            our_mac_address[0], our_mac_address[1], our_mac_address[2],
            our_mac_address[3], our_mac_address[4], our_mac_address[5]);
            
    ESP_LOGI(TAG, "Device ID: %s", device_id);


    // Create event group for WiFi events
    wifi_event_group = xEventGroupCreate();

    // Initialize networking stack
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    esp_netif_create_default_wifi_sta();

    // Initialize WiFi with default configuration
    wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
    ESP_ERROR_CHECK(esp_wifi_init(&cfg));

    // Register event handlers
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, &event_handler, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, &event_handler, NULL));

    // Configure WiFi station with credentials from menuconfig
    wifi_config_t wifi_config = {
        .sta = {
            .ssid = CONFIG_ESP_WIFI_SSID,
            .password = CONFIG_ESP_WIFI_PASSWORD,
            /* Setting a password implies station will connect to all security modes including WEP/WPA.
             * However these modes are deprecated and not advisable to be used. Incase your Access point
             * doesn't support WPA2, these mode can be enabled by commenting below line */
	     .threshold.authmode = WIFI_AUTH_WPA2_PSK,
        },
    };
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wifi_config));
    ESP_ERROR_CHECK(esp_wifi_start());

    ESP_LOGI(TAG, "wifi_init_sta finished.");

    // Create LED blink task immediately for testing
    xTaskCreate(led_blink_task, "led_blink", 2048, NULL, 5, NULL);
    ESP_LOGI(TAG, "LED test task started");

    /* Waiting until either the connection is established (WIFI_CONNECTED_BIT) or connection failed for the maximum
     * number of re-tries (WIFI_FAIL_BIT). The bits are set by event_handler() */
    EventBits_t bits = xEventGroupWaitBits(wifi_event_group,
            WIFI_CONNECTED_BIT | WIFI_FAIL_BIT,
            pdFALSE,
            pdFALSE,
            portMAX_DELAY);

    if (bits & WIFI_CONNECTED_BIT) {
        ESP_LOGI(TAG, "connected to ap SSID:%s", CONFIG_ESP_WIFI_SSID);
        
        // Initialize QUIC transport on standard QUIC port 443
        ESP_ERROR_CHECK(quic_transport_init(&transport, QUIC_PORT));
        ESP_ERROR_CHECK(quic_transport_start(&transport));

        ESP_LOGI(TAG, "ESP32 QUIC Transport initialized on port %d", QUIC_PORT);
        
        // Initialize discovery socket
        if (init_discovery_socket() == ESP_OK) {
            ESP_LOGI(TAG, "Discovery socket initialized on port %d", DISCOVERY_PORT);
        } else {
            ESP_LOGW(TAG, "Failed to initialize discovery socket, will retry in discovery task");
        }
        
        // Create discovery task
        xTaskCreate(discovery_task, "discovery", 4096, NULL, 5, NULL);
    } else if (bits & WIFI_FAIL_BIT) {
        ESP_LOGE(TAG, "Failed to connect to SSID:%s", CONFIG_ESP_WIFI_SSID);
    } else {
        ESP_LOGE(TAG, "UNEXPECTED EVENT");
    }
    
    // Main task can now sleep
    while (1) {
        vTaskDelay(pdMS_TO_TICKS(1000));
    }
}

// Implementation of our custom discovery function
esp_err_t quic_transport_send_discovery_to_ip(quic_transport_t *transport, uint32_t ip) {
    int sock;
    struct sockaddr_in dest_addr;
    
    // Validate input parameters
    if (transport == NULL) {
        ESP_LOGE(TAG, "Invalid transport handle");
        return ESP_ERR_INVALID_ARG;
    }
    
    // Create a UDP socket
    sock = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (sock < 0) {
        ESP_LOGE(TAG, "Unable to create socket: errno %d", errno);
        return ESP_FAIL;
    }
    
    // Set socket options to allow broadcast
    int broadcast = 1;
    if (setsockopt(sock, SOL_SOCKET, SO_BROADCAST, &broadcast, sizeof(broadcast)) < 0) {
        ESP_LOGE(TAG, "Failed to set socket broadcast option: errno %d", errno);
        close(sock);
        return ESP_FAIL;
    }
    
    // Set up destination address
    dest_addr.sin_family = AF_INET;
    dest_addr.sin_port = htons(DISCOVERY_PORT); // Use the discovery port constant
    dest_addr.sin_addr.s_addr = ip;
    
    // Prepare enhanced discovery packet with our MAC address for identification
    // Format: "ONECORE_DISCOVERY" + version byte (1) + MAC address (6 bytes)
    char discovery_packet[32];
    int packet_len = 0;
    
    // Add header
    memcpy(discovery_packet, DISCOVERY_PACKET_HEADER, strlen(DISCOVERY_PACKET_HEADER));
    packet_len += strlen(DISCOVERY_PACKET_HEADER);
    
    // Add version
    discovery_packet[packet_len++] = DISCOVERY_PACKET_VERSION;
    
    // Add MAC address
    memcpy(&discovery_packet[packet_len], our_mac_address, 6);
    packet_len += 6;
    
    // Send the packet
    int err = sendto(sock, discovery_packet, packet_len, 0, 
                    (struct sockaddr *)&dest_addr, sizeof(dest_addr));
    
    if (err < 0) {
        ESP_LOGW(TAG, "Error sending to IP: errno %d", errno);
        close(sock);
        return ESP_FAIL;
    }
    
    // Also send a JSON format packet for better compatibility with JavaScript
    char json_packet[JSON_BUFFER_SIZE];
    int json_len = snprintf(json_packet, JSON_BUFFER_SIZE,
            "{\"deviceId\":\"%s\","
            "\"mac\":\"%02X:%02X:%02X:%02X:%02X:%02X\","
            "\"type\":\"ESP32\","
            "\"version\":\"1.0.0\","
            "\"capabilities\":[\"wifi\",\"ble\",\"gpio\"],"
            "\"timestamp\":%u}",
            device_id,
            our_mac_address[0], our_mac_address[1], our_mac_address[2],
            our_mac_address[3], our_mac_address[4], our_mac_address[5],
            (unsigned int)esp_timer_get_time() / 1000);
    
    if (json_len > 0 && json_len < JSON_BUFFER_SIZE) {
        // Send the JSON packet
        err = sendto(sock, json_packet, json_len, 0, 
                    (struct sockaddr *)&dest_addr, sizeof(dest_addr));
        
        if (err < 0) {
            ESP_LOGW(TAG, "Error sending JSON: errno %d", errno);
        } else {
            ESP_LOGI(TAG, "Sent JSON discovery packet: %s", json_packet);
        }
    } else {
        ESP_LOGW(TAG, "JSON packet too large or error formatting: %d", json_len);
    }
    
    // Close the socket
    close(sock);
    
    // Log success
    ESP_LOGI(TAG, "Discovery packets sent to port %d", DISCOVERY_PORT);
    
    return ESP_OK;
} 
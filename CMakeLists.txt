idf_component_register(
    SRCS 
        "quicvc.c"
        "quicvc_transport.c"
        "quicvc_credential.c"
        "quicvc_discovery.c"
    INCLUDE_DIRS 
        "include"
    REQUIRES 
        mbedtls 
        esp_timer
        json
)

# Set component description
set_property(TARGET ${COMPONENT_LIB} PROPERTY COMPONENT_DESCRIPTION "QUICVC Protocol with Verifiable Credentials for ESP32")

target_compile_options(${COMPONENT_LIB} PRIVATE -Wno-error=format= -Wno-format) 
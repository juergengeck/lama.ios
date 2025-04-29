/**
 * @file quicvc_credential.h
 * @brief Credential handling for QUICVC protocol
 *
 * This file defines structures and functions for handling
 * verifiable credentials in the QUICVC protocol.
 */

#ifndef QUICVC_CREDENTIAL_H
#define QUICVC_CREDENTIAL_H

#include <stdint.h>
#include <stdbool.h>
#include <time.h>
#include "esp_err.h"
#include "quicvc.h"

#ifdef __cplusplus
extern "C" {
#endif

/**
 * @brief Maximum length of credential fields
 */
#define QUICVC_CREDENTIAL_ID_MAX_LEN        64
#define QUICVC_CREDENTIAL_ISSUER_MAX_LEN    64
#define QUICVC_CREDENTIAL_SUBJECT_MAX_LEN   64
#define QUICVC_CREDENTIAL_DEVICE_ID_MAX_LEN 64

/**
 * @brief Verifiable credential structure
 */
typedef struct {
    char id[QUICVC_CREDENTIAL_ID_MAX_LEN];           /*!< Credential ID */
    char issuer[QUICVC_CREDENTIAL_ISSUER_MAX_LEN];   /*!< Issuer ID */
    char subject[QUICVC_CREDENTIAL_SUBJECT_MAX_LEN]; /*!< Subject ID */
    char device_id[QUICVC_CREDENTIAL_DEVICE_ID_MAX_LEN]; /*!< Device ID */
    time_t not_before;                               /*!< Valid from timestamp */
    time_t not_after;                                /*!< Valid until timestamp */
    bool is_valid;                                   /*!< Validity flag */
    uint32_t timestamp;                              /*!< Credential timestamp */
} quicvc_credential_t;

/**
 * @brief Initialize the credential system
 *
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_credential_init(void);

/**
 * @brief Deinitialize the credential system
 *
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_credential_deinit(void);

/**
 * @brief Load credential from persistent storage
 *
 * @param credential Pointer to credential structure to fill
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_credential_load(quicvc_credential_t *credential);

/**
 * @brief Save credential to persistent storage
 *
 * @param credential Pointer to credential structure to save
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_credential_save(const quicvc_credential_t *credential);

/**
 * @brief Clear credential from persistent storage
 *
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_credential_clear(void);

/**
 * @brief Check if a valid credential exists
 *
 * @return true if a valid credential exists, false otherwise
 */
bool quicvc_credential_exists(void);

/**
 * @brief Verify if a credential is valid
 *
 * @param credential Pointer to credential structure to verify
 * @return true if credential is valid, false otherwise
 */
bool quicvc_credential_verify(const quicvc_credential_t *credential);

/**
 * @brief Parse JSON string into a credential structure
 *
 * @param json_str JSON string containing credential data
 * @param len Length of the JSON string
 * @param credential Pointer to credential structure to fill
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_credential_parse_json(const char *json_str, size_t len, 
                                     quicvc_credential_t *credential);

/**
 * @brief Format credential structure as JSON string
 *
 * @param credential Pointer to credential structure
 * @param buffer Output buffer for JSON string
 * @param buffer_len Size of the output buffer
 * @param written Number of bytes written to the buffer
 * @return ESP_OK on success, or an error code
 */
esp_err_t quicvc_credential_to_json(const quicvc_credential_t *credential,
                                  char *buffer, size_t buffer_len, 
                                  size_t *written);

#ifdef __cplusplus
}
#endif

#endif /* QUICVC_CREDENTIAL_H */ 
# Trust Management and Verifiable Credentials for Lama Networking

## 1. Introduction

This document outlines the strategy for establishing trust and authenticating devices within the Lama application's peer-to-peer networking layer. It focuses on the use of Verifiable Credentials (VCs) to bind cryptographic keys to device identities.

**Long-Term Vision: `one.trust` Library**

The mechanisms described herein for VC structure, issuance, and verification within the Lama application will serve as a practical foundation and driver for a new, dedicated library: `one.trust`. This future library aims to provide a comprehensive, reusable solution for trust management, VC lifecycle, and advanced cryptographic agility (e.g., support for multiple signature suites, ZKPs) across the ONE ecosystem, eventually complementing and potentially replacing ad-hoc trust mechanisms in `one.models`.

For the immediate purposes of the Lama application, we will implement a streamlined VC system, leveraging existing `@refinio/one.core` and `@refinio/one.models` capabilities for identity, key management, and object storage.

## 2. Core Requirements

- Securely authenticate communicating devices.
- Establish trust in a device's claimed identity and its public cryptographic key.
- Use a decentralized trust model where possible, relying on attestations from known and trusted entities.
- Ensure the solution is compatible with the Expo environment and leverages `one.core` primitives.

## 3. Verifiable Credential (VC) Data Model

We will define a primary Verifiable Credential recipe for device identity.

### 3.1. `DeviceIdentityCredential` Recipe

This recipe represents an attestation about a device's identity and its primary authentication public key.

- **`$type$`**: `"DeviceIdentityCredential"` (Constant string)
- **`id`**: `SHA256Hash<DeviceIdentityCredential>` (Standard ONE object ID, hash of the canonicalized object content excluding proof)
- **`owner`**: `SHA256IdHash<Person>` (The `Person` ID of the issuer of this credential, managed via `LeuteModel`)
- **`controller`**: `SHA256IdHash<Person>` (Optional: The `Person` ID that controls/manages this credential, managed via `LeuteModel`, may be same as owner or subject)

- **`credentialSubject`**: An object containing claims about the subject:
    - `id`: `string` (The unique Device ID this credential pertains to; this should ideally be a `Person` ID managed via `LeuteModel`, representing the device).
    - `publicKeyHex`: `string` (The primary public signing key of the subject device, hex-encoded. This key will be used for challenge-response authentication, e.g., an Ed25519 public key for `tweetnacl`).
    - `type`: `string` (e.g., "LamaDeviceApp", "LamaHardwarePeripheral")
    - `capabilities`: `string[]` (Optional: List of capabilities or roles asserted for this device)

- **`issuer`**: `SHA256IdHash<Person>` (The `Person` ID of the entity that created and signed this credential, managed via `LeuteModel`. This MUST match the `owner` field for consistency in the ONE object model).
- **`issuanceDate`**: `string` (ISO 8601 timestamp, e.g., `YYYY-MM-DDTHH:mm:ssZ`)
- **`expirationDate`**: `string` (ISO 8601 timestamp, Optional)

- **`proof`**: An object containing the cryptographic proof of the credential's authenticity:
    - `type`: `string` (Signature suite used, e.g., `"Ed25519Signature2020"` or a custom Refinio type like `"R1Signature2024"` if it aligns with `one.core` signing).
    - `proofPurpose`: `string` (e.g., `"assertionMethod"` or `"authentication"`)
    - `verificationMethod`: `string` (An identifier for the issuer's public key used for verification, typically their `Person` ID + key fragment, e.g., `did:one:person:<issuerPersonId>#keys-1`).
    - `proofValue`: `string` (The digital signature, typically Base64URL encoded, over the canonicalized form of the credential excluding the proof itself).

**Note on Canonicalization and Signature:** The exact method for canonicalizing the credential object before signing, and the specific signature algorithm used in `proofValue`, will depend on the capabilities provided by `@refinio/one.core`'s signing functions. The goal is to have a reproducible, verifiable signature.

**Future `one.trust` Consideration**: The `DeviceIdentityCredential` recipe and its associated semantics (like proof types, canonicalization) would be a prime candidate for standardization and inclusion in the `one.trust` library.

## 4. Key Management

- **Key Pair Generation**: Each device (represented as a `Person` object managed by `one.models`' `LeuteModel`) and each potential issuer (also a `Person` via `LeuteModel`) must possess an Ed25519 key pair (compatible with `tweetnacl` used in `CredentialVerifier.ts`). This key generation should ideally be handled by `@refinio/one.core`'s identity management or keychain functionalities upon `Person` creation or explicitly. Public and private/secret keys, when stored or transmitted as strings within VCs or configs, should be consistently hex-encoded.
- **Private Key Storage**: Private keys associated with `Person` identities managed by `LeuteModel` MUST be stored securely using `@refinio/one.core`'s secure storage abstractions, which leverage platform-specific mechanisms (e.g., Expo `SecureStore`). The application code (including `CredentialVerifier`) should **never** handle raw private key material directly unless it's immediately used for a crypto operation and then discarded from memory if not managed by the secure store.
- **Public Key Association**: Public keys will be associated with their respective `Person` identities (managed by `LeuteModel`). The `DeviceIdentityCredential.credentialSubject.publicKeyHex` field makes this explicit. An issuer's public key will be retrieved from their `Person` or `Profile` object (accessed via `LeuteModel` and `ProfileModel` from `one.models`) to verify VC signatures. Hex-to-byte array conversions for cryptographic operations (e.g., with `tweetnacl`) will use utilities from `@refinio/one.core/lib/system/expo/buffer.js` (like `fromString(hex, 'hex')`) or standard `Buffer.from(hex, 'hex')` and `buf.toString('hex')` methods.

## 5. Verifiable Credential (VC) Issuance Workflow

1.  **Initiation**: A device (its identity potentially managed as a `Person` via `LeuteModel`) or an administrator requests a `DeviceIdentityCredential`.
    *   The device needs to prove its identity or its association with a controlling `Person` (e.g., its owner, managed via `LeuteModel`).
    *   It provides its `deviceId` (which should be its `Person` ID) and its intended `publicKeyHex`.

2.  **Issuer Verification**: The designated Issuer (a `Person` identity managed by `LeuteModel`, e.g., device owner or a registration service) verifies the request according to application policy.

3.  **VC Creation & Signing**:
    *   The Issuer constructs the `DeviceIdentityCredential` object as defined above.
    *   The Issuer signs the canonicalized form of this VC object (excluding the `proof` field itself) using their private signing key. This signing operation is performed via `@refinio/one.core`'s secure signing functions, which are invoked in the context of the Issuer's `Person` identity (managed by `LeuteModel`).
    *   The resulting signature is placed in `proof.proofValue`.

4.  **VC Storage**: The signed `DeviceIdentityCredential` is stored as a standard ONE object, potentially linked to the subject device's `Person` object or the issuer's `Person` object (both managed by `LeuteModel`).

**Future `one.trust` Consideration**: `one.trust` would provide standardized APIs and services for VC issuance, including template management, policy enforcement for issuers, and potentially a registry for VCs.

## 6. VC Presentation & Verification Workflow (Connection Authentication)

This process enhances the challenge-response mechanism implemented by `CredentialVerifier` by first verifying the authenticity and trustworthiness of the public key being used.

1.  **Connection Initiation**: Device A (client/initiator) wants to connect to and authenticate with Device B (server/responder).

2.  **VC Exchange (New Service on `QuicTransport`)**:
    *   Device A sends a request to Device B for its `DeviceIdentityCredential` (or Device B sends it proactively upon connection establishment). This will require a new service type (e.g., `VC_PRESENTATION_SERVICE_TYPE = 4`) on `QuicTransport`.
    *   Device B responds by sending its signed `DeviceIdentityCredential` object (as a JSON string payload) to Device A.

3.  **Device A Verifies Device B's VC**:
    *   Device A parses the received `DeviceIdentityCredential`.
    *   **Issuer Trust Decision**: Device A determines if it trusts the `issuer` (`Person` ID managed by `LeuteModel`) specified in the VC. This policy is application-defined. Examples:
        *   Is the issuer self-signed (issuer ID == subject device ID) and is self-signed allowed for this type of device/connection?
        *   Is the issuer a known, trusted `Person` ID (e.g., an entry in Device A owner's contacts, accessible via `LeuteModel`) ?
        *   Is there a chain of VCs leading to an ultimately trusted root issuer?
    *   **Signature Verification**: If the issuer is deemed trustworthy:
        1.  Device A retrieves the `issuer`'s public signing key from their `Person`/`Profile` object (managed by `one.models`, accessible via `LeuteModel` or `AppModel`).
        2.  Device A canonicalizes the received VC (excluding the `proof` field).
        3.  Device A verifies `proof.proofValue` against the canonicalized VC and the issuer's public key, using `@refinio/one.core`'s signature verification functions.
    *   **Validity Checks**: Device A checks `issuanceDate` and `expirationDate`.
    *   **Subject Match**: Device A may check if `credentialSubject.id` matches an expected ID for Device B if known.

4.  **Store Trusted Public Key**: If the VC is valid and trusted, Device A now has Device B's authenticated `credentialSubject.publicKeyHex`.

5.  **Challenge-Response using Trusted Public Key**:
    *   Device A's `CredentialVerifier` initiates a challenge-response with Device B as currently implemented.
    *   When Device B signs the challenge, it uses the private key corresponding to the `publicKeyHex` it presented in its VC. (Internally, `CredentialVerifier` will convert this hex key to `Uint8Array` for `tweetnacl` using `one.core` buffer utilities or standard `Buffer` methods).
    *   Device A's `CredentialVerifier` uses the *VC-verified* `publicKeyHex` of Device B (similarly converting it to `Uint8Array`) to verify the challenge response.

6.  **(Optional) Mutual Authentication**: Device B would perform steps 2-5 to verify Device A's VC and challenge-response.

**Future `one.trust` Consideration**: `one.trust` would provide robust VC parsing, validation (including schema, signature, and policy checks), and trust framework resolution (e.g., checking against trust lists, DID resolution for verification methods).

## 7. Integration with Current `lama` Network Stack

-   **`DeviceDiscoveryModel.ts`**: 
    *   Will need to orchestrate the VC exchange step after a device is discovered via `DiscoveryProtocol` and before (or as part of) initiating the `CredentialVerifier` process.
    *   It may instantiate a helper (e.g., `VCManagerService` - conceptual for now) to handle VC sending/receiving and basic verification steps.
    *   The `Device` object it manages will store a more robust trust status based on both VC verification and challenge-response success.
    *   The `setOwnIdentity` method becomes critical for providing `DeviceDiscoveryModel` with the local device's `ownPersonId` (from `LeuteModel.me()`) so it can manage its own VCs (e.g., for presentation) and identify itself as an issuer if applicable.

-   **`CredentialVerifier.ts`**: 
    *   Its `verifyCredential` method (or a new method) will take the *VC-verified public key* of the remote device as an input to verify the challenge against.
    *   The `CredentialVerifierConfig` will change: instead of raw local private/public keys, it will primarily need the `ownPersonId` (from `LeuteModel.me()`) to use `one.core` for signing its own challenge responses and getting its own public key (via its `Profile` from `one.models`) for inclusion in its presented VC.

-   **`QuicTransport.ts` / `interfaces.ts`**: 
    *   A new service type for VC exchange (e.g., `VC_PRESENTATION_SERVICE_TYPE`) needs to be defined.

-   **Key Provisioning in `AppModel` (or equivalent)**:
    *   The application's main model (`AppModel`) will be responsible for ensuring that upon startup/login, the current device's `Person` object (obtained via `LeuteModel.me()`) and its associated signing keys are loaded and available via `one.core`'s keychain. 
    *   It will then pass the `ownPersonId` (from `LeuteModel.me().id`) to `DeviceDiscoveryModel`.

## 8. Revocation Strategy

-   **Initial Approach: Versioning and Expiration**:
    -   VCs will primarily be managed by their `expirationDate`. Short-lived VCs are recommended to mitigate risks from compromised keys or changed attestations.
    -   For explicit revocation before expiration, or to supersede an existing VC, a new version of the `DeviceIdentityCredential` object will be created and issued.
    -   The `id` of the VC (being the hash of its content excluding proof) naturally changes if any claim or metadata (like a version number or a new issuance date) changes. Consumers of VCs should ideally look for the *latest valid version* of a credential associated with a device/subject when making trust decisions.
    -   Applications SHOULD prefer VCs with more recent `issuanceDate` values if multiple valid (unexpired) VCs are found for the same subject from the same issuer.
    -   A dedicated `version` or `supersedesId` field could be added to the `DeviceIdentityCredential` recipe in the future if a more explicit chaining/versioning mechanism is required beyond relying on issuance dates and object hashes.

-   **Future `one.trust` Consideration**: The `one.trust` library will aim to provide more comprehensive and standardized revocation solutions, potentially including:
    *   Status lists (e.g., W3C StatusList2021).
    *   Revocation registries.
    *   Mechanisms for issuers to efficiently publish revocation information.

This updated approach provides a pathway to a more secure and standards-aligned trust mechanism, preparing for the eventual `one.trust` library while making tangible improvements to Lama's current networking security.

### Phase 1: Secure Device Onboarding and Discovery with ESP32

**Goal**: Establish a secure way for the Lama application to discover and authenticate ESP32 devices using Verifiable Credentials. The ESP32 device will present a VC, and the Lama app will verify it.

**Key Characteristics & Scope**:

1.  **ESP32 as Credential Holder**:
    *   The ESP32 device will be provisioned with a `DeviceIdentityCredential` (as defined in Section 3.1).
    *   This VC will contain the ESP32's unique `deviceId` (which should ideally be its own `Person` ID) and its `publicKeyHex` used for authentication.
    *   The VC will be stored securely on the ESP32's filesystem or in its NVS (Non-Volatile Storage).

2.  **Lama App as Verifier**:
    *   The Lama mobile/desktop application will act as the primary verifier of the ESP32's VC.
    *   Upon discovering an ESP32 device (e.g., via the `DiscoveryProtocol`), the Lama app will initiate a VC exchange.

3.  **VC Issuance for ESP32 Devices**:
    *   **Issuer Identity (Initial Phase)**: For the initial implementation (Phase 1 / `one.trust v0.1`), the **issuer of the `DeviceIdentityCredential` for an ESP32 device will be the `Person` identity of the currently logged-in Lama application user (obtained via `LeuteModel.me()`).
    *   **ESP32 Owner Assignment UI**: To facilitate assigning an owner to the ESP32 device (which will be the subject of the VC), the Lama application will include a new UI screen in its ESP32 configuration/setup flow:
        *   **Functionality**: This screen will allow the user to select an existing contact (from their `LeuteModel`) to be designated as the owner of the ESP32 device. The selected contact's `Person` ID is primarily for identifying the *subject* or controller of the device, distinct from the VC issuer (which is the app owner in this phase).
        *   **Output**: The selected contact's `Person` ID is primarily for identifying the *subject* or controller of the device, distinct from the VC issuer (which is the app owner in this phase).
    *   **Provisioning**: After owner selection (if applicable) and confirmation, the Lama app (acting as the issuer - i.e., the app owner) will generate and sign the `DeviceIdentityCredential`. This VC will then be transferred to the ESP32 during the configuration/provisioning process (e.g., via Bluetooth, local Wi-Fi, or the `quicvc` stack).
    *   **Future Issuer Selection**: Future enhancements will allow the app user to select a specific `Person` identity they control to act as the issuer, via owner profile settings within the Lama app. This will provide more granular control over trust delegation.

4.  **Integration with `quicvc` Stack** (as per `/Users/gecko/src/lama/quicvc.md`):
    *   The existing `quicvc` communication protocol between the Lama app and the ESP32 will be extended to support the exchange of the `DeviceIdentityCredential`.
    *   This might involve defining new message types or commands within the `quicvc` protocol for:
        *   App requesting the VC from the ESP32.
        *   ESP32 sending its VC to the app.
    *   The `quicvc` stack will handle the secure transmission of this VC data.

5.  **Verification Process in Lama App**:
    *   The Lama app, upon receiving the VC from the ESP32 via `quicvc`, will perform the verification steps outlined in Section 6.3 (Issuer Trust, Signature Verification, Validity).
    *   Since the app owner is the issuer in this phase, the trust decision for the issuer is implicit (the app trusts its own user/owner).
    *   The `CredentialVerifier` in the Lama app will then use the `publicKeyHex` from the *verified VC* to perform its challenge-response authentication with the ESP32.

6.  **Discovery Protocol (`DiscoveryProtocol.ts`) Adaptation**:
    *   The `DiscoveryProtocol` will announce the presence of Lama app instances capable of verifying ESP32 VCs.
    *   When an ESP32 is discovered, the `DeviceDiscoveryModel` will trigger the `quicvc`-based VC exchange and verification flow *before* considering the device fully authenticated or trusted.

7.  **Reliance on `one.models` Capabilities (for `one.trust v0.1`)**:
    *   **Identity**: `Person` objects from `one.models` (managed via `LeuteModel`) will represent device owners (subjects of VCs) and VC issuers (the app owner via `LeuteModel.me()`).
    *   **Key Management**: The app owner's public key (as issuer) will be retrieved from their `Person`/`Profile` object (via `LeuteModel.me().mainProfile()`). Secure storage of the Lama app owner's private key (for issuing VCs) will rely on `one.core`'s secure storage, accessed in the context of their `Person` identity.
    *   **VC Storage (Conceptual)**: While ESP32s store their VCs locally, if these VCs are also to be registered or backed up in the ONE ecosystem, they would be stored as standard ONE objects associated with the relevant `Person`.

**Success Criteria for Phase 1**:

*   ESP32 devices can be successfully provisioned with a `DeviceIdentityCredential` issued by the current Lama app owner.
*   The Lama application can discover ESP32 devices.
*   The Lama application can retrieve and verify the `DeviceIdentityCredential` from an ESP32 device via the `quicvc` stack.
*   The Lama application uses the public key from the verified VC to successfully complete a challenge-response authentication with the ESP32 via `CredentialVerifier`.
*   Unrecognized or unverified ESP32 devices are treated as untrusted.

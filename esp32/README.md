# ESP32 Discovery System - Enhanced Version

This directory contains an enhanced version of the ESP32 discovery system for the Refinio ONE platform.

## Overview

The enhanced discovery system improves compatibility with the JavaScript discovery listener by:

1. Broadcasting discovery packets on UDP port 49497 only
2. Sending both binary and JSON-formatted discovery packets
3. Including a human-readable device ID based on the MAC address

## Changes Made to the Original Code

The following changes have been made to the original ESP32 code:

1. Added a device ID generation based on the MAC address
2. Standardized on port 49497 for all discovery communication
3. Added JSON-formatted discovery packets with the following information:
   - deviceId: A human-readable identifier (e.g., "esp32-112233AABBCC")
   - mac: The MAC address in string format
   - type: "ESP32"
   - version: "1.0.0"
   - capabilities: ["wifi", "ble", "gpio"]
   - timestamp: Current time in milliseconds

## Installation

To use this enhanced version:

1. Replace the original `main.c` file in your ESP32 project with the one provided here
2. Build and flash the ESP32 using the ESP-IDF toolchain

## Testing

After flashing the ESP32:

1. The device will connect to WiFi using the credentials configured in menuconfig
2. It will start broadcasting discovery packets every 12 seconds
3. The built-in LED will blink to indicate status:
   - Not connected to WiFi: Slow blink (1Hz)
   - Connected to WiFi: Very short blink every 2 seconds
   - Sending discovery packet: One blink
   - Receiving discovery packet: Two quick blinks

4. You can use the JavaScript discovery listener to see the discovery packets:
   ```
   npx ts-node src/platform/esp32-discovery-cli.ts listen
   ```

## Troubleshooting

If you're not seeing discovery packets in the app:

1. Check the ESP32 logs to verify it's sending discovery packets
2. Make sure the ESP32 is connected to the same WiFi network as your device
3. Verify that your network allows UDP broadcast packets
4. Check that the discovery listener is listening on port 49497

## ESP32 LED Indicators

The ESP32 code uses the built-in LED (pin 2) to indicate status:

- Not connected to WiFi: Slow blink (1Hz)
- Connected to WiFi: Very short blink every 2 seconds
- Sending discovery packet: One blink
- Receiving discovery packet: Two quick blinks

## Modifying the ESP32 Code

If you need to modify the ESP32 code, you'll need to:

1. Set up the ESP-IDF development environment
2. Make your changes to the code
3. Build and flash the ESP32

Refer to the ESP-IDF documentation for detailed instructions on building and flashing ESP32 firmware. 
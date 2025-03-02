#!/bin/bash

# Simple script to run the ESP32 discovery listener

echo "Starting ESP32 Discovery Listener..."
echo "Press Ctrl+C to stop"
echo ""

# Run the discovery CLI tool with the listen command
npx ts-node src/platform/esp32-discovery-cli.ts listen 
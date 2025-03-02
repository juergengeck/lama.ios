#!/bin/bash

# Setup script for UDP diagnostic tools
# This script checks the environment and makes the diagnostic scripts executable

echo "===== Setting up UDP diagnostic tools ====="

# Check Node.js and npm
echo "Checking Node.js environment..."
if command -v node &> /dev/null; then
  echo "Node.js version: $(node -v)"
else
  echo "WARNING: Node.js not found. Please install Node.js from https://nodejs.org/"
  echo "The UDP test scripts require Node.js to run."
fi

# Make scripts executable
echo "Making diagnostic scripts executable..."
chmod +x udp-test.sh udp-send.sh network-diagnostics.sh

echo "===== Setup complete ====="
echo "You can now run the following diagnostic tools:"
echo "  ./network-diagnostics.sh - Check network configuration"
echo "  ./udp-test.sh - Test UDP socket reception"
echo "  ./udp-send.sh - Send test UDP packets"
echo ""
echo "If you encounter any issues, please refer to UDP-TROUBLESHOOTING.md" 
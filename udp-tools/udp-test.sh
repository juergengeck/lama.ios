#!/bin/bash

# Script to run the UDP test

echo "Starting UDP Test..."
echo "This will test UDP socket functionality by creating a socket,"
echo "binding to port 49497, and logging all incoming messages."
echo ""
echo "Press Ctrl+C to stop"
echo ""

# Check if node is available
if ! command -v node &> /dev/null; then
  echo "Error: node command not found. Please install Node.js."
  exit 1
fi

# Run the UDP test script
echo "Running UDP test script..."
node src/platform/udp-test.js 
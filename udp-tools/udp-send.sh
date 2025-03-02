#!/bin/bash

# Script to run the UDP sender

echo "Starting UDP Sender..."
echo "This will send UDP packets to test reception."
echo ""
echo "Usage: ./udp-send.sh [options]"
echo "Options:"
echo "  --count, -c     Number of packets to send (default: 10)"
echo "  --interval, -i  Interval between packets in ms (default: 1000)"
echo "  --message, -m   Message to send (default: LAMA_UDP_TEST)"
echo "  --port, -p      Port to send to (default: 49497)"
echo "  --address, -a   Address to send to (default: 255.255.255.255)"
echo ""

# Check if node is available
if ! command -v node &> /dev/null; then
  echo "Error: node command not found. Please install Node.js."
  exit 1
fi

# Run the UDP sender script
echo "Running UDP sender script..."
node src/platform/udp-sender.js "$@" 
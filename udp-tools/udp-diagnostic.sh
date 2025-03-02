#!/bin/bash

# UDP Discovery Diagnostic Tool
# This script runs the UDP discovery diagnostic tool to help identify issues

echo "Starting UDP Discovery Diagnostics..."
echo "This will test each component of the UDP discovery pipeline"
echo "to identify where the issue might be."
echo ""
echo "Press Ctrl+C to stop"
echo ""

# Check if node is available
if ! command -v node &> /dev/null; then
  echo "Error: node command not found. Please install Node.js."
  exit 1
fi

# Run the diagnostic script
echo "Running UDP discovery diagnostics..."
npx ts-node src/platform/udp-diagnostic.ts 
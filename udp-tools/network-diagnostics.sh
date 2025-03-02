#!/bin/bash

# Network Diagnostics Script
# This script performs various network diagnostics to help identify UDP reception issues

echo "===== Network Diagnostics ====="
echo "Running network diagnostics to help identify UDP reception issues..."
echo ""

# Check Node.js environment
echo "Checking Node.js environment..."
if command -v node &> /dev/null; then
  echo "Node.js version: $(node -v)"
  echo "Node.js is available, UDP test scripts should work"
else
  echo "Node.js not found. This may affect the UDP test scripts."
  echo "Please install Node.js from https://nodejs.org/"
fi

if command -v npm &> /dev/null; then
  echo "npm version: $(npm -v)"
else
  echo "npm not found. This may affect the UDP test scripts."
fi
echo ""

# Check if UDP port 49497 is in use
echo "Checking if UDP port 49497 is in use..."
if command -v lsof &> /dev/null; then
  echo "Using lsof to check port usage:"
  sudo lsof -i UDP:49497 || echo "Port 49497 is not in use by any process"
else
  echo "lsof not found, using netstat instead:"
  netstat -an | grep 49497 || echo "Port 49497 is not in use by any process"
fi
echo ""

# Check firewall status
echo "Checking firewall status..."
if command -v pfctl &> /dev/null; then
  echo "macOS firewall status:"
  sudo pfctl -s info || echo "Unable to get firewall info"
else
  echo "pfctl not found, skipping firewall check"
fi
echo ""

# Check network interfaces
echo "Checking network interfaces..."
ifconfig | grep -E "^[a-z]|inet " || echo "Unable to get network interfaces"
echo ""

# Check for UDP traffic on port 49497
echo "Checking for UDP traffic on port 49497 (requires sudo, will run for 10 seconds)..."
if command -v tcpdump &> /dev/null; then
  echo "Press Ctrl+C to stop capture early"
  sudo timeout 10 tcpdump -i any -n udp port 49497 || echo "No UDP traffic detected on port 49497"
else
  echo "tcpdump not found, skipping UDP traffic check"
fi
echo ""

# Test UDP broadcast reception
echo "Testing UDP broadcast reception..."
echo "Sending UDP broadcast packet to port 49497..."
if command -v nc &> /dev/null; then
  echo "TEST_BROADCAST_$(date +%s)" | nc -u -b -w1 255.255.255.255 49497 || echo "Failed to send broadcast packet"
  echo "Sent broadcast packet"
else
  echo "nc (netcat) not found, skipping broadcast test"
fi
echo ""

# Check for multicast group memberships
echo "Checking for multicast group memberships..."
if command -v netstat &> /dev/null; then
  netstat -g || echo "No multicast group memberships found"
else
  echo "netstat not found, skipping multicast check"
fi
echo ""

# Check DNS resolution
echo "Checking DNS resolution..."
ping -c 1 google.com || echo "DNS resolution failed"
echo ""

# Check local network connectivity
echo "Checking local network connectivity..."
ping -c 1 $(route -n get default | grep gateway | awk '{print $2}') || echo "Cannot reach default gateway"
echo ""

echo "===== Diagnostics Complete ====="
echo "If you're still having issues with UDP reception, try the following:"
echo "1. Temporarily disable your firewall"
echo "2. Try a different network interface"
echo "3. Check for any VPN or network filtering software"
echo "4. Run the UDP test script: ./udp-test.sh"
echo "" 
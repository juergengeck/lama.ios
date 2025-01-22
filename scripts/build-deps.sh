#!/bin/bash

# Build one.leute
echo "Building one.leute..."
cd ../one.leute
npm install
npm run build-leute

# Return to project directory
cd ../lama 
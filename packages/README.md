# Refinio API & CLI

QUICVC-based API server and CLI for managing ONE platform objects with Instance-based ownership.

## Overview

This repository contains two packages that provide a RESTful-like API interface for the ONE platform:

- **refinio.api** - API server that runs as a ONE Instance
- **refinio.cli** - Command-line client for interacting with the API

## Architecture

Built on the ONE platform's core principles:
- **Instance Sovereignty**: Each API server is a ONE Instance owned by a Person
- **Cryptographic Identity**: Users authenticate with their Person keys
- **QUICVC Transport**: Fast, secure communication using one.core's QUIC implementation
- **No Central Authority**: Instance owners control their data and permissions

## Packages

### refinio.api

Instance-based API server for managing ONE objects.

**Features:**
- Instance owner is the admin
- Person-based authentication
- CRUD operations for ONE objects
- Recipe execution system
- Real-time event streaming
- Permission management

[View refinio.api README](./refinio.api/README.md)

### refinio.cli

Command-line client for the Refinio API.

**Features:**
- Person key management
- Authentication with Person keys
- CRUD operations via CLI
- Recipe execution
- Real-time event streaming
- JSON and text output formats

[View refinio.cli README](./refinio.cli/README.md)

## Quick Start

### 1. Setup API Server

```bash
cd refinio.api
npm install
npm run build

# Configure instance (edit refinio-api.config.json)
{
  "instance": {
    "email": "owner@example.com",
    "secret": "your-secret"
  }
}

# Start server
npm start
```

### 2. Setup CLI Client

```bash
cd refinio.cli
npm install
npm run build
npm link  # Makes 'refinio' command available

# Generate Person keys
refinio auth generate owner@example.com

# Login to server
refinio auth login
```

### 3. Use the API

```bash
# Create an object
refinio create Person --inline '{"name": "Alice"}'

# List objects
refinio list Person

# Execute a recipe
refinio recipe execute CreateProfile --params profile.json

# Stream events
refinio stream events
```

## Requirements

- Node.js 18+
- one.core and one.models packages (local dependencies)
- TypeScript 5.0+

## Installation

### From Source

```bash
git clone https://github.com/juergengeck/refinio-packages.git
cd refinio-packages

# Install API server
cd refinio.api
npm install
npm run build

# Install CLI
cd ../refinio.cli
npm install
npm run build
npm link
```

### Using npm (when published)

```bash
npm install -g @juergengeck/refinio-cli
npm install @juergengeck/refinio-api
```

## Documentation

- [API Protocol Documentation](./refinio.api/cli.md)
- [Integration Modes](./refinio.api/INTEGRATION.md)
- [API Server README](./refinio.api/README.md)
- [CLI README](./refinio.cli/README.md)

## Development

### Project Structure

```
packages/
├── refinio.api/          # API server package
│   ├── src/
│   │   ├── server/       # QUICVC server implementation
│   │   ├── auth/         # Instance-based authentication
│   │   ├── handlers/     # CRUD and recipe handlers
│   │   └── index.ts      # Main entry point
│   └── package.json
│
└── refinio.cli/          # CLI client package
    ├── src/
    │   ├── client/       # QUIC client implementation
    │   ├── commands/     # CLI commands
    │   └── cli.ts        # CLI entry point
    └── package.json
```

### Running Tests

```bash
# Test API server
cd refinio.api
npm test

# Test CLI
cd refinio.cli
npm test
```

### Building

```bash
# Build both packages
npm run build:all

# Build individually
cd refinio.api && npm run build
cd refinio.cli && npm run build
```

## Security Considerations

1. **Person Keys**: Keep your Person private keys secure
2. **Instance Secret**: Use strong passphrases for Instance creation
3. **Network Binding**: Consider binding to localhost for local-only access
4. **Permissions**: Instance owner should carefully manage permissions

## Roadmap

- [x] Standalone API server mode
- [x] CLI with Person authentication
- [x] CRUD operations
- [x] Recipe system
- [ ] Enhanced streaming capabilities
- [ ] Browser integration (requires one.core changes)
- [ ] Node.js integration (requires one.core changes)
- [ ] Federation between Instances
- [ ] Advanced permission management

## Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## License

MIT License - See [LICENSE](./LICENSE) file for details

## Author

Juergen Geck

## Acknowledgments

Built on the ONE platform by Refinio
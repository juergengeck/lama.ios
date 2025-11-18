# LAMA - Local AI Messaging Assistant

A privacy-first messaging and AI assistant platform built on [ONE.core](https://github.com/refinio/one.core), a decentralized data layer for secure, peer-to-peer communication.

## 🚀 Features

### Core Capabilities
- **Local-First AI**: Run LLMs locally with Ollama, LM Studio, or connect to Claude API
- **Privacy by Design**: All data encrypted and stored locally using ONE.core
- **P2P Messaging**: Direct peer-to-peer communication without central servers
- **Topic Analysis**: AI-powered conversation analysis with keyword and subject extraction
- **Multiple Platforms**: Browser, Electron desktop apps
- **MCP Integration**: Memory persistence and tool integration via Model Context Protocol

### Data Management & Governance
- **Discovery**: Intelligent resource discovery across distributed data sources (one.discovery)
- **Data Governance**: Policy-based access control and data lifecycle management (trust.core)
- **Information Resource Management**: Multidimensional datacube for organizing and querying information (cube.core, space.core, time.core)
- **Knowledge Management**: Structured knowledge graphs and semantic relationships (one.knowledge)

## 📦 Monorepo Structure

This repository is organized as an npm workspace monorepo:

```
lama/
├── packages/
│   ├── lama.browser/      # Browser-based application
│   ├── lama.cube/         # Electron desktop app (main)
│   ├── lama.electron/     # Electron desktop app (legacy)
│   ├── lama.ui/           # Shared UI components
│   ├── lama.core/         # Platform-agnostic business logic
│   ├── chat.core/         # Chat functionality
│   ├── connection.core/   # P2P connection management
│   ├── settings.core/     # Settings management
│   ├── trust.core/        # Trust and verification
│   ├── mcp.core/          # Model Context Protocol integration
│   ├── memory.core/       # Memory and knowledge management
│   ├── assembly.core/     # Assembly and device management
│   ├── agent.core/        # Agent functionality
│   ├── cube.core/         # Multidimensional datacube
│   ├── space.core/        # Spatial dimension support
│   ├── time.core/         # Temporal dimension support
│   ├── ui.core/           # UI utilities
│   │
│   ├── one.core/          # ONE.core (decentralized data layer)
│   ├── one.models/        # ONE.core models (Person, Instance, Group, etc.)
│   ├── one.discovery/     # Resource discovery
│   ├── one.knowledge/     # Knowledge graph and semantics
│   ├── one.trust/         # Trust and verification
│   ├── one.verifiable/    # Verifiable credentials
│   └── refinio.api/       # Refinio API
├── docs/                  # Documentation
├── specs/                 # Feature specifications
└── test/                  # Integration tests
```

## 🛠️ Development

### Prerequisites

- Node.js >= 18.0.0
- npm >= 9.0.0

### Installation

```bash
# Install all workspace dependencies
npm install

# Build all packages
npm run build

# Run type checking
npm run typecheck

# Run tests
npm run test
```

### Running Applications

**Browser Application:**
```bash
cd packages/lama.browser
npm run dev
```

**Electron Desktop (lama.cube):**
```bash
cd packages/lama.cube
npm run dev
```

### Workspace Commands

The monorepo supports running scripts across all workspaces:

```bash
npm run build        # Build all packages
npm run test         # Test all packages
npm run typecheck    # Type check all packages
npm run clean        # Clean all packages
```

## 🏗️ Architecture

### ONE.core Foundation

LAMA is built on ONE.core, providing:
- Content-addressed storage (everything is a hash)
- Immutable versioned objects
- Built-in encryption and access control
- Recipe-based type system
- P2P synchronization via CHUM protocol

### Platform Separation

- **Platform-Agnostic Cores** (`*.core/`): Business logic with dependency injection
- **Platform Implementations** (`lama.browser/`, `lama.cube/`): Platform-specific IPC, storage, and UI

### Key Concepts

- **Channels**: Message streams (P2P uses shared channels, groups use per-participant channels)
- **Topics**: Conversation containers
- **Plans**: Declarative execution system for operations
- **Handlers**: Platform-agnostic business logic
- **Models**: ONE.core data models (Person, Instance, Group, Topic, etc.)

## 📚 Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Plan-Based System](docs/PLAN-BASED-ARCHITECTURE.md)
- [Configuration Guide](docs/config-quickstart.md)
- [Feature Specifications](specs/)

## 🤝 Contributing

This is an active development project. See individual package READMEs for specific development guidelines.

## 📄 License

Licensed under Creative Commons Attribution-ShareAlike-NonCommercial 4.0 International (CC-BY-SA-NC-4.0)

## 🔗 Links

- [ONE.core](https://github.com/refinio/one.core)
- [Project Website](https://lama.one)

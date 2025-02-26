# ONE.core Architecture and Implementation Overview

## Core Concepts

### Object System
- Implements an object system with versioned and unversioned objects
- Uses recipes to define object types and their properties
- Uses microdata format for object serialization (`<div itemscope itemtype="//refin.io/TYPE">`)
- Implements cryptographic security with hashing and encryption
- Deliberately avoids cyclic dependencies through careful module design
- Uses virtual attributes to differentiate ID objects from regular objects

### Type System
- Strong TypeScript integration through declaration merging
- Uses ambient module namespaces for type definitions (`@OneObjectInterfaces`, `@OneCoreTypes`)
- Supports three main interface categories:
  - OneUnversionedObjectInterfaces
  - OneVersionedObjectInterfaces
  - OneIdObjectInterfaces (special case for ID-only properties)
- Provides extensive type validation and conversion utilities
- Supports extension through declaration merging in application code

### Instance Management
- Single instance per JavaScript runtime environment (architectural constraint)
- Handles initialization with options for:
  - Name, email, and secret
  - Storage configuration
  - Encryption settings
  - Recipe management
  - Reverse map types
- Implements secure keychain management
- Solves initialization paradox for instance ID hash calculation
- Supports platform-specific storage implementations

### Value Types
- Primitive Types:
  - StringValue (with optional RegExp validation)
  - IntegerValue (with optional min/max)
  - NumberValue (with optional min/max)
  - BooleanValue
- Reference Types:
  - ReferenceToObj (with type constraints)
  - ReferenceToId (with versioned type constraints)
  - ReferenceToClob (UTF-8 content)
  - ReferenceToBlob (binary content)
- Collection Types:
  - MapValue (with key/value type constraints)
  - BagValue (multiset implementation)
  - ArrayValue (ordered collection)
  - SetValue (unique items)

## Platform Support
- Supports multiple platforms:
  - Node.js (default)
  - Browser
  - React Native
  - Expo
- Platform-specific implementations in system/ directory
- Build process adapts to target platform
- Platform-specific storage and encryption implementations

## Key Features

### Storage
- Flexible storage backend
- Optional encryption for file names and contents
- Supports hierarchical storage with configurable subdirectory depth
- Platform-specific storage implementations
- Handles storage initialization timeouts (especially for browsers)

### Security
- Cryptographic hashing for object identification
- Support for encryption key pairs (person and instance level)
- Secure keychain management
- Access control through owner and permissions
- Storage encryption on supporting platforms

### Object Management
- Recipe-based object definition
- Version control for objects
- ID object support with virtual attributes
- Reverse map functionality
- Microdata conversion utilities
- Immutable object tracking support

## Development Guidelines

### TypeScript Integration
1. Create platform-specific .d.ts files
2. Use ambient module namespace '@OneCoreTypes'
3. Implement required interfaces for object types
4. Configure tsconfig.json for proper module resolution
5. Leverage declaration merging for extensions

### Best Practices
1. Avoid cyclic imports
2. Use explicit type imports
3. Maintain platform compatibility
4. Follow error handling patterns
5. Implement proper testing
6. Use immutable patterns where appropriate
7. Handle platform-specific implementations carefully

## Dependencies
- Node.js v16.x.x or higher
- TypeScript for type definitions
- Platform-specific dependencies based on target
- Careful management of runtime dependencies

## Documentation
- JSDoc comments in source code
- API documentation in ./doc/API/
- Online documentation at docs.refinio.one
- Platform-specific documentation for implementations
- Detailed type definitions and interfaces

## Testing
- Platform-specific test suites
- Browser and Node.js test environments
- Test against lib/ directory builds
- Comprehensive type checking

## Integration Notes
1. Set platform before installation
2. Configure TypeScript properly
3. Implement required interfaces
4. Follow platform-specific guidelines
5. Maintain compatibility with core patterns
6. Handle storage initialization properly
7. Manage security features appropriately 


Please read 

one.core/src/recipes.ts, 
one.core/src/instance.ts, 
one.core/src/util/object.ts

especially the comments for more details.
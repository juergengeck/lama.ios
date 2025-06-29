# Lama ConnectionsModel Integration

This directory provides lama-specific utilities and configurations for working with the one.models ConnectionsModel while maintaining full compatibility with the original implementation.

## Approach

Rather than copying the entire ConnectionsModel source code, this approach:

1. **Re-exports** the original ConnectionsModel from one.models
2. **Provides** lama-specific configuration presets
3. **Adds** utility functions for lama's multi-transport architecture
4. **Maintains** compatibility with existing TransportManager

## Benefits

- ✅ **No code duplication** - Uses original one.models implementation
- ✅ **Type safety** - Full TypeScript support without import issues
- ✅ **Maintainability** - Automatic updates when one.models is updated
- ✅ **Customization** - Lama-specific presets and utilities
- ✅ **Compatibility** - Works with existing TransportManager architecture

## Usage

### Basic Import

```typescript
import { ConnectionsModel } from '../connections';
```

### Using Configuration Presets

```typescript
import { LamaConnectionsPresets, LamaConnectionsConfigBuilder } from '../connections';

// Use a preset
const config = LamaConnectionsConfigBuilder
    .fromPreset('FULL_NETWORKING')
    .withCommServerUrl('wss://comm.example.com')
    .build();

const connectionsModel = new ConnectionsModel(leuteModel, config);
```

### Factory Function

```typescript
import { createLamaConnectionsModel } from '../connections';

const connectionsModel = createLamaConnectionsModel(
    leuteModel,
    'PAIRING_ONLY',
    'wss://comm.example.com'
);
```

### Utility Functions

```typescript
import { LamaConnectionsUtils } from '../connections';

// Log connection statistics
LamaConnectionsUtils.logConnectionStats(connectionsModel, '[MyApp]');

// Check if a person is connected
const isConnected = LamaConnectionsUtils.isPersonConnected(connectionsModel, personId);
```

## Configuration Presets

### FULL_NETWORKING
- **Use case**: When ConnectionsModel handles all networking (like one.leute)
- **Features**: Full incoming/outgoing connections, pairing enabled
- **TransportManager**: Not used

### PAIRING_ONLY
- **Use case**: When TransportManager handles networking but pairing is needed
- **Features**: Pairing enabled, networking disabled
- **TransportManager**: Handles all networking

### MINIMAL
- **Use case**: Development/testing with minimal features
- **Features**: All networking disabled, debug only
- **TransportManager**: Optional

### DEVELOPMENT
- **Use case**: Development with enhanced debugging
- **Features**: All features enabled, unknown persons allowed
- **TransportManager**: Optional

## Integration with TransportManager

The lama architecture supports both standalone ConnectionsModel operation and TransportManager integration:

```typescript
// For TransportManager integration (current lama approach)
const config = LamaConnectionsUtils.createTransportManagerConfig(commServerUrl);

// For standalone operation (like one.leute)
const config = LamaConnectionsUtils.createStandaloneConfig(commServerUrl);
```

## Configuration Builder

The `LamaConnectionsConfigBuilder` provides a fluent API for creating custom configurations:

```typescript
const config = LamaConnectionsConfigBuilder
    .fromPreset('PAIRING_ONLY')
    .withCommServerUrl('wss://comm.example.com')
    .withPairingExpiration(60000 * 30) // 30 minutes
    .forTransportManager()
    .build();
```

## Files

- `index.ts` - Main module with exports, presets, and utilities
- `README.md` - This documentation file

## Future Enhancements

This approach allows for easy extension without modifying the core one.models code:

1. **Custom protocols** - Add lama-specific protocol handlers
2. **Enhanced monitoring** - Add connection quality metrics
3. **Transport integration** - Deeper TransportManager integration
4. **Performance optimization** - Lama-specific optimizations

## Migration

Existing code using ConnectionsModel directly can be migrated gradually:

```typescript
// Before
import ConnectionsModel from '@refinio/one.models/lib/models/ConnectionsModel.js';

// After
import { ConnectionsModel } from '../connections';
// or
import { createLamaConnectionsModel } from '../connections';
```

The API remains identical, but now you have access to lama-specific presets and utilities. 
# Quick Start Guide

Get up and running with @lama/mlx in 5 minutes.

## Prerequisites

- iOS device (iPhone 12+) or simulator
- macOS with Xcode
- React Native app setup with Expo
- 4GB+ free storage for models

## Installation (5 steps)

### 1. Add Package

```bash
cd /path/to/lama
npm install --save ./packages/lama.mlx
```

### 2. iOS Podfile

Edit `ios/Podfile`:

```ruby
pod 'MLX', :git => 'https://github.com/ml-explore/mlx-swift', :branch => 'main'
```

Install:

```bash
cd ios && pod install && cd ..
```

### 3. Add Swift Files to Xcode

```bash
# Open Xcode
open ios/*.xcworkspace

# In Xcode:
# 1. Right-click project → "Add Files"
# 2. Navigate to packages/lama.mlx/ios/
# 3. Select all .swift and .m files
# 4. Uncheck "Copy items if needed"
# 5. Click Add
```

### 4. Initialize in AppModel

```typescript
// src/models/AppModel.ts
import { MLXLLMManager } from '@lama/mlx';

export class AppModel {
  private mlxManager?: MLXLLMManager;

  async init() {
    // ... existing init ...
    
    this.mlxManager = new MLXLLMManager();
    await this.mlxManager.init();
  }
}
```

### 5. Use in Components

```typescript
import { useAppModel } from '@src/hooks/useAppModel';
import { MLXModule } from '@lama/mlx';

export function ChatScreen() {
  const appModel = useAppModel();
  const [response, setResponse] = useState('');

  const chat = async () => {
    await MLXModule.chat({
      messages: [{ role: 'user', content: 'Hello!' }],
      stream: true,
      onChunk: (chunk) => setResponse(prev => prev + chunk)
    });
  };

  return (
    <View>
      <Button title="Chat" onPress={chat} />
      <Text>{response}</Text>
    </View>
  );
}
```

## First Run

The first time you chat:

1. Model will download (~2GB) - Takes 1-5 minutes
2. Progress shown in console
3. Subsequent chats are instant

## Verify Installation

```typescript
import { MLXModule } from '@lama/mlx';

// Check availability
if (MLXModule.isAvailable()) {
  console.log('✓ MLX available');
  
  // List models
  const models = MLXModule.getAvailableModels();
  console.log('Models:', models);
} else {
  console.log('✗ iOS only');
}
```

## Common Issues

**"Module not found"**
- Run `cd ios && pod install`
- Clean Xcode: Product → Clean Build Folder

**"Swift bridge error"**
- Ensure bridging header is configured
- Check Build Settings → Swift Objective-C Bridging Header

**"Out of memory"**
- Close other apps
- Try smaller model (phi-2)
- Need 6GB+ RAM for best results

## Next Steps

- See **INTEGRATION.md** for complete integration guide
- See **README.md** for full API reference
- See **ARCHITECTURE.md** for system design

## Help

If you run into issues:

1. Check the logs: `npx react-native log-ios`
2. Verify Xcode build succeeds
3. Try on physical device (better performance than simulator)

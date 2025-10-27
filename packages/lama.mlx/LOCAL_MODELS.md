# Loading Models with MLX

## Auto-Import: Best of Both Worlds! ✨

MLX now **automatically imports** models to your storage when you load them!

### How It Works

```typescript
// 1. Load model by Hugging Face ID
await mlxBackend.loadModel('llama-3.2-3b');

// 2. MLX downloads to cache (~2GB)
// 3. ✨ Auto-import copies to /private/models/
// 4. Model appears in Settings automatically!
// 5. Next time: loads from local storage
```

**What you get:**
- ✅ **One command** - Just `loadModel()` and done
- ✅ **Auto-import** - Copies to `/private/models/` automatically
- ✅ **Visible in Settings** - Appears in AI Models list
- ✅ **Protected storage** - Won't be cleared by iOS
- ✅ **Full control** - Manage via Settings UI

### Two Ways to Load

#### 1. Auto-Download + Auto-Import (Easy!)

```typescript
await mlxBackend.loadModel('llama-3.2-3b'); // Hugging Face ID
```

**What happens:**
1. MLX downloads to `Documents/huggingface/`
2. Auto-import copies to `/private/models/`
3. Model registered in LLMManager
4. Appears in Settings → AI Models
5. Next load uses local copy (faster!)

**Storage**: Both locations initially, then uses `/private/models/`

#### 2. Manual Import First (Control!)

```typescript
// 1. User imports via Settings (manual)
// 2. Then load by name
await mlxBackend.loadModel('my-imported-model');
```

**Storage**: Only `/private/models/`
- ✅ **Skip download** - If you already have the model
- ✅ **More control** - Manage before first use

## How It Works

### Recommended Flow (Import First)

### Architecture

```
Settings Screen
    ↓ (Import from file/URL)
LLMManager
    ↓ (Stores in /private/models/)
MLXLLMManager
    ↓ (Resolves model name → file path)
MLX Swift Framework
    ↓ (Loads model from local path)
```

### Two Ways to Load Models

#### 1. Hugging Face Auto-Download (Original)

```typescript
const mlxBackend = llmBackendRegistry.getBackend('mlx');
await mlxBackend.loadModel('llama-3.2-3b');
```

MLX auto-downloads from Hugging Face on first use.

#### 2. Local Import (New!)

**Step 1: Import via Settings**

1. Go to **Settings → AI Models**
2. Tap **"Import from File"** or **"Import from URL"**
3. Select/enter your MLX-compatible model
4. Wait for import to complete

**Step 2: Use the Imported Model**

The model is now available by name:

```typescript
const mlxBackend = llmBackendRegistry.getBackend('mlx');

// MLX automatically finds it in local storage
await mlxBackend.loadModel('my-imported-model');
```

## Model Format Requirements

MLX Swift requires models in **MLX format**:

- **Correct Format**: `mlx-community/Llama-3.2-3B-Instruct-4bit`
- **Incorrect Format**: GGUF models (llama.rn format)

### Where to Find MLX Models

1. **Hugging Face** - `mlx-community` organization:
   - `mlx-community/Llama-3.2-3B-Instruct-4bit`
   - `mlx-community/Llama-3.2-1B-Instruct-4bit`
   - `mlx-community/Qwen2.5-1.5B-Instruct-4bit`
   - `mlx-community/Phi-3.5-mini-instruct-4bit`

2. **Import from URL**: Paste Hugging Face model URL in settings

## Example: Importing Llama 3.2 1B

### Via URL Import

1. Go to **Settings → AI Models**
2. Tap **"Import from URL"**
3. Enter: `https://huggingface.co/mlx-community/Llama-3.2-1B-Instruct-4bit`
4. Wait for download (~778 MB)
5. Model appears in your models list

### Using the Model

```typescript
// In your chat screen
const response = await mlxBackend.chat([
  { role: 'user', content: 'Hello!' }
], 'Llama-3.2-1B-Instruct-4bit');
```

## Technical Details

### Path Resolution

MLXLLMManager automatically resolves model names to paths:

```typescript
// User requests by name
await mlxBackend.loadModel('my-model');

// MLXLLMManager resolves to:
// → Checks local storage: /private/models/my-model.safetensors
// → If found: passes path to MLX Swift
// → If not found: tries Hugging Face ID
```

### Swift Layer Changes

`LLMEvaluator.swift` now detects local paths:

```swift
init(modelId: String) {
    if modelId.hasPrefix("/") {
        // Local path - create custom config
        self.modelConfig = ModelConfiguration(
            id: modelId,
            defaultPrompt: "You are a helpful assistant."
        )
    } else {
        // Hugging Face ID - use registry
        self.modelConfig = LLMRegistry.llama3_2_3B_4bit
    }
}
```

## Storage Flow

### After Auto-Download

```
Documents/huggingface/         ← MLX download cache (temporary)
├── llama-3.2-3b/
│   ├── config.json
│   ├── tokenizer.json
│   └── model.safetensors
↓ [Auto-import copies all files]
/private/models/              ← Your permanent storage
├── config.json
├── tokenizer.json
└── model.safetensors
```

**What happens:**
1. MLX downloads to `Documents/huggingface/model-name/`
2. Auto-import copies all files to `/private/models/`
3. Model registered in LLMManager (appears in Settings)
4. Original cache can be cleared (not needed anymore)

**Benefits:**
- ✅ Backed up with app data
- ✅ Encrypted and sandboxed
- ✅ User-controlled via Settings
- ✅ Protected from iOS cleanup
- ✅ Automatically managed

## Troubleshooting

### "Model not found" Error

**Cause**: Model not imported or wrong format

**Solution**:
1. Check Settings → AI Models to see imported models
2. Verify model is MLX format (not GGUF)
3. Re-import if needed

### Model Won't Load

**Cause**: Incomplete download or corrupt file

**Solution**:
1. Delete model from settings
2. Re-import
3. Ensure stable network during import

### "Out of Memory" Error

**Cause**: Model too large for device

**Solution**:
- iPhone 12-13: Use 1B-1.5B models
- iPhone 14-15: Can handle 3B models
- iPhone 15 Pro: Can handle 3B+ models

## Recommended Models for iPhone

| Device | Recommended Size | Example Model |
|--------|-----------------|---------------|
| iPhone 12-13 | 1B-1.5B | `Llama-3.2-1B-Instruct-4bit` |
| iPhone 14-15 | 1.5B-3B | `Llama-3.2-3B-Instruct-4bit` |
| iPhone 15 Pro | 3B+ | `Llama-3.2-3B-Instruct-4bit` |

## Best Practices

1. **Just use loadModel()** - Auto-import handles everything!
2. **Test with smaller models first** - Verify with 1B models
3. **Use 4-bit quantized models** - Best performance/quality ratio
4. **Download on WiFi** - Models are large (500MB-2GB)
5. **One model at a time** - Unload before loading another
6. **Check device storage** - Ensure 5GB+ free space

## How Auto-Import Works

When you load a model by Hugging Face ID:

```typescript
await mlxBackend.loadModel('llama-3.2-3b');
```

**Behind the scenes:**
```
[MLXModule] Loading model: llama-3.2-3b
[MLXModule] Model download progress: 50%
[MLXModule] Model download progress: 100%
[MLXModule] Model loaded successfully
[MLXModule] Model cached at: /Documents/huggingface/llama-3.2-3b
[MLXLLMManager] Auto-importing model from cache
[LLMManager.importFromMLXCache] Copying from cache to /private/models/
[LLMManager.importFromMLXCache] Found 3 files to copy
[LLMManager.importFromMLXCache] Copying config.json...
[LLMManager.importFromMLXCache] Copying tokenizer.json...
[LLMManager.importFromMLXCache] Copying model.safetensors...
[LLMManager.importFromMLXCache] Successfully imported Llama-3.2-3B
[MLXLLMManager] Auto-import successful
```

**Result:**
- ✅ Model appears in Settings → AI Models
- ✅ Stored in `/private/models/`
- ✅ Next load uses local copy (instant!)
- ✅ No manual import needed

## Migration from llama.rn

If you previously used llama.rn with GGUF models:

1. **Different format** - MLX uses `.safetensors`, not `.gguf`
2. **Find MLX versions** - Search `mlx-community/` on Hugging Face
3. **Re-import** - Your GGUF models won't work with MLX
4. **Better performance** - MLX is faster on Apple Silicon

## See Also

- [MLX Documentation](../README.md)
- [Architecture Overview](../ARCHITECTURE.md)
- [MLX Community Models](https://huggingface.co/mlx-community)

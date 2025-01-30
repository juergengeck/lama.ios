import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks';
import type { BLOB } from '@refinio/one.core/lib/recipes';
import type { LLMDefinition } from '../../types/ai';

/**
 * Predefined models available for download
 * Using Q4_K_M quantization for optimal balance of size and quality
 * Source: https://huggingface.co/unsloth/DeepSeek-R1-Distill-Qwen-1.5B-GGUF
 */
export const PREDEFINED_MODELS: LLMDefinition[] = [
  {
    id: 'deepseek-r1-distill-qwen-1.5b',
    name: 'DeepSeek Distilled 1.5B',
    size: 1_780_000_000, // 1.78B params
    parameters: 1_500_000_000,
    architecture: 'qwen2',
    version: 'r1',
    isLoaded: false,
    capabilities: ['code', 'chat'],
    metadata: {
      contextLength: 4096,
      quantization: 'Q4_K_M',
      bundledPath: 'assets/models/deepseek-r1-distill-qwen-1.5b.Q4_K_M.gguf',
      downloadUrl: 'https://huggingface.co/unsloth/DeepSeek-R1-Distill-Qwen-1.5B-GGUF/resolve/main/DeepSeek-R1-Distill-Qwen-1.5B-Q4_K_M.gguf?download=true',
      description: 'Efficient distilled model with excellent performance for its size. Derived from Qwen-2.5 series and finetuned with 800k samples.'
    }
  }
];

interface ModelInfo {
  hash: SHA256Hash<BLOB>;
  path: string;
  size: number;
  name?: string;
  architecture?: string;
  parameters?: number;
  contextLength?: number;
  quantization?: string;
  downloadUrl: string;
}

export const PREDEFINED_MODELS_INFO: ModelInfo[] = [
  {
    name: 'DeepSeek 1.3B',
    size: 1_300_000_000, // ~1.3GB in bytes
    hash: 'deepseek-ai/deepseek-coder-1.3b-base' as SHA256Hash<BLOB>,
    architecture: 'DeepSeek',
    parameters: 1_300_000_000,
    contextLength: 8192,
    quantization: 'Q4_0',
    path: 'models/deepseek-coder-1.3b-base.gguf',
    downloadUrl: 'https://huggingface.co/TheBloke/deepseek-coder-1.3b-base-GGUF/resolve/main/deepseek-coder-1.3b-base.Q4_0.gguf'
  }
]; 

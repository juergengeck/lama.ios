export interface LLM {
  $type$: 'LLM';
  name: string;
  filename: string;
  modelType?: 'local' | 'remote';
  creator?: string;
  created: number;
  modified: number;
  createdAt: string;
  lastUsed: string;
  lastInitialized?: number;
  active: boolean;
  deleted: boolean;
  size?: number;
  usageCount?: number;
  architecture?: string;
  contextLength?: number;
  quantization?: string;
  maxTokens?: number;
  temperature?: number;
  threads?: number;
  nGpuLayers?: number;
  batchSize?: number;
  capabilities?: string[];
  personId?: string;
  modelPath?: string;
  modelLoaded?: boolean;
} 
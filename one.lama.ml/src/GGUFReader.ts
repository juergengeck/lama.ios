import LamaOneML, { GGUFInfo, GGUFTensorInfo } from './index';

/**
 * GGUFReader provides a high-level interface for reading and analyzing GGUF model files
 */
export class GGUFReader {
  private filePath: string;
  private info: GGUFInfo | null = null;
  private tensors: GGUFTensorInfo[] | null = null;

  /**
   * Create a new GGUF reader instance
   * @param filePath Path to the GGUF file
   */
  constructor(filePath: string) {
    this.filePath = filePath;
  }

  /**
   * Read and parse the GGUF header
   */
  async readHeader(): Promise<void> {
    try {
      this.info = await LamaOneML.readGGUFHeader(this.filePath);
      this.tensors = await LamaOneML.getTensorInfos(this.filePath);
      console.log('[GGUFReader] Successfully read header:', this.info.debugInfo);
    } catch (error) {
      console.error('[GGUFReader] Failed to read header:', error);
      throw error;
    }
  }

  /**
   * Get model metadata
   */
  getMetadata(): { [key: string]: string } {
    if (!this.info) {
      throw new Error('Header not read. Call readHeader() first.');
    }
    return this.info.metadata;
  }

  /**
   * Get debug information about the model
   */
  getDebugInfo(): string {
    if (!this.info) {
      throw new Error('Header not read. Call readHeader() first.');
    }
    return this.info.debugInfo;
  }

  /**
   * Get model version
   */
  getVersion(): number {
    if (!this.info) {
      throw new Error('Header not read. Call readHeader() first.');
    }
    return this.info.version;
  }

  /**
   * Get number of tensors in the model
   */
  getTensorCount(): number {
    if (!this.info) {
      throw new Error('Header not read. Call readHeader() first.');
    }
    return this.info.tensorCount;
  }

  /**
   * Get number of metadata entries
   */
  getMetadataCount(): number {
    if (!this.info) {
      throw new Error('Header not read. Call readHeader() first.');
    }
    return this.info.metadataCount;
  }

  /**
   * Get information about all tensors in the model
   */
  getTensorInfos(): GGUFTensorInfo[] {
    if (!this.tensors) {
      throw new Error('Header not read. Call readHeader() first.');
    }
    return this.tensors;
  }

  /**
   * Get tensor data by name
   * @param name Name of the tensor to read
   */
  async readTensorData(name: string): Promise<number[]> {
    if (!this.info) {
      throw new Error('Header not read. Call readHeader() first.');
    }
    return await LamaOneML.readTensorData(this.filePath, name);
  }

  /**
   * Get tensor data using tensor info
   * @param info Tensor info object
   */
  async readTensorDataFromInfo(info: GGUFTensorInfo): Promise<number[]> {
    if (!this.info) {
      throw new Error('Header not read. Call readHeader() first.');
    }
    return await LamaOneML.readTensorDataFromInfo(this.filePath, info);
  }

  /**
   * Get tensor by name with shape information
   * @param name Name of the tensor to read
   */
  async getTensor(name: string): Promise<{
    data: number[];
    shape: number[];
    type: number;
  }> {
    const tensorInfo = this.tensors?.find(t => t.name === name);
    if (!tensorInfo) {
      throw new Error(`Tensor "${name}" not found`);
    }

    const data = await this.readTensorDataFromInfo(tensorInfo);
    return {
      data,
      shape: tensorInfo.dimensions,
      type: tensorInfo.type
    };
  }

  /**
   * Get a summary of the model's architecture
   */
  getArchitectureSummary(): string {
    if (!this.tensors) {
      throw new Error('Header not read. Call readHeader() first.');
    }

    const summary: string[] = [];
    let totalParams = 0;

    // Group tensors by layer
    const layers = new Map<string, GGUFTensorInfo[]>();
    for (const tensor of this.tensors) {
      const layerName = tensor.name.split('.')[0];
      if (!layers.has(layerName)) {
        layers.set(layerName, []);
      }
      layers.get(layerName)!.push(tensor);

      // Calculate parameters
      const params = tensor.dimensions.reduce((a, b) => a * b, 1);
      totalParams += params;
    }

    // Build summary
    summary.push('Model Architecture:');
    summary.push('===================');
    
    for (const [layer, tensors] of layers) {
      summary.push(`\nLayer: ${layer}`);
      for (const tensor of tensors) {
        const shape = tensor.dimensions.join(' × ');
        const params = tensor.dimensions.reduce((a, b) => a * b, 1);
        summary.push(`  ${tensor.name}: ${shape} (${params.toLocaleString()} params)`);
      }
    }

    summary.push('\nSummary:');
    summary.push(`Total parameters: ${totalParams.toLocaleString()}`);
    summary.push(`Number of layers: ${layers.size}`);
    summary.push(`Number of tensors: ${this.tensors.length}`);

    return summary.join('\n');
  }

  /**
   * Check if the file has been read
   */
  get isRead(): boolean {
    return this.info !== null;
  }

  /**
   * Get the current file path
   */
  get currentPath(): string {
    return this.filePath;
  }
} 
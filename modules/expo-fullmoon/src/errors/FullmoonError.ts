/**
 * Error codes for the Fullmoon module
 * These match the native Swift implementation
 */
export enum FullmoonErrorCode {
  /** Failed to initialize the module or its components */
  INITIALIZATION_FAILED = 1000,
  /** Failed to load the model file */
  MODEL_LOAD_FAILED = 1001,
  /** Failed to load the tokenizer */
  TOKENIZER_LOAD_FAILED = 1002,
  /** Text generation process failed */
  GENERATION_FAILED = 1003,
  /** Invalid input parameters provided */
  INVALID_INPUT = 1004,
  /** Out of memory during operation */
  OUT_OF_MEMORY = 1005,
  /** Invalid module state (e.g., operation before initialization) */
  INVALID_STATE = 1006,
  /** Metal acceleration is not supported */
  METAL_NOT_SUPPORTED = 1007
}

/**
 * Custom error class for Fullmoon module errors
 */
export class FullmoonError extends Error {
  /**
   * Create a new FullmoonError
   * @param code - Error code indicating the type of error
   * @param message - Detailed error message
   * @param details - Optional additional error details
   */
  constructor(
    public readonly code: FullmoonErrorCode,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = 'FullmoonError';
  }

  /**
   * Convert a native error to a FullmoonError
   * @param error - Native error object from the Swift module
   * @returns Properly typed FullmoonError
   */
  static fromNativeError(error: unknown): FullmoonError {
    // Handle native error object
    if (error && typeof error === 'object' && 'code' in error) {
      const nativeError = error as { code: string | number; message?: string };
      const code = typeof nativeError.code === 'string' 
        ? this.parseErrorCode(nativeError.code)
        : nativeError.code;
      
      return new FullmoonError(
        code,
        nativeError.message || this.getDefaultMessage(code),
        error
      );
    }

    // Handle unknown errors
    return new FullmoonError(
      FullmoonErrorCode.GENERATION_FAILED,
      'Unknown error occurred',
      error
    );
  }

  /**
   * Parse string error code from native module
   * @internal
   */
  private static parseErrorCode(code: string): FullmoonErrorCode {
    switch (code) {
      case 'initialization_failed':
        return FullmoonErrorCode.INITIALIZATION_FAILED;
      case 'model_load_failed':
        return FullmoonErrorCode.MODEL_LOAD_FAILED;
      case 'tokenizer_load_failed':
        return FullmoonErrorCode.TOKENIZER_LOAD_FAILED;
      case 'generation_failed':
        return FullmoonErrorCode.GENERATION_FAILED;
      case 'invalid_input':
        return FullmoonErrorCode.INVALID_INPUT;
      case 'out_of_memory':
        return FullmoonErrorCode.OUT_OF_MEMORY;
      case 'invalid_state':
        return FullmoonErrorCode.INVALID_STATE;
      case 'metal_not_supported':
        return FullmoonErrorCode.METAL_NOT_SUPPORTED;
      default:
        return FullmoonErrorCode.GENERATION_FAILED;
    }
  }

  /**
   * Get default message for error code
   * @internal
   */
  private static getDefaultMessage(code: FullmoonErrorCode): string {
    switch (code) {
      case FullmoonErrorCode.INITIALIZATION_FAILED:
        return 'Failed to initialize module';
      case FullmoonErrorCode.MODEL_LOAD_FAILED:
        return 'Failed to load model';
      case FullmoonErrorCode.TOKENIZER_LOAD_FAILED:
        return 'Failed to load tokenizer';
      case FullmoonErrorCode.GENERATION_FAILED:
        return 'Text generation failed';
      case FullmoonErrorCode.INVALID_INPUT:
        return 'Invalid input provided';
      case FullmoonErrorCode.OUT_OF_MEMORY:
        return 'Out of memory';
      case FullmoonErrorCode.INVALID_STATE:
        return 'Invalid module state';
      case FullmoonErrorCode.METAL_NOT_SUPPORTED:
        return 'Metal is not supported';
      default:
        return 'Unknown error occurred';
    }
  }
} 
/**
 * Error codes for ExpoFullmoon operations
 */
export enum FullmoonErrorCode {
  // App Layer Errors
  BLOB_STORE_FAILED = 'blob_store_failed',
  BLOB_NOT_FOUND = 'blob_not_found',
  INVALID_BLOB = 'invalid_blob',

  // Native Layer Errors
  MODEL_LOAD_FAILED = 'model_load_failed',
  INVALID_MODEL = 'invalid_model',
  METAL_NOT_SUPPORTED = 'metal_not_supported',
  
  // State Errors
  INVALID_STATE = 'invalid_state',
  
  // Generic Errors
  UNKNOWN = 'unknown'
}

/**
 * Custom error class for ExpoFullmoon operations
 */
export class FullmoonError extends Error {
  constructor(
    public readonly code: FullmoonErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'FullmoonError';
  }

  /**
   * Create a FullmoonError from a native error
   */
  static fromNativeError(error: any): FullmoonError {
    // Map native error codes to our error codes
    const code = this.mapNativeErrorCode(error.code);
    return new FullmoonError(code, error.message || 'Unknown error');
  }

  /**
   * Map native error codes to FullmoonErrorCode
   */
  private static mapNativeErrorCode(nativeCode: string): FullmoonErrorCode {
    switch (nativeCode) {
      case 'ERR_MODEL_LOAD':
        return FullmoonErrorCode.MODEL_LOAD_FAILED;
      case 'ERR_INVALID_MODEL':
        return FullmoonErrorCode.INVALID_MODEL;
      case 'ERR_NO_METAL':
        return FullmoonErrorCode.METAL_NOT_SUPPORTED;
      default:
        return FullmoonErrorCode.UNKNOWN;
    }
  }
} 
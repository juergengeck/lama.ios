/**
 * CLOB (Character Large Object) Storage Utilities
 * 
 * This file provides functions for storing and retrieving text data as CLOBs.
 * It's meant to complement the BLOB storage functions in one.core for text-specific use cases.
 */

import { storeArrayBufferAsBlob, readBlobAsArrayBuffer } from '@refinio/one.core/lib/storage-blob.js';
import type { SHA256Hash } from '@refinio/one.core/lib/util/type-checks.js';
import type { CLOB } from '@refinio/one.core/lib/recipes.js';

/**
 * Store a string as a CLOB
 * @param text The text content to store
 * @returns Object containing the hash
 */
export async function storeTextAsClob(text: string): Promise<{
  hash: SHA256Hash<CLOB>;
}> {
  // Convert text to Uint8Array using TextEncoder
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  
  // Store using the blob storage function
  const result = await storeArrayBufferAsBlob(data);
  
  // Return the hash as a CLOB hash
  return {
    hash: result.hash as unknown as SHA256Hash<CLOB>
  };
}

/**
 * Read a CLOB as text
 * @param hash The CLOB's hash
 * @returns The text content
 */
export async function readClobAsText(hash: SHA256Hash<CLOB>): Promise<string> {
  // Read the blob data
  const data = await readBlobAsArrayBuffer(hash as unknown as SHA256Hash);
  
  // Convert to string using TextDecoder
  const decoder = new TextDecoder();
  return decoder.decode(new Uint8Array(data));
} 
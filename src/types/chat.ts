/**
 * Chat type definitions
 */

import type { ReactElement } from 'react';

/**
 * Factory entry for creating attachment views
 */
export interface AttachmentViewFactoryEntry {
  /**
   * Type of attachment this factory handles
   */
  type: string;

  /**
   * Function to create the view for an attachment
   */
  createView: (attachment: any) => ReactElement | null;
} 
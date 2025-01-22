/**
 * Utilities for generating thumbnails
 */

import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

/**
 * Generates thumbnails for a list of files
 * @param files Array of files to generate thumbnails for
 * @param dimensions Target dimensions [width, height]
 * @returns Promise resolving to array of thumbnail files
 */
export async function generateThumbnails(
  files: File[],
  dimensions: [number, number]
): Promise<File[]> {
  return Promise.all(
    files.map(async (file) => {
      // Create URL for the file
      const url = URL.createObjectURL(file);

      try {
        // Manipulate the image
        const result = await manipulateAsync(
          url,
          [
            {
              resize: {
                width: dimensions[0],
                height: dimensions[1],
              },
            },
          ],
          {
            compress: 0.7,
            format: SaveFormat.JPEG,
          }
        );

        // Convert result to File
        const response = await fetch(result.uri);
        const blob = await response.blob();
        return new File([blob], `thumb_${file.name}`, {
          type: 'image/jpeg',
        });
      } finally {
        // Clean up the object URL
        URL.revokeObjectURL(url);
      }
    })
  );
} 
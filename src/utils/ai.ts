/**
 * AI utilities for image processing
 */

import * as tf from '@tensorflow/tfjs';
import * as blazeface from '@tensorflow-models/blazeface';

export interface FacePrediction {
  topLeft: [number, number];
  bottomRight: [number, number];
  probability: number;
}

/**
 * Detects faces in an image using the BlazeFace model
 */
export async function detectFaces(image: ImageBitmap): Promise<FacePrediction[]> {
  // Load the model
  const model = await blazeface.load();
  
  // Convert ImageBitmap to tensor
  const tensor = tf.browser.fromPixels(image);
  
  // Get predictions
  const predictions = await model.estimateFaces(tensor, false);
  
  // Clean up
  tensor.dispose();
  
  // Convert predictions to our format
  return predictions.map((pred: any) => ({
    topLeft: pred.topLeft as [number, number],
    bottomRight: pred.bottomRight as [number, number],
    probability: pred.probability as number,
  }));
} 
import { LamaOneModel } from './LamaOneModel';

/**
 * Evaluate model performance and capabilities
 */
export async function evaluateModel(modelPath: string) {
  console.log('[Evaluation] Starting model evaluation');
  const model = new LamaOneModel(modelPath);

  try {
    // Initialize model
    console.log('[Evaluation] Initializing model');
    await model.initialize();

    // Get model info and memory stats
    console.log('[Evaluation] Getting model info');
    const info = await model.getModelInfo();
    console.log('[Evaluation] Model info:', {
      name: info.name,
      backend: info.backend,
      device: info.device,
      capabilities: info.capabilities,
      memoryStats: info.memoryStats
    });

    // Test generation with different parameters
    console.log('[Evaluation] Testing text generation');
    
    // Test 1: Short response with high temperature
    console.log('[Evaluation] Test 1: Short response, high temperature');
    const result1 = await model.generate({
      prompt: 'Write a one-sentence story:',
      maxTokens: 50,
      temperature: 0.9,
      topP: 0.9
    });
    console.log('[Evaluation] Result 1:', {
      text: result1.text,
      timeTaken: result1.timeTaken
    });

    // Test 2: Longer response with low temperature
    console.log('[Evaluation] Test 2: Longer response, low temperature');
    const result2 = await model.generate({
      prompt: 'Explain how a computer works:',
      maxTokens: 200,
      temperature: 0.3,
      topP: 0.9
    });
    console.log('[Evaluation] Result 2:', {
      text: result2.text,
      timeTaken: result2.timeTaken
    });

    // Test 3: Complex reasoning
    console.log('[Evaluation] Test 3: Complex reasoning');
    const result3 = await model.generate({
      prompt: 'What are three potential solutions to climate change? List pros and cons for each.',
      maxTokens: 300,
      temperature: 0.7,
      topP: 0.9
    });
    console.log('[Evaluation] Result 3:', {
      text: result3.text,
      timeTaken: result3.timeTaken
    });

    // Calculate average tokens per second
    const totalTokens = result1.text.split(/\s+/).length + 
                       result2.text.split(/\s+/).length + 
                       result3.text.split(/\s+/).length;
    const totalTime = result1.timeTaken + result2.timeTaken + result3.timeTaken;
    const tokensPerSecond = totalTokens / (totalTime / 1000);

    console.log('[Evaluation] Performance metrics:', {
      totalTokens,
      totalTimeMs: totalTime,
      tokensPerSecond
    });

  } catch (error) {
    console.error('[Evaluation] Error during evaluation:', error);
    throw error;
  } finally {
    // Clean up
    await model.cleanup();
  }
} 
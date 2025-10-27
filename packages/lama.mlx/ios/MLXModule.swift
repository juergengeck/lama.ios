/**
 * MLXModule - Swift implementation for MLX TurboModule
 *
 * Exposes MLX functionality to React Native via JSI/TurboModules.
 * Called by RCTMLXModule Objective-C++ adapter.
 */

import Foundation

@objc(MLXModule)
public class MLXModule: NSObject {

    // Singleton evaluator instance
    private var evaluator: LLMEvaluator?
    private var currentModelId: String?

    // MARK: - Module Setup
    // Note: Event handling removed for JSI/TurboModules
    // Events should be handled via callbacks in TurboModule methods

    // MARK: - Model Management

    /**
     * Load a specific model
     */
    @objc
    public func loadModel(
        _ modelId: String,
        resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        // Run on background thread to avoid blocking main thread
        Task.detached {
            do {
                print("[MLXBridge] Loading model: \(modelId)")

                // Create evaluator on main actor
                let eval = await MainActor.run {
                    let e = LLMEvaluator(modelId: modelId)
                    self.evaluator = e
                    return e
                }

                // Load the model (this runs on main actor but suspends for I/O)
                try await eval.loadModel { progress in
                    print("[MLXModule] Loading progress: \(progress.fractionCompleted)")
                }

                // Update state on main actor
                await MainActor.run {
                    self.currentModelId = modelId
                    print("[MLXBridge] Model loaded successfully: \(modelId)")
                }

                // Get the model's cache path
                let modelPath = await eval.getLastLoadedModelPath()

                // Call resolver on main thread
                await MainActor.run {
                    resolver([
                        "success": true,
                        "modelPath": modelPath as Any
                    ])
                }
            } catch {
                print("[MLXBridge] Error loading model: \(error.localizedDescription)")
                await MainActor.run {
                    rejecter(
                        "LOAD_ERROR",
                        "Failed to load model: \(error.localizedDescription)",
                        error
                    )
                }
            }
        }
    }

    /**
     * Chat with the model
     */
    @objc
    public func chat(
        _ messages: [[String: String]],
        modelId: String,
        stream: Bool,
        temperature: NSNumber?,
        maxTokens: NSNumber?,
        resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        Task { @MainActor in
            do {
                guard let evaluator = evaluator else {
                    throw NSError(
                        domain: "MLXBridge",
                        code: 1,
                        userInfo: [NSLocalizedDescriptionKey: "Model not loaded"]
                    )
                }

                print("[MLXBridge] Chat request - Stream: \(stream), Messages: \(messages.count)")

                if stream {
                    // Streaming mode
                    // TODO: Implement streaming via JSI callbacks
                    // For now, use non-streaming mode
                    let response = try await evaluator.generate(
                        messages: messages,
                        temperature: temperature?.doubleValue ?? 0.7,
                        maxTokens: maxTokens?.intValue ?? 1000
                    )
                    resolver(["success": true, "response": response])
                } else {
                    // Non-streaming mode
                    let response = try await evaluator.generate(
                        messages: messages,
                        temperature: temperature?.doubleValue ?? 0.7,
                        maxTokens: maxTokens?.intValue ?? 1000
                    )

                    resolver(["success": true, "response": response])
                }
            } catch {
                print("[MLXModule] Chat error: \(error.localizedDescription)")

                rejecter(
                    "CHAT_ERROR",
                    "Chat failed: \(error.localizedDescription)",
                    error
                )
            }
        }
    }

    /**
     * Get list of available models
     */
    @objc
    public func getAvailableModels(
        _ resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        let models = LLMEvaluator.availableModels.map { model in
            return [
                "id": model.id,
                "name": model.name,
                "provider": "mlx",
                "size": model.size,
                "description": model.description
            ]
        }

        resolver(["models": models])
    }

    /**
     * Get currently loaded model ID
     */
    @objc
    public func getCurrentModel(
        _ resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        resolver(["modelId": currentModelId as Any])
    }

    /**
     * Unload current model to free memory
     */
    @objc
    public func unloadModel(
        _ resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        Task { @MainActor in
            print("[MLXBridge] Unloading model")
            evaluator = nil
            currentModelId = nil
            resolver(["success": true])
        }
    }

    /**
     * Check if a model is loaded
     */
    @objc
    public func isModelLoaded(
        _ modelId: String,
        resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        let loaded = (currentModelId == modelId) && (evaluator != nil)
        resolver(["loaded": loaded])
    }

    /**
     * Get the last loaded model's cache path
     */
    @objc
    public func getLastLoadedModelPath(
        _ resolver: @escaping RCTPromiseResolveBlock,
        rejecter: @escaping RCTPromiseRejectBlock
    ) {
        Task { @MainActor in
            let path = evaluator?.getLastLoadedModelPath()
            resolver(["path": path as Any])
        }
    }
}

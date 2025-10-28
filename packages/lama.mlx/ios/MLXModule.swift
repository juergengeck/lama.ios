/**
 * MLXModule - Swift implementation for MLX TurboModule
 *
 * Exposes MLX functionality to React Native via JSI/TurboModules.
 * Called by RCTMLXModule Objective-C++ adapter.
 */

import Foundation
import React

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
        print("[MLXBridge] loadModel called for: \(modelId)")

        // Use Task for async work - no DispatchQueue needed
        Task {
            do {
                print("[MLXBridge] Background task started")

                // Create evaluator (works fine off main thread - init is not @MainActor)
                print("[MLXBridge] Creating LLMEvaluator...")
                let eval = LLMEvaluator(modelId: modelId)
                print("[MLXBridge] LLMEvaluator created")

                // Store evaluator
                self.evaluator = eval

                print("[MLXBridge] Starting model load...")
                try await eval.loadModel { progress in
                    let percent = Int(progress.fractionCompleted * 100)
                    print("[MLXBridge] Loading progress: \(percent)%")
                }

                let modelPath = eval.getLastLoadedModelPath()
                print("[MLXBridge] Model loaded successfully at: \(modelPath ?? "unknown")")

                // Resolve on main thread
                await MainActor.run {
                    self.currentModelId = modelId
                    resolver([
                        "success": true,
                        "modelPath": modelPath as Any
                    ])
                }
            } catch {
                print("[MLXBridge] ❌ Error during model load: \(error)")
                print("[MLXBridge] Error type: \(type(of: error))")
                if let nsError = error as? NSError {
                    print("[MLXBridge] Error domain: \(nsError.domain), code: \(nsError.code)")
                    print("[MLXBridge] Error userInfo: \(nsError.userInfo)")
                }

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

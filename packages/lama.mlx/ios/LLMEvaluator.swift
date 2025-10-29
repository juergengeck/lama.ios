/**
 * LLMEvaluator - MLX Framework wrapper for LLM inference
 *
 * Based on Apple's MLX framework examples, adapted for React Native integration.
 * Supports streaming and non-streaming generation with multiple model configurations.
 */

import Foundation
import MLX
import MLXLLM
import MLXLMCommon
import MLXRandom

/**
 * Model configuration
 */
struct ModelConfig {
    let id: String
    let name: String
    let configuration: ModelConfiguration
    let size: Int
    let description: String
}

/**
 * LLMEvaluator - Main class for MLX-powered LLM inference
 */
class LLMEvaluator: ObservableObject {

    // Published state (must be accessed on main actor)
    @MainActor @Published var output: String = ""
    @MainActor @Published var running: Bool = false

    // Model configuration
    private var modelConfig: ModelConfiguration
    private var modelContainer: ModelContainer?
    private var lastLoadedModelPath: String?

    // Available models registry
    static let availableModels: [ModelConfig] = [
        ModelConfig(
            id: "llama-3.2-3b",
            name: "LLaMA 3.2 3B",
            configuration: ModelConfiguration(
                id: "mlx-community/Llama-3.2-3B-Instruct-4bit",
                defaultPrompt: "You are a helpful AI assistant."
            ),
            size: 2_100_000_000,
            description: "4-bit quantized LLaMA 3.2 - Recommended for most use cases"
        )
    ]

    // MARK: - Initialization

    init(modelId: String = "llama-3.2-3b") {
        // Check if modelId is a local file path
        if modelId.hasPrefix("/") || modelId.hasPrefix("file://") {
            // Local path - create custom configuration
            let cleanPath = modelId.hasPrefix("file://")
                ? String(modelId.dropFirst(7))
                : modelId

            print("[LLMEvaluator] Using local model path: \(cleanPath)")

            // Create configuration for local model
            self.modelConfig = ModelConfiguration(
                id: cleanPath,
                defaultPrompt: "You are a helpful assistant."
            )
        } else {
            // Hugging Face ID - check registry
            if let modelConfig = Self.availableModels.first(where: { $0.id == modelId }) {
                print("[LLMEvaluator] Using registered model: \(modelId)")
                self.modelConfig = modelConfig.configuration
            } else {
                print("[LLMEvaluator] Model not found: \(modelId), using default")
                self.modelConfig = ModelConfiguration(
                    id: "mlx-community/Llama-3.2-3B-Instruct-4bit",
                    defaultPrompt: "You are a helpful AI assistant."
                )
            }
        }
    }

    // MARK: - Model Loading

    /**
     * Load the model if not already loaded
     */
    func loadModel(
        progressHandler: ((Progress) -> Void)? = nil
    ) async throws {
        guard modelContainer == nil else {
            print("[LLMEvaluator] Model already loaded")
            return
        }

        print("[LLMEvaluator] Loading model...")

        // Check if running on simulator
        #if targetEnvironment(simulator)
        throw NSError(
            domain: "LLMEvaluator",
            code: 4,
            userInfo: [NSLocalizedDescriptionKey: "MLX is not supported on iOS Simulator. Please run on a physical device."]
        )
        #else

        // Set GPU cache limit (20 MB)
        MLX.GPU.set(cacheLimit: 20 * 1024 * 1024)

        // Load model container
        modelContainer = try await LLMModelFactory.shared.loadContainer(
            configuration: modelConfig
        ) { progress in
            let percentage = Int(progress.fractionCompleted * 100)
            print("[LLMEvaluator] Model download progress: \(percentage)%")
            progressHandler?(progress)
        }

        // Store the model path for later retrieval
        lastLoadedModelPath = getModelCachePath()

        print("[LLMEvaluator] Model loaded successfully")
        if let path = lastLoadedModelPath {
            print("[LLMEvaluator] Model cached at: \(path)")
        }

        #endif
    }

    // MARK: - Generation

    /**
     * Generate response from messages (non-streaming)
     */
    func generate(
        messages: [[String: String]],
        temperature: Double = 0.7,
        maxTokens: Int = 1000
    ) async throws -> String {
        // Check running state on main actor
        let isRunning = await MainActor.run { running }
        guard !isRunning else {
            throw NSError(
                domain: "LLMEvaluator",
                code: 2,
                userInfo: [NSLocalizedDescriptionKey: "Generation already in progress"]
            )
        }

        await MainActor.run { running = true }
        defer { Task { @MainActor in running = false } }

        // Ensure model is loaded (this can run off main thread now)
        try await loadModel()

        guard let container = modelContainer else {
            throw NSError(
                domain: "LLMEvaluator",
                code: 3,
                userInfo: [NSLocalizedDescriptionKey: "Model container not available"]
            )
        }

        // Generate (heavy I/O work runs off main thread)
        let parameters = GenerateParameters(
            temperature: Float(temperature),
            topP: 0.9
        )

        let result = try await container.perform { context in
            // Prepare input
            let input = try await context.processor.prepare(
                input: .init(messages: messages)
            )

            // Generate tokens
            return try MLXLMCommon.generate(
                input: input,
                parameters: parameters,
                context: context
            ) { tokens in
                // Check token limit
                return tokens.count >= maxTokens ? .stop : .more
            }
        }

        // Update output on main actor
        await MainActor.run { output = result.output }
        return result.output
    }

    /**
     * Generate response with streaming support
     */
    func generateStreaming(
        messages: [[String: String]],
        temperature: Double = 0.7,
        maxTokens: Int = 1000,
        onChunk: @escaping (String, String) -> Void,
        onComplete: @escaping (String) -> Void
    ) async throws {
        // Check running state on main actor
        let isRunning = await MainActor.run { running }
        guard !isRunning else {
            throw NSError(
                domain: "LLMEvaluator",
                code: 2,
                userInfo: [NSLocalizedDescriptionKey: "Generation already in progress"]
            )
        }

        await MainActor.run { running = true }
        defer { Task { @MainActor in running = false } }

        // Ensure model is loaded (this can run off main thread now)
        try await loadModel()

        guard let container = modelContainer else {
            throw NSError(
                domain: "LLMEvaluator",
                code: 3,
                userInfo: [NSLocalizedDescriptionKey: "Model container not available"]
            )
        }

        // Generate with streaming (heavy I/O work runs off main thread)
        let parameters = GenerateParameters(
            temperature: Float(temperature),
            topP: 0.9
        )

        // Use actor-isolated state for thread-safe mutation
        actor StreamingState {
            var previousLength = 0

            func updateLength(_ newLength: Int) -> (previousLength: Int, chunk: String, partial: String) {
                let oldLength = previousLength
                previousLength = newLength
                return (oldLength, "", "")
            }
        }

        let streamingState = StreamingState()

        let result = try await container.perform { context in
            // Prepare input
            let input = try await context.processor.prepare(
                input: .init(messages: messages)
            )

            // Generate tokens with streaming callback
            return try MLXLMCommon.generate(
                input: input,
                parameters: parameters,
                context: context
            ) { tokens in
                // Decode partial response
                let partial = context.tokenizer.decode(tokens: tokens)

                // Extract new chunk using actor-isolated state
                Task {
                    let prevLength = await streamingState.previousLength
                    let chunk = String(partial.dropFirst(prevLength))
                    await streamingState.updateLength(partial.count)

                    // Send chunk update on main thread
                    await MainActor.run {
                        self.output = partial
                        onChunk(chunk, partial)
                    }
                }

                // Check token limit
                return tokens.count >= maxTokens ? .stop : .more
            }
        }

        // Send final complete response on main actor
        await MainActor.run {
            output = result.output
            onComplete(result.output)
        }
    }

    // MARK: - Model Path

    /**
     * Get the cache path where MLX stored the model
     * Returns the Documents directory path for the model
     */
    private func getModelCachePath() -> String? {
        // MLX uses HubApi which defaults to Documents directory
        // Model ID is used as the subdirectory name
        guard let documentsPath = FileManager.default.urls(
            for: .documentDirectory,
            in: .userDomainMask
        ).first else {
            return nil
        }

        // The model is stored under Documents/huggingface/modelId
        let modelPath = documentsPath
            .appendingPathComponent("huggingface")
            .appendingPathComponent(String(describing: modelConfig.id))
            .path

        return modelPath
    }

    /**
     * Get the path where the last loaded model is cached
     */
    func getLastLoadedModelPath() -> String? {
        return lastLoadedModelPath
    }

    // MARK: - Cleanup

    /**
     * Unload model to free memory
     */
    func unload() {
        print("[LLMEvaluator] Unloading model")
        modelContainer = nil
        Task { @MainActor in
            output = ""
        }
        lastLoadedModelPath = nil
    }
}

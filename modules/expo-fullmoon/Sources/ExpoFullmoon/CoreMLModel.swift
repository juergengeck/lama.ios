import CoreML
import Foundation

/// CoreML model wrapper for text generation
public class CoreMLModel {
    /// The Core ML model
    private let model: MLModel
    
    /// Model configuration
    private let config: ModelConfig
    
    /// Model configuration options
    public struct ModelConfig {
        /// Name of the input feature for the prompt
        let promptFeature: String
        /// Name of the input feature for max tokens
        let maxTokensFeature: String
        /// Name of the output feature for generated text
        let outputFeature: String
        
        public init(
            promptFeature: String = "prompt",
            maxTokensFeature: String = "maxTokens", 
            outputFeature: String = "text"
        ) {
            self.promptFeature = promptFeature
            self.maxTokensFeature = maxTokensFeature
            self.outputFeature = outputFeature
        }
    }
    
    /// Initialize model from Core ML model file
    /// - Parameters:
    ///   - url: URL to the Core ML model file
    ///   - config: Model configuration
    /// - Throws: Error if loading fails
    public init(url: URL, config: ModelConfig = ModelConfig()) throws {
        self.model = try MLModel(contentsOf: url)
        self.config = config
    }
    
    /// Generate text completion
    /// - Parameters:
    ///   - prompt: Input prompt
    ///   - maxTokens: Maximum number of tokens to generate
    /// - Returns: Generated completion
    /// - Throws: Error if generation fails
    public func generate(prompt: String, maxTokens: Int) throws -> String {
        // Create input dictionary for prediction
        let input = try MLDictionaryFeatureProvider(dictionary: [
            config.promptFeature: prompt,
            config.maxTokensFeature: maxTokens
        ])
        
        // Get prediction from model
        let output = try model.prediction(from: input)
        
        // Extract generated text from output
        guard let text = output.featureValue(for: config.outputFeature)?.stringValue else {
            throw ModelError.outputFeatureNotFound(config.outputFeature)
        }
        
        return text
    }
    
    /// Model-specific errors
    public enum ModelError: LocalizedError {
        case outputFeatureNotFound(String)
        
        public var errorDescription: String? {
            switch self {
            case .outputFeatureNotFound(let feature):
                return "Failed to get output feature: \(feature)"
            }
        }
    }
} 
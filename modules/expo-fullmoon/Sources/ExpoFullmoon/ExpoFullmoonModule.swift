import ExpoModulesCore
import CoreML
import NaturalLanguage
import EXConstants

public class ExpoFullmoonModule: Module {
    private var model: MLModel?
    private var isGenerating = false
    
    public static func requiresMainQueueSetup() -> Bool {
        return true
    }
    
    public func definition() -> ModuleDefinition {
        Name("ExpoFullmoon")
        
        Events("onToken", "onError", "onComplete")
        
        AsyncFunction("initialize") { (config: [String: Any], promise: Promise) in
            Task {
                do {
                    let modelPath = config["modelPath"] as! String
                    let modelURL = URL(fileURLWithPath: modelPath)
                    let compiledModelURL = try MLModel.compileModel(at: modelURL)
                    self.model = try MLModel(contentsOf: compiledModelURL)
                    promise.resolve(nil)
                } catch {
                    promise.reject("ERR_INIT_FAILED", error.localizedDescription)
                }
            }
        }
        
        AsyncFunction("generate") { (params: [String: Any], promise: Promise) in
            Task {
                do {
                    guard !self.isGenerating else {
                        throw NSError(domain: "ExpoFullmoon", code: -1, userInfo: [
                            NSLocalizedDescriptionKey: "Generation already in progress"
                        ])
                    }
                    
                    guard let model = self.model else {
                        throw NSError(domain: "ExpoFullmoon", code: -1, userInfo: [
                            NSLocalizedDescriptionKey: "Model not initialized"
                        ])
                    }
                    
                    self.isGenerating = true
                    
                    // Extract generation parameters
                    let input = params["input"] as! String
                    let maxTokens = params["maxTokens"] as? Int ?? 128
                    let temperature = Float(params["temperature"] as? Double ?? 0.8)
                    let stream = params["stream"] as? Bool ?? false
                    
                    let startTime = Date().timeIntervalSince1970
                    
                    // Create prediction input
                    let inputFeatures = try MLDictionaryFeatureProvider(dictionary: [
                        "input": input as NSString,
                        "maxTokens": maxTokens as NSNumber,
                        "temperature": temperature as NSNumber
                    ])
                    
                    // Make prediction
                    let prediction = try model.prediction(from: inputFeatures)
                    
                    // Extract output text
                    guard let output = prediction.featureValue(for: "output")?.stringValue else {
                        throw NSError(domain: "ExpoFullmoon", code: -1, userInfo: [
                            NSLocalizedDescriptionKey: "Failed to get output from model"
                        ])
                    }
                    
                    let endTime = Date().timeIntervalSince1970
                    
                    // Send completion event
                    if stream {
                        self.sendEvent("onComplete", [
                            "text": output
                        ])
                    }
                    
                    promise.resolve([
                        "text": output,
                        "tokens": output.split(separator: " ").count, // Approximate
                        "timings": [
                            "start": startTime,
                            "end": endTime,
                            "elapsed": endTime - startTime,
                            "tokensPerSecond": Double(output.split(separator: " ").count) / (endTime - startTime)
                        ]
                    ])
                    
                    self.isGenerating = false
                } catch {
                    self.isGenerating = false
                    self.sendEvent("onError", [
                        "error": error.localizedDescription
                    ])
                    promise.reject("ERR_GENERATION_FAILED", error.localizedDescription)
                }
            }
        }
        
        AsyncFunction("tokenize") { (text: String, promise: Promise) in
            Task {
                let tokenizer = NLTokenizer(unit: .word)
                tokenizer.string = text
                let tokens = tokenizer.tokens(for: text.startIndex..<text.endIndex)
                    .map { String(text[$0]) }
                promise.resolve(tokens)
            }
        }
        
        AsyncFunction("detokenize") { (tokens: [String], promise: Promise) in
            Task {
                let text = tokens.joined(separator: " ")
                promise.resolve(text)
            }
        }
        
        Function("stopGeneration") {
            self.isGenerating = false
        }
        
        Function("cleanup") {
            self.model = nil
        }
        
        Function("purgeCache") {
            // No-op for CoreML
        }
        
        Function("checkMetalSupport") { () -> Bool in
            return true // CoreML handles Metal support internally
        }
    }
} 
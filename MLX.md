Mlx

Implement Local LLM's on iOS with MLX  
Adrián Ramírez  
Adrián Ramírez

Follow  
3 min read  
·  
May 12, 2025

Apple’s new MLX framework allows you to run large language models (LLMs) directly on your iPhone or iPad. In this guide, I’ll show you how to integrate an LLM into your SwiftUI app — without needing internet access.

What is LLMEval?  
LLMEval is a reference project built by Apple that demonstrates how to run modern LLMs—like LLaMA 3, Qwen2.5, or Phi-2—locally using the MLX framework. The goal? Complete privacy, zero server dependency, and seamless integration into your iOS apps.

Why Run AI Locally?  
Privacy-first: No need to send data to remote servers.  
Low latency: Instant response, no network delays.  
Offline capable: Works without Wi-Fi or cellular.  
Fully customizable: You define how the model behaves with prompts.  
How It Works  
The user enters a prompt.  
A Swift class (we’ll call it LLMEvaluator) loads the model.  
MLX tokenizes and processes the prompt.  
The model generates a response, one token at a time.  
Your app displays the output in real-time.  
Step-by-Step Integration  
Step 1: Add Dependencies  
Add the following packages to your Package.swift:

.package(url: "https://github.com/ml-explore/mlx-swift", branch: "main"),  
.package(url: "https://github.com/ml-explore/mlx-swift-examples", branch: "main")  
Then import:

.product(name: "MLX", package: "mlx-swift"),  
.product(name: "MLXLLM", package: "mlx-swift-examples"),  
.product(name: "MLXLMCommon", package: "mlx-swift-examples"),  
.product(name: "Tokenizers", package: "mlx-swift-examples")  
Step 2: The Swift Class That Runs It All  
1\. Import Required Libraries

import MLX  
import MLXLLM  
import MLXLMCommon  
import MLXRandom  
import Foundation  
2\. Define the Class and Properties

@MainActor  
class LLMEvaluator: ObservableObject {  
    @Published var output \= ""  
    @Published var running \= false

    private let modelConfig \= ModelRegistry.llama3\_2\_3B\_4bit  
    private let parameters \= GenerateParameters(temperature: 0.7)  
    private var modelContainer: ModelContainer? \= nil  
3\. Load the Model if Needed

    func loadModel() async throws {  
        guard modelContainer \== nil else { return }

        MLX.GPU.set(cacheLimit: 20 \* 1024 \* 1024\)

        modelContainer \= try await LLMModelFactory.shared.loadContainer(  
            configuration: modelConfig  
        ) { progress in  
            print("Downloading model: \\(Int(progress.fractionCompleted \* 100))%")  
        }  
    }  
4\. Generate Text from a Prompt

    func generate(prompt: String, systemPrompt: String \= "You are a helpful assistant.") async {  
        guard \!running else { return }  
        running \= true  
        output \= "Generating..."

        do {  
            try await loadModel()

            let result \= try await modelContainer\!.perform { context in  
                let input \= try await context.processor.prepare(  
                    input: .init(messages: \[  
                        \["role": "system", "content": systemPrompt\],  
                        \["role": "user", "content": prompt\]  
                    \])  
                )

                return try MLXLMCommon.generate(  
                    input: input,  
                    parameters: parameters,  
                    context: context  
                ) { tokens in  
                    let partial \= context.tokenizer.decode(tokens: tokens)  
                    Task { @MainActor in self.output \= partial }  
                    return tokens.count \>= 1000 ? .stop : .more  
                }  
            }

            output \= result.output  
        } catch {  
            output \= "Error: \\(error.localizedDescription)"  
        }

        running \= false  
    }  
}  
Step 3: Use It in Your SwiftUI View  
@StateObject var evaluator \= LLMEvaluator()

VStack {  
    TextField("Ask something...", text: $userPrompt)  
        .textFieldStyle(RoundedBorderTextFieldStyle())  
        .padding()

    Button("Generate") {  
        Task {  
            await evaluator.generate(prompt: userPrompt)  
        }  
    }

    ScrollView {  
        Text(evaluator.output)  
            .padding()  
    }  
}  
Real-World Use Cases  
Journaling & Memory Apps: Transform daily reflections or answers into emotional short stories.  
Language Learning Tools: Simplify or enrich user-written sentences to match different skill levels.  
Creative Writing Assistants: Generate story ideas, dialogue, poetry, or writing prompts.  
Educational Platforms: Generate custom explanations or engaging learning content based on user input.  
Offline Virtual Assistants: Answer user questions or perform tasks without needing an internet connection.  
Resources  
GitHub: mlx-swift-examples  
Docs: MLX Framework  
Supported models: Phi-2, Qwen2.5, LLaMA 3, Gemma (via HuggingFace)  
Conclusion  
With MLX and LLMEval, Apple has made it surprisingly easy to run powerful AI models right on your iOS devices. Whether you’re building a journal, a writing assistant, or a creative generator, you now have full control — completely offline.

No API keys. No server costs. No user data sent anywhere.

Just pure on-device AI.

AI  
Swift  
IOS  
Llm  

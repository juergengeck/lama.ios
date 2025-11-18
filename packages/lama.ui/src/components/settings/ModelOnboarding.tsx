/**
 * ModelOnboarding - Platform-agnostic Model Selection UI for First-Time Setup
 *
 * Provides single-select model selection for:
 * - Local Ollama models (single-select)
 * - Cloud API models (single-select with API key input)
 * - Downloadable models (Electron only)
 *
 * For multi-model management in Settings, use ModelManager component.
 * Uses dependency injection pattern - operations passed via props.
 */

import { useState, useEffect } from 'react'
import { Button } from '../ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card'
import { Progress } from '../ui/progress'
import { Input } from '../ui/input'
import { Label } from '../ui/label'
import {
  Download,
  Cpu,
  Zap,
  Loader2,
  Server,
  AlertTriangle,
  Key,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Eye,
  EyeOff
} from 'lucide-react'
import { OllamaCorsHelp } from './OllamaCorsHelp'
import type {
  ModelOption,
  OllamaModelInfo,
  DownloadProgress,
  LLMConfigOperations,
  AIOperations
} from '@lama/ui-core/types/llm'

export interface ModelOnboardingProps {
  /** LLM configuration operations (typically lama.core LLMConfigPlan instance) */
  llmConfig: LLMConfigOperations

  /** AI operations (typically lama.core AIPlan instance) */
  aiPlan: AIOperations

  /** Available model options (cloud/API models) */
  modelOptions: ModelOption[]

  /** Callback when setup is complete */
  onComplete: () => void

  /** Optional: Allow skipping model selection */
  allowSkip?: boolean

  /** Optional: Initial Ollama server URL */
  initialOllamaUrl?: string

  /** Optional: Custom title */
  title?: string

  /** Optional: Custom description */
  description?: string

  /** Optional: Logo (URL string or React element) - platform-specific */
  logo?: React.ReactNode | string

  /** Optional: Download operations (Electron only) */
  downloads?: {
    downloadModel: (params: {
      modelId: string
      repoId: string
      onProgress?: (progress: DownloadProgress) => void
    }) => Promise<void>
    cancelDownload: (modelId: string) => Promise<void>
    checkModelExists: (modelId: string) => Promise<boolean>
  }
}

export function ModelOnboarding({
  llmConfig,
  modelOptions,
  onComplete,
  allowSkip = false,
  initialOllamaUrl = 'http://localhost:11434',
  description = "Let's set up your AI assistant. Choose a model to get started.",
  logo,
  downloads
}: ModelOnboardingProps) {
  // Ollama state
  const [ollamaServerUrl, setOllamaServerUrl] = useState(initialOllamaUrl)
  const [ollamaAvailable, setOllamaAvailable] = useState(false)
  const [loadingOllama, setLoadingOllama] = useState(false)
  const [ollamaModels, setOllamaModels] = useState<OllamaModelInfo[]>([])
  const [selectedOllamaModel, setSelectedOllamaModel] = useState<string | null>(null)
  const [showOllamaConfig, setShowOllamaConfig] = useState(false)
  const [showOllamaConsent, setShowOllamaConsent] = useState(false)
  const [ollamaError, setOllamaError] = useState<{ message: string; errorCode?: string; needsSetup?: boolean } | null>(null)

  // LM Studio state
  const [lmstudioServerUrl, setLmstudioServerUrl] = useState('http://localhost:1234')
  const [lmstudioAvailable, setLmstudioAvailable] = useState(false)
  const [loadingLMStudio, setLoadingLMStudio] = useState(false)
  const [lmstudioModels, setLmstudioModels] = useState<OllamaModelInfo[]>([])
  const [selectedLMStudioModel, setSelectedLMStudioModel] = useState<string | null>(null)
  const [showLMStudioConfig, setShowLMStudioConfig] = useState(false)
  const [showLMStudioConsent, setShowLMStudioConsent] = useState(false)
  const [_lmstudioError, setLMStudioError] = useState<{ message: string; errorCode?: string } | null>(null)

  // API model state
  const [selectedModel, setSelectedModel] = useState<string | null>(null)
  const [selectedApiModel, setSelectedApiModel] = useState<ModelOption | null>(null)
  const [showApiKeyInput, setShowApiKeyInput] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [showApiKey, setShowApiKey] = useState(false)

  // Download state (optional - Electron only)
  const [isDownloading, setIsDownloading] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState(0)
  const [downloadStatus, setDownloadStatus] = useState<DownloadProgress | null>(null)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  // Loading state
  const [loadingModels, setLoadingModels] = useState<Set<string>>(new Set())
  const [modelLoadProgress, setModelLoadProgress] = useState<Map<string, number>>(new Map())

  useEffect(() => {
    checkOllamaAvailability()
    checkLMStudioAvailability()
  }, [])

  const checkOllamaAvailability = async () => {
    setLoadingOllama(true)
    setOllamaError(null) // Clear previous errors
    try {
      // Use testConnectionAndDiscoverModels to ensure UI shows models registered with LLMManager
      // This prevents race conditions where UI and backend see different model lists
      const result = await llmConfig.testConnectionAndDiscoverModels({
        server: ollamaServerUrl,
        serviceName: 'Ollama'
      })
      setOllamaAvailable(result.success)

      if (result.success && result.models) {
        // Models are now from LLMManager (source of truth), not raw Ollama API
        setOllamaModels(
          result.models.map((m: any) => ({
            name: m.name,
            size: m.sizeBytes || 0,
            digest: '', // Not needed from LLMManager
            modified_at: '', // Not needed from LLMManager
            details: {} // Not needed from LLMManager
          }))
        )
        setOllamaError(null) // Clear errors on success
      } else if (!result.success) {
        // Store error details for display
        setOllamaError({
          message: result.error || 'Connection failed',
          errorCode: (result as any).errorCode,
          needsSetup: (result as any).needsSetup
        })
      }
    } catch (error) {
      console.log('[ModelOnboarding] Ollama not available:', error)
      setOllamaAvailable(false)
      setOllamaError({
        message: error instanceof Error ? error.message : 'Connection failed'
      })
    } finally {
      setLoadingOllama(false)
    }
  }

  const checkLMStudioAvailability = async () => {
    setLoadingLMStudio(true)
    setLMStudioError(null)
    try {
      // Use testConnectionAndDiscoverModels to ensure UI shows models registered with LLMManager
      const result = await llmConfig.testConnectionAndDiscoverModels({
        server: lmstudioServerUrl,
        serviceName: 'LM Studio'
      })
      setLmstudioAvailable(result.success)

      if (result.success && result.models) {
        // Models are now from LLMManager (source of truth), not raw API
        setLmstudioModels(
          result.models.map((m: any) => ({
            name: m.name,
            size: m.sizeBytes || 0,
            digest: '', // Not needed from LLMManager
            modified_at: '', // Not needed from LLMManager
            details: {} // Not needed from LLMManager
          }))
        )
        setLMStudioError(null)
      } else if (!result.success) {
        setLMStudioError({
          message: result.error || 'Connection failed',
          errorCode: (result as any).errorCode
        })
      }
    } catch (error) {
      console.log('[ModelOnboarding] LM Studio not available:', error)
      setLmstudioAvailable(false)
      setLMStudioError({
        message: error instanceof Error ? error.message : 'Connection failed'
      })
    } finally {
      setLoadingLMStudio(false)
    }
  }

  const handleOllamaModelSelect = (modelName: string) => {
    setSelectedOllamaModel(modelName)
    setSelectedModel(`ollama:${modelName}`)
    setShowOllamaConsent(true)
  }

  const handleLMStudioModelSelect = (modelName: string) => {
    setSelectedLMStudioModel(modelName)
    setSelectedModel(`lmstudio:${modelName}`)
    setShowLMStudioConsent(true)
  }

  const handleModelSelect = async (modelId: string) => {
    // Check if it's an Ollama model
    if (modelId.startsWith('ollama:')) {
      setSelectedModel(modelId)
      setShowOllamaConsent(true)
      return
    }

    // Check if it's an LM Studio model
    if (modelId.startsWith('lmstudio:')) {
      setSelectedModel(modelId)
      setShowLMStudioConsent(true)
      return
    }

    const model = modelOptions.find(m => m.id === modelId)
    if (!model) return

    setSelectedModel(modelId)

    // Check if model requires API key
    if (model.apiKey) {
      setSelectedApiModel(model)
      setShowApiKeyInput(true)
      return
    }

    // Check if model requires download (Electron only)
    if (model.requiresDownload && downloads) {
      const exists = await downloads.checkModelExists(modelId)

      if (exists) {
        handleModelReady(modelId, model.name)
        return
      }

      // Start download
      setIsDownloading(true)
      setDownloadError(null)
      setDownloadStatus(null)

      try {
        await downloads.downloadModel({
          modelId,
          repoId: model.id, // Assuming id is the repo ID
          onProgress: (progress) => {
            setDownloadProgress(progress.percentage)
            setDownloadStatus(progress)
          }
        })

        handleDownloadComplete(modelId, model.name)
      } catch (error) {
        setDownloadError(error instanceof Error ? error.message : 'Download failed')
        setIsDownloading(false)
        setDownloadProgress(0)
        setDownloadStatus(null)
      }
    } else {
      // Direct model ready (no download needed)
      handleModelReady(modelId, model.name)
    }
  }

  const handleDownloadComplete = async (modelId: string, modelName: string) => {
    setIsDownloading(false)
    await handleModelReady(modelId, modelName)
  }

  const handleOllamaConsent = async (accepted: boolean) => {
    setShowOllamaConsent(false)

    if (!accepted || !selectedModel) {
      setSelectedModel(null)
      return
    }

    // Load the Ollama model
    const modelName = selectedModel.replace('ollama:', '')
    const ollamaModel = ollamaModels.find(m => m.name === modelName)
    if (ollamaModel) {
      await handleModelReady(selectedModel, ollamaModel.name)
    }
  }

  const handleLMStudioConsent = async (accepted: boolean) => {
    setShowLMStudioConsent(false)

    if (!accepted || !selectedModel) {
      setSelectedModel(null)
      return
    }

    // Load the LM Studio model
    const modelName = selectedModel.replace('lmstudio:', '')
    const lmstudioModel = lmstudioModels.find(m => m.name === modelName)
    if (lmstudioModel) {
      await handleModelReady(selectedModel, lmstudioModel.name)
    }
  }

  const handleApiKeyConfirm = async () => {
    if (!apiKey.trim()) {
      alert('Please enter an API key')
      return
    }

    if (!selectedApiModel) {
      return
    }

    // CRITICAL: Set loading state FIRST to prevent UI from showing model selection again
    // This ensures the loading UI is visible before we hide the API key input
    setLoadingModels(prev => new Set(prev).add(selectedApiModel.id))
    setModelLoadProgress(prev => new Map(prev).set(selectedApiModel.id, 0))

    // Now hide the API key input - loading UI will show instead of model selection
    setShowApiKeyInput(false)

    // Save the API key and set the model as active
    await handleModelReady(selectedApiModel.id, selectedApiModel.name, true, apiKey.trim())
  }

  const handleApiKeyCancel = () => {
    setShowApiKeyInput(false)
    setSelectedApiModel(null)
    setSelectedModel(null)
    setApiKey('')
  }

  const handleModelReady = async (
    modelId: string,
    _modelName: string,
    shouldComplete: boolean = true,
    apiKeyValue?: string
  ) => {
    // Strip 'ollama:' or 'lmstudio:' prefix if present - backend expects just the model name
    const actualModelName = modelId.startsWith('ollama:')
      ? modelId.replace('ollama:', '')
      : modelId.startsWith('lmstudio:')
      ? modelId.replace('lmstudio:', '')
      : modelId

    console.log('[ModelOnboarding] handleModelReady called:', {
      modelId,
      actualModelName,
      hasApiKey: !!apiKeyValue,
      shouldComplete
    })

    // Track loading progress
    setLoadingModels(prev => new Set(prev).add(modelId))
    setModelLoadProgress(prev => new Map(prev).set(modelId, 0))

    // Simulate progress for UI
    setModelLoadProgress(prev => new Map(prev).set(modelId, 50))

    let modelSetSuccessfully = false
    let errorMessage: string | null = null

    try {
      // Determine server based on model provider
      let server: string | undefined
      if (modelId.startsWith('ollama:')) {
        server = ollamaServerUrl
      } else if (modelId.startsWith('lmstudio:')) {
        server = lmstudioServerUrl
      }

      // Create LLM configuration using setConfig
      console.log('[ModelOnboarding] Calling setConfig with:', {
        modelType: apiKeyValue ? 'remote' : 'local',
        modelName: actualModelName,
        setAsActive: true,
        hasApiKey: !!apiKeyValue,
        server
      })

      const result = await llmConfig.setConfig({
        modelType: apiKeyValue ? 'remote' : 'local',
        modelName: actualModelName,
        setAsActive: true,
        authToken: apiKeyValue, // Pass API key as authToken to setConfig
        server // Pass server for local Ollama/LM Studio models
      })

      console.log('[ModelOnboarding] setConfig result:', result)

      if (result.success) {
        modelSetSuccessfully = true
      } else {
        errorMessage = `Failed to configure model: ${result.error || 'Unknown error'}`
        console.error('[ModelOnboarding] setConfig failed:', result)
      }
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : 'Unknown error'
      console.error('[ModelOnboarding] Error setting model:', error)
    }

    // Complete loading
    setModelLoadProgress(prev => new Map(prev).set(modelId, 100))

    // Wait for loading animation to complete before calling handleComplete
    setTimeout(() => {
      setLoadingModels(prev => {
        const next = new Set(prev)
        next.delete(modelId)

        // If this was the last loading model and we should complete, do so
        if (next.size === 0 && shouldComplete) {
          if (modelSetSuccessfully) {
            console.log('[ModelOnboarding] Model setup successful, calling onComplete()')
            setTimeout(() => {
              onComplete()
            }, 500)
          } else {
            console.error('[ModelOnboarding] Model setup failed, showing error:', errorMessage)
            // Show error to user
            alert(`Failed to configure model: ${errorMessage || 'Please try again'}`)
          }
        }

        return next
      })
      setModelLoadProgress(prev => {
        const next = new Map(prev)
        next.delete(modelId)
        return next
      })
    }, 1500)
  }

  const skipSetup = () => {
    onComplete()
  }

  // Format bytes for display
  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`
  }

  // Format time for display
  const formatTime = (ms: number): string => {
    if (ms < 1000) return '< 1s'
    const seconds = Math.floor(ms / 1000)
    if (seconds < 60) return `${seconds}s`
    const minutes = Math.floor(seconds / 60)
    const remainingSeconds = seconds % 60
    return `${minutes}m ${remainingSeconds}s`
  }

  return (
    <div className="min-h-screen bg-background p-8 overflow-y-auto">
      <div className="max-w-4xl w-full mx-auto">
        {/* Skip button - upper right */}
        {allowSkip && (
          <div className="flex justify-end mb-4">
            <Button variant="outline" onClick={skipSetup}>
              Skip for now
            </Button>
          </div>
        )}

        <div className="mb-8">
          <div className="max-w-fit mx-auto mb-4">
            <div className="flex items-center gap-3 mb-4">
              <h1 className="text-4xl font-bold whitespace-nowrap">Welcome to</h1>
              <div className="flex items-center">
                {logo ? (
                  typeof logo === 'string' ? (
                    <img
                      src={logo}
                      alt="Logo"
                      className="h-12 w-12 dark:invert"
                    />
                  ) : (
                    logo
                  )
                ) : (
                  <h1 className="text-4xl font-bold bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent">
                    LAMA
                  </h1>
                )}
              </div>
            </div>
            <p className="text-xl text-muted-foreground">{description}</p>
          </div>
        </div>

        {/* API Key Input Dialog */}
        {showApiKeyInput && selectedApiModel && (
          <Card className="max-w-2xl mx-auto">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Key className="h-5 w-5 text-blue-500" />
                <span>Enter API Key for {selectedApiModel.name}</span>
              </CardTitle>
              <CardDescription>
                This cloud API model requires authentication and shares data with {selectedApiModel.provider}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 p-4 rounded-lg space-y-2">
                <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">Privacy & Data Sharing:</p>
                <ul className="text-sm text-amber-900 dark:text-amber-100 space-y-1 ml-4 list-disc">
                  <li>Your conversations will be sent to {selectedApiModel.provider}'s servers</li>
                  <li>Data is processed according to {selectedApiModel.provider}'s privacy policy</li>
                  <li>Your messages are not stored locally - they're sent to the cloud</li>
                  <li>You'll be charged by {selectedApiModel.provider} based on API usage</li>
                </ul>
              </div>

              <div className="space-y-2">
                <Label htmlFor="api-key">API Key</Label>
                <div className="relative">
                  <Input
                    id="api-key"
                    type={showApiKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={`Enter your ${selectedApiModel.provider} API key...`}
                    className="font-mono pr-10 w-full max-w-full overflow-hidden text-ellipsis"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleApiKeyConfirm()
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                    aria-label={showApiKey ? "Hide API key" : "Show API key"}
                  >
                    {showApiKey ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={handleApiKeyCancel}>
                  Cancel
                </Button>
                <Button onClick={handleApiKeyConfirm} disabled={!apiKey.trim()}>
                  Continue with {selectedApiModel.name}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Ollama Consent Dialog */}
        {showOllamaConsent && selectedOllamaModel && (
          <Card className="max-w-2xl mx-auto">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Server className="h-5 w-5 text-green-500" />
                <span>Use {selectedOllamaModel}?</span>
              </CardTitle>
              <CardDescription>You're about to use a locally running Ollama model</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 p-4 rounded-lg space-y-2">
                <p className="text-sm font-semibold text-green-900 dark:text-green-100">Privacy Benefits:</p>
                <ul className="text-sm text-green-900 dark:text-green-100 space-y-1 ml-4 list-disc">
                  <li>The model runs entirely on your local machine via Ollama</li>
                  <li>Your conversations never leave your device</li>
                  <li>No data is sent to external servers</li>
                  <li>Complete privacy and data sovereignty</li>
                </ul>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => handleOllamaConsent(false)}>
                  Cancel
                </Button>
                <Button onClick={() => handleOllamaConsent(true)}>Continue with {selectedOllamaModel}</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* LM Studio Consent Dialog */}
        {showLMStudioConsent && selectedLMStudioModel && (
          <Card className="max-w-2xl mx-auto">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Server className="h-5 w-5 text-purple-500" />
                <span>Use {selectedLMStudioModel}?</span>
              </CardTitle>
              <CardDescription>You're about to use a locally running LM Studio model</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 p-4 rounded-lg space-y-2">
                <p className="text-sm font-semibold text-green-900 dark:text-green-100">Privacy Benefits:</p>
                <ul className="text-sm text-green-900 dark:text-green-100 space-y-1 ml-4 list-disc">
                  <li>The model runs entirely on your local machine via LM Studio</li>
                  <li>Your conversations never leave your device</li>
                  <li>No data is sent to external servers</li>
                  <li>Complete privacy and data sovereignty</li>
                </ul>
              </div>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" onClick={() => handleLMStudioConsent(false)}>
                  Cancel
                </Button>
                <Button onClick={() => handleLMStudioConsent(true)}>Continue with {selectedLMStudioModel}</Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Download Progress */}
        {isDownloading && downloadStatus && (
          <Card className="max-w-2xl mx-auto">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2">
                <Download className="h-5 w-5 text-blue-500 animate-pulse" />
                <span>Downloading Model</span>
              </CardTitle>
              <CardDescription>
                {downloadStatus.modelId} - {formatBytes(downloadStatus.downloaded)} / {formatBytes(downloadStatus.total)}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Progress</span>
                  <span>{downloadProgress.toFixed(1)}%</span>
                </div>
                <Progress value={downloadProgress} className="h-3" />
              </div>
              {downloadStatus.speed && downloadStatus.estimatedTime && (
                <div className="text-sm text-muted-foreground space-y-1">
                  <p>Speed: {formatBytes(downloadStatus.speed)}/s</p>
                  <p>Estimated time: {formatTime(downloadStatus.estimatedTime)}</p>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Download Error */}
        {downloadError && (
          <Card className="max-w-2xl mx-auto border-red-500">
            <CardHeader>
              <CardTitle className="flex items-center space-x-2 text-red-600">
                <AlertTriangle className="h-5 w-5" />
                <span>Download Failed</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">{downloadError}</p>
              <Button className="mt-4" variant="outline" onClick={() => setDownloadError(null)}>
                Try Again
              </Button>
            </CardContent>
          </Card>
        )}

        {/* Main Model Selection UI */}
        {!showApiKeyInput && !showOllamaConsent && !showLMStudioConsent && !isDownloading && !downloadError && loadingModels.size === 0 && (
          <>
            {/* Section 1: Detected Local Models (TOP) */}
            {((ollamaAvailable && ollamaModels.length > 0) || (lmstudioAvailable && lmstudioModels.length > 0)) && (
              <div className="mb-8">
                <h2 className="text-xl font-semibold mb-4">Detected Local Models</h2>

                {/* Ollama Models */}
                {ollamaAvailable && ollamaModels.length > 0 && (
                  <div className="mb-6">
                    <div className="mb-4">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-6 rounded bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
                          <span className="text-xs font-bold text-blue-600 dark:text-blue-400">OL</span>
                        </div>
                        <h3 className="text-lg font-semibold">Ollama Models</h3>
                        <span className="text-sm text-muted-foreground">({ollamaModels.length} detected)</span>
                      </div>
                      <div className="mt-2 p-3 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                        <p className="text-sm text-green-900 dark:text-green-100">
                          <strong>Privacy:</strong> Ollama models run locally. Your conversations never leave your device.
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-4 md:grid-cols-3">
                      {ollamaModels.map((model) => (
                        <Card
                          key={model.name}
                          className={`cursor-pointer transition-all hover:shadow-lg ${
                            selectedOllamaModel === model.name ? 'ring-2 ring-primary' : ''
                          }`}
                          onClick={() => handleOllamaModelSelect(model.name)}
                        >
                          <CardHeader>
                            <CardTitle className="flex items-center justify-between">
                              <span className="text-base">{model.name}</span>
                              <Server className="h-5 w-5 text-blue-500" />
                            </CardTitle>
                            <CardDescription>{formatBytes(model.size)} • Ollama</CardDescription>
                          </CardHeader>
                          <CardContent>
                            {loadingModels.has(model.name) && (
                              <div className="mt-3">
                                <div className="flex items-center justify-between text-sm mb-2">
                                  <span>Loading model...</span>
                                  <span>{modelLoadProgress.get(model.name) || 0}%</span>
                                </div>
                                <Progress value={modelLoadProgress.get(model.name) || 0} className="h-2" />
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1 mt-2">
                              {loadingModels.has(model.name) ? (
                                <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded flex items-center gap-1">
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  Loading
                                </span>
                              ) : (
                                <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded">Ready</span>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}

                {/* LM Studio Models */}
                {lmstudioAvailable && lmstudioModels.length > 0 && (
                  <div className="mb-6">
                    <div className="mb-4">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-6 rounded bg-purple-100 dark:bg-purple-900 flex items-center justify-center">
                          <span className="text-xs font-bold text-purple-600 dark:text-purple-400">LM</span>
                        </div>
                        <h3 className="text-lg font-semibold">LM Studio Models</h3>
                        <span className="text-sm text-muted-foreground">({lmstudioModels.length} detected)</span>
                      </div>
                      <div className="mt-2 p-3 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                        <p className="text-sm text-green-900 dark:text-green-100">
                          <strong>Privacy:</strong> LM Studio models run locally. Your conversations never leave your device.
                        </p>
                      </div>
                    </div>
                    <div className="grid gap-4 md:grid-cols-3">
                      {lmstudioModels.map((model) => (
                        <Card
                          key={model.name}
                          className={`cursor-pointer transition-all hover:shadow-lg ${
                            selectedLMStudioModel === model.name ? 'ring-2 ring-primary' : ''
                          }`}
                          onClick={() => handleLMStudioModelSelect(model.name)}
                        >
                          <CardHeader>
                            <CardTitle className="flex items-center justify-between">
                              <span className="text-base">{model.name}</span>
                              <Server className="h-5 w-5 text-purple-500" />
                            </CardTitle>
                            <CardDescription>{formatBytes(model.size)} • LM Studio</CardDescription>
                          </CardHeader>
                          <CardContent>
                            {loadingModels.has(model.name) && (
                              <div className="mt-3">
                                <div className="flex items-center justify-between text-sm mb-2">
                                  <span>Loading model...</span>
                                  <span>{modelLoadProgress.get(model.name) || 0}%</span>
                                </div>
                                <Progress value={modelLoadProgress.get(model.name) || 0} className="h-2" />
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1 mt-2">
                              {loadingModels.has(model.name) ? (
                                <span className="text-xs bg-yellow-100 text-yellow-700 px-2 py-1 rounded flex items-center gap-1">
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                  Loading
                                </span>
                              ) : (
                                <span className="text-xs bg-green-100 text-green-700 px-2 py-1 rounded">Ready</span>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Section 2: Local Server Configuration */}
            <div className="mb-8">
              <h2 className="text-xl font-semibold mb-4">Local Server Configuration</h2>

              {/* Ollama Server Configuration */}
              <Card className="mb-4">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-8 rounded bg-blue-100 dark:bg-blue-900 flex items-center justify-center">
                        <span className="text-xs font-bold text-blue-600 dark:text-blue-400">OL</span>
                      </div>
                      <div>
                        <CardTitle className="text-base">Ollama Server</CardTitle>
                        <CardDescription className="text-xs">Open-source local LLM server</CardDescription>
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setShowOllamaConfig(!showOllamaConfig)}>
                      {showOllamaConfig ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </Button>
                  </div>
                </CardHeader>
                {showOllamaConfig && (
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="ollama-url">Server URL</Label>
                      <Input
                        id="ollama-url"
                        type="text"
                        value={ollamaServerUrl}
                        onChange={(e) => setOllamaServerUrl(e.target.value)}
                        placeholder="http://localhost:11434"
                        className="font-mono"
                      />
                      <p className="text-xs text-muted-foreground">
                        Install from <a href="https://ollama.ai" target="_blank" rel="noopener noreferrer" className="underline">ollama.ai</a> • Configure OLLAMA_ORIGINS for browser access
                      </p>
                    </div>

                    <Button onClick={checkOllamaAvailability} disabled={loadingOllama} size="sm">
                      {loadingOllama ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Checking...
                        </>
                      ) : (
                        <>
                          <RefreshCw className="h-4 w-4 mr-2" />
                          Test Connection
                        </>
                      )}
                    </Button>
                  </CardContent>
                )}
              </Card>

              {/* LM Studio Server Configuration */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-8 rounded bg-purple-100 dark:bg-purple-900 flex items-center justify-center">
                        <span className="text-xs font-bold text-purple-600 dark:text-purple-400">LM</span>
                      </div>
                      <div>
                        <CardTitle className="text-base">LM Studio</CardTitle>
                        <CardDescription className="text-xs">Desktop app for running local LLMs</CardDescription>
                      </div>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setShowLMStudioConfig(!showLMStudioConfig)}>
                      {showLMStudioConfig ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </Button>
                  </div>
                </CardHeader>
                {showLMStudioConfig && (
                  <CardContent className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="lmstudio-url">Server URL</Label>
                      <Input
                        id="lmstudio-url"
                        type="text"
                        value={lmstudioServerUrl}
                        onChange={(e) => setLmstudioServerUrl(e.target.value)}
                        placeholder="http://localhost:1234"
                        className="font-mono"
                      />
                      <p className="text-xs text-muted-foreground">
                        Download from <a href="https://lmstudio.ai" target="_blank" rel="noopener noreferrer" className="underline">lmstudio.ai</a> • Enable local server in settings
                      </p>
                    </div>

                    <Button onClick={checkLMStudioAvailability} disabled={loadingLMStudio} size="sm">
                      {loadingLMStudio ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          Checking...
                        </>
                      ) : (
                        <>
                          <RefreshCw className="h-4 w-4 mr-2" />
                          Test Connection
                        </>
                      )}
                    </Button>
                  </CardContent>
                )}
              </Card>
            </div>

            {/* CORS Error Help - Show if error indicates CORS issue */}
            {ollamaError && ollamaError.errorCode === 'CORS_ERROR' && ollamaError.needsSetup && (
              <div className="mb-8">
                <OllamaCorsHelp
                  onRetry={checkOllamaAvailability}
                  showRetry={true}
                />
              </div>
            )}

            {/* Generic Ollama Connection Error - Show if not CORS */}
            {ollamaError && ollamaError.errorCode !== 'CORS_ERROR' && !ollamaAvailable && (
              <div className="mb-8">
                <Card className="border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950">
                  <CardContent className="p-4">
                    <div className="flex items-start space-x-3">
                      <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5" />
                      <div>
                        <p className="font-medium text-amber-900 dark:text-amber-100">Ollama Connection Failed</p>
                        <p className="text-sm text-amber-700 dark:text-amber-300 mt-1">{ollamaError.message}</p>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={checkOllamaAvailability}
                          className="mt-3"
                        >
                          <RefreshCw className="h-3 w-3 mr-1" />
                          Try Again
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {/* Section 3: Cloud API Models */}
            <div className="mb-8">
              <div className="mb-4">
                <h2 className="text-xl font-semibold">Cloud API Models</h2>
                <div className="mt-2 p-3 bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800 rounded-lg">
                  <p className="text-sm text-amber-900 dark:text-amber-100">
                    <strong>Privacy Notice:</strong> These models send your conversations to external providers. Your data
                    will be processed on their servers according to their privacy policies.
                  </p>
                </div>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {modelOptions
                  .filter(m => m.apiKey)
                  .map(model => (
                    <Card
                      key={model.id}
                      className={`cursor-pointer transition-all hover:shadow-lg ${
                        selectedModel === model.id ? 'ring-2 ring-primary' : ''
                      }`}
                      onClick={() => handleModelSelect(model.id)}
                    >
                      <CardHeader>
                        <CardTitle className="flex items-center justify-between">
                          <span className="text-base">{model.name}</span>
                          <Zap className="h-5 w-5 text-blue-500" />
                        </CardTitle>
                        <CardDescription>{model.size} • Cloud API</CardDescription>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm text-muted-foreground">{model.description}</p>
                        <p className="text-xs text-amber-600 dark:text-amber-400 mt-2">
                          Requires API key • Data shared with {model.provider}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
              </div>
            </div>

            {/* Downloadable Models Section (Electron only) */}
            {downloads && (
              <div className="mb-8">
                <div className="mb-4">
                  <h2 className="text-xl font-semibold">Local Models (Privacy Focused)</h2>
                  <div className="mt-2 p-3 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                    <p className="text-sm text-green-900 dark:text-green-100">
                      <strong>Privacy Notice:</strong> These models run entirely on your computer. Your conversations never
                      leave your device.
                    </p>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  {modelOptions
                    .filter(m => m.requiresDownload)
                    .map(model => (
                      <Card
                        key={model.id}
                        className={`cursor-pointer transition-all hover:shadow-lg ${
                          selectedModel === model.id ? 'ring-2 ring-primary' : ''
                        }`}
                        onClick={() => handleModelSelect(model.id)}
                      >
                        <CardHeader>
                          <CardTitle className="flex items-center justify-between">
                            <span className="text-base">{model.name}</span>
                            <Cpu className="h-5 w-5 text-purple-500" />
                          </CardTitle>
                          <CardDescription>{model.size} • Download Required</CardDescription>
                        </CardHeader>
                        <CardContent>
                          <p className="text-sm text-muted-foreground">{model.description}</p>
                          <p className="text-xs text-green-600 dark:text-green-400 mt-2">
                            100% private • Runs locally
                          </p>
                        </CardContent>
                      </Card>
                    ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

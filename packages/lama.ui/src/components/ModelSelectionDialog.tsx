/**
 * ModelSelectionDialog - Select which AI model to use for a conversation
 *
 * Platform-agnostic component using dependency injection pattern.
 */

import { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog'
import { Button } from './ui/button'
import { Brain, Loader2, Check } from 'lucide-react'
import { Badge } from './ui/badge'

export interface LLMModel {
  id: string
  name: string
  displayName?: string
  provider: string
  description?: string
}

export interface ModelSelectionDialogProps {
  /** Whether dialog is open */
  open: boolean
  /** Callback when dialog close is requested */
  onOpenChange: (open: boolean) => void
  /** Current topic/conversation ID */
  topicId: string | null
  /** Current model ID for the topic */
  currentModelId?: string
  /** Function to get available models */
  getAvailableModels: () => Promise<LLMModel[]>
  /** Function to switch the topic's model */
  switchTopicModel: (topicId: string, modelId: string) => Promise<void>
}

export function ModelSelectionDialog({
  open,
  onOpenChange,
  topicId,
  currentModelId,
  getAvailableModels,
  switchTopicModel
}: ModelSelectionDialogProps) {
  const [models, setModels] = useState<LLMModel[]>([])
  const [loading, setLoading] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [selectedModelId, setSelectedModelId] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      loadModels()
      setSelectedModelId(currentModelId || null)
    }
  }, [open, currentModelId])

  const loadModels = async () => {
    setLoading(true)
    try {
      const availableModels = await getAvailableModels()
      setModels(availableModels)
    } catch (error) {
      console.error('[ModelSelectionDialog] Failed to load models:', error)
      setModels([])
    } finally {
      setLoading(false)
    }
  }

  const handleSwitch = async () => {
    if (!topicId || !selectedModelId || selectedModelId === currentModelId) {
      return
    }

    setSwitching(true)
    try {
      await switchTopicModel(topicId, selectedModelId)
      onOpenChange(false)
    } catch (error) {
      console.error('[ModelSelectionDialog] Failed to switch model:', error)
      alert('Failed to switch model: ' + (error as Error).message)
    } finally {
      setSwitching(false)
    }
  }

  const hasChanges = selectedModelId !== currentModelId

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Select LLM Model</DialogTitle>
          <DialogDescription>
            Choose which LLM model this conversation should use. The AI personality remains the same.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <span className="ml-2 text-sm text-muted-foreground">Loading models...</span>
            </div>
          ) : models.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <Brain className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p className="text-sm">No AI models available</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[400px] overflow-y-auto">
              {models.map((model) => {
                const isSelected = selectedModelId === model.id
                const isCurrent = currentModelId === model.id

                return (
                  <div
                    key={model.id}
                    onClick={() => setSelectedModelId(model.id)}
                    className={`
                      p-3 rounded-lg border cursor-pointer transition-all
                      ${isSelected
                        ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                        : 'border-border hover:border-primary/50 hover:bg-accent/50'
                      }
                    `}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-1">
                          <Brain className={`h-4 w-4 ${isSelected ? 'text-primary' : 'text-muted-foreground'}`} />
                          <span className="font-medium text-sm">
                            {model.displayName || model.name}
                          </span>
                          {isCurrent && (
                            <Badge variant="outline" className="text-xs">
                              Current
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 ml-6">
                          <Badge variant="secondary" className="text-xs">
                            {model.provider}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {model.id}
                          </span>
                        </div>
                        {model.description && (
                          <p className="text-xs text-muted-foreground mt-1 ml-6">
                            {model.description}
                          </p>
                        )}
                      </div>
                      {isSelected && (
                        <Check className="h-5 w-5 text-primary flex-shrink-0 ml-2" />
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={switching}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSwitch}
            disabled={!hasChanges || switching || !selectedModelId}
          >
            {switching ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Switching...
              </>
            ) : (
              'Switch Model'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

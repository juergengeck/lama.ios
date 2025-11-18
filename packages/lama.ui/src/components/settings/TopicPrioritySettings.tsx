/**
 * TopicPrioritySettings - Platform-agnostic AI Topic Priority Configuration UI
 *
 * Displays all AI topics with priority sliders for LLM queue management.
 * Uses dependency injection pattern - operations passed via props.
 */

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../ui/card'
import { Label } from '../ui/label'
import { Slider } from '../ui/slider'
import { Badge } from '../ui/badge'
import { Signal, RefreshCw, AlertCircle } from 'lucide-react'
import { Button } from '../ui/button'
import { Alert, AlertDescription } from '../ui/alert'

export interface TopicPriority {
  topicId: string
  priority: number
  displayName: string
}

export interface TopicPriorityOperations {
  /** Get all AI topics with their priorities */
  getAllTopicPriorities: () => Promise<TopicPriority[]>
  /** Set priority for a specific topic */
  setTopicPriority: (topicId: string, priority: number) => Promise<void>
}

export interface TopicPrioritySettingsProps {
  /** Topic priority operations (typically via IPC in Electron) */
  operations: TopicPriorityOperations
  /** Optional: Initial loading state */
  initialLoading?: boolean
  /** Optional: Custom empty state message */
  emptyMessage?: string
}

const PRIORITY_LABELS: Record<number, { label: string; color: string }> = {
  10: { label: 'Critical', color: 'text-red-500' },
  9: { label: 'Very High', color: 'text-red-400' },
  8: { label: 'High', color: 'text-orange-500' },
  7: { label: 'Medium-High', color: 'text-orange-400' },
  6: { label: 'Above Normal', color: 'text-yellow-500' },
  5: { label: 'Normal', color: 'text-yellow-400' },
  4: { label: 'Below Normal', color: 'text-blue-400' },
  3: { label: 'Low', color: 'text-blue-500' },
  2: { label: 'Very Low', color: 'text-gray-500' },
  1: { label: 'Minimal', color: 'text-gray-400' },
}

export function TopicPrioritySettings({
  operations,
  initialLoading = false,
  emptyMessage = 'No AI topics found. Create AI conversations to configure their priorities.'
}: TopicPrioritySettingsProps) {
  const [topics, setTopics] = useState<TopicPriority[]>([])
  const [loading, setLoading] = useState(initialLoading)
  const [localPriorities, setLocalPriorities] = useState<Record<string, number>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    loadTopics()
  }, [])

  const loadTopics = async () => {
    try {
      setLoading(true)
      setError(null)
      const topicPriorities = await operations.getAllTopicPriorities()
      setTopics(topicPriorities || [])

      // Initialize local state with current priorities
      const priorities: Record<string, number> = {}
      topicPriorities.forEach(t => {
        priorities[t.topicId] = t.priority
      })
      setLocalPriorities(priorities)
    } catch (err: any) {
      console.error('[TopicPrioritySettings] Failed to load topics:', err)
      setError(err.message || 'Failed to load topic priorities')
      setTopics([])
    } finally {
      setLoading(false)
    }
  }

  const handlePriorityChange = async (topicId: string, newPriority: number) => {
    // Update local state immediately for UI responsiveness
    setLocalPriorities(prev => ({
      ...prev,
      [topicId]: newPriority
    }))

    // Save to backend
    setSaving(topicId)
    try {
      await operations.setTopicPriority(topicId, newPriority)
      // Update the topic in the list
      setTopics(prev => prev.map(t =>
        t.topicId === topicId ? { ...t, priority: newPriority } : t
      ))
    } catch (err: any) {
      console.error('[TopicPrioritySettings] Failed to save priority:', err)
      setError(`Failed to save priority for ${topicId}`)
      // Revert local state on error
      setLocalPriorities(prev => ({
        ...prev,
        [topicId]: topics.find(t => t.topicId === topicId)?.priority || 5
      }))
    } finally {
      setSaving(null)
    }
  }

  const getPriorityLabel = (priority: number) => {
    return PRIORITY_LABELS[priority] || PRIORITY_LABELS[5]
  }

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Signal className="h-5 w-5" />
            AI Topic Priorities
          </CardTitle>
          <CardDescription>
            Configure processing priority for AI topics (higher priority = faster response)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center py-8">
            <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
            <span className="ml-2 text-muted-foreground">Loading topics...</span>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Signal className="h-5 w-5" />
              AI Topic Priorities
            </CardTitle>
            <CardDescription>
              Configure processing priority for AI topics (higher priority = faster response)
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={loadTopics}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {topics.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            {emptyMessage}
          </div>
        ) : (
          <div className="space-y-6">
            {topics.map(topic => {
              const currentPriority = localPriorities[topic.topicId] ?? topic.priority
              const priorityInfo = getPriorityLabel(currentPriority)
              const isSaving = saving === topic.topicId

              return (
                <div key={topic.topicId} className="space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Label className="font-medium">{topic.displayName}</Label>
                      {isSaving && (
                        <RefreshCw className="h-3 w-3 animate-spin text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className={priorityInfo.color}>
                        {currentPriority}
                      </Badge>
                      <span className={`text-sm ${priorityInfo.color}`}>
                        {priorityInfo.label}
                      </span>
                    </div>
                  </div>
                  <Slider
                    value={[currentPriority]}
                    min={1}
                    max={10}
                    step={1}
                    onValueChange={(values) => handlePriorityChange(topic.topicId, values[0])}
                    disabled={isSaving}
                    className="w-full"
                  />
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Low (1)</span>
                    <span>Normal (5)</span>
                    <span>High (10)</span>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="mt-6 pt-4 border-t text-sm text-muted-foreground">
          <p>
            <strong>Priority determines LLM request queue order:</strong>
          </p>
          <ul className="list-disc list-inside mt-2 space-y-1">
            <li>Higher priority topics get processed first when multiple requests are queued</li>
            <li>Default priority is 5 (Normal)</li>
            <li>Priority 10 (Critical) ensures immediate processing</li>
            <li>Priority 1 (Minimal) processes after all other topics</li>
          </ul>
        </div>
      </CardContent>
    </Card>
  )
}

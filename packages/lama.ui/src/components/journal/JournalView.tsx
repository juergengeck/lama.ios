/**
 * JournalView - Platform-agnostic unified journal component
 *
 * Displays all journal entries (conversations, memories, LLM calls, AI contacts, system events)
 * in a unified chronological feed using JournalPlan.getAllEntries().
 */

import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card'
import { BookOpen, Filter } from 'lucide-react'
import { ScrollArea } from '../ui/scroll-area'
import { JournalEntryCard } from './JournalEntryCard'
import { Button } from '../ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import type { JournalEntry, JournalPlan } from '@lama/core/plans/JournalPlan.js'

export interface JournalViewProps {
  /** Journal plan for accessing journal entries */
  journal: JournalPlan

  /** Callback when a journal entry is selected */
  onSelectEntry?: (entry: JournalEntry) => void

  /** Callback when viewing chain of trust for an entry */
  onViewChainOfTrust?: (entry: JournalEntry) => void

  /** Callback when viewing assembly for an entry */
  onViewAssembly?: (entry: JournalEntry) => void

  /** Optional: Filter by specific conversation */
  conversationId?: string

  /** Optional: Initial entry types to show */
  initialEntryTypes?: JournalEntry['type'][]
}

export function JournalView({
  journal,
  onSelectEntry,
  onViewChainOfTrust,
  onViewAssembly,
  conversationId,
  initialEntryTypes = ['conversation', 'memory', 'llm-call', 'ai-contact', 'system-event']
}: JournalViewProps) {
  const [entries, setEntries] = useState<JournalEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedTypes, setSelectedTypes] = useState<Set<JournalEntry['type']>>(
    new Set(initialEntryTypes)
  )

  useEffect(() => {
    loadEntries()
  }, [conversationId, selectedTypes, journal])

  const loadEntries = async () => {
    setLoading(true)
    try {
      const allEntries = await journal.getAllEntries({
        conversationId,
        type: Array.from(selectedTypes),
        limit: 500
      })
      setEntries(allEntries)
    } catch (error) {
      console.error('[JournalView] Failed to load journal entries:', error)
    } finally {
      setLoading(false)
    }
  }

  const toggleEntryType = (type: JournalEntry['type']) => {
    const newTypes = new Set(selectedTypes)
    if (newTypes.has(type)) {
      newTypes.delete(type)
    } else {
      newTypes.add(type)
    }
    setSelectedTypes(newTypes)
  }

  const entryTypeLabels: Record<JournalEntry['type'], string> = {
    conversation: 'Conversations',
    memory: 'Memories',
    'llm-call': 'LLM Calls',
    'ai-contact': 'AI Contacts',
    'system-event': 'System Events'
  }

  const getFilterBadgeCount = () => {
    const totalTypes = 5
    return totalTypes - selectedTypes.size
  }

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="border-b">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <BookOpen className="h-5 w-5 text-primary" />
            <CardTitle>
              {conversationId ? 'Conversation Journal' : 'Unified Journal'}
            </CardTitle>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="gap-2">
                <Filter className="h-4 w-4" />
                Filter
                {getFilterBadgeCount() > 0 && (
                  <span className="ml-1 text-xs bg-primary/10 text-primary px-1.5 rounded">
                    {getFilterBadgeCount()} hidden
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {Object.entries(entryTypeLabels).map(([type, label]) => (
                <DropdownMenuCheckboxItem
                  key={type}
                  checked={selectedTypes.has(type as JournalEntry['type'])}
                  onCheckedChange={() => toggleEntryType(type as JournalEntry['type'])}
                >
                  {label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col p-0">
        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <p className="text-muted-foreground">Loading journal entries...</p>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <BookOpen className="h-12 w-12 mx-auto mb-3 opacity-50" />
              <p className="text-sm text-muted-foreground">No journal entries found</p>
              <p className="text-xs text-muted-foreground mt-1">
                {selectedTypes.size === 0
                  ? 'Select at least one entry type from the filter'
                  : 'Try adjusting your filters'}
              </p>
            </div>
          </div>
        ) : (
          <ScrollArea className="flex-1">
            <div className="p-3 space-y-2">
              {entries.map((entry) => (
                <JournalEntryCard
                  key={entry.id}
                  entry={entry}
                  onClick={() => onSelectEntry?.(entry)}
                  onViewChainOfTrust={onViewChainOfTrust}
                  onViewAssembly={onViewAssembly}
                />
              ))}
            </div>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}

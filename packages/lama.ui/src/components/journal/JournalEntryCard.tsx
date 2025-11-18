/**
 * JournalEntryCard - Renders different journal entry types
 *
 * Displays conversation messages, memory entries, LLM calls, AI contacts, and system events
 * in a unified chronological feed.
 */

import { MessageSquare, Brain, Cpu, Bot, Activity, MoreVertical } from 'lucide-react'
import { Card, CardContent } from '../ui/card'
import { Button } from '../ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'
import type { JournalEntry } from '@lama/core/plans/JournalPlan.js'

interface JournalEntryCardProps {
  entry: JournalEntry
  onClick?: () => void
  onViewChainOfTrust?: (entry: JournalEntry) => void
  onViewAssembly?: (entry: JournalEntry) => void
}

export function JournalEntryCard({ entry, onClick, onViewChainOfTrust, onViewAssembly }: JournalEntryCardProps) {
  const handleMenuClick = (e: React.MouseEvent) => {
    e.stopPropagation()
  }

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp)
    const now = new Date()
    const diff = now.getTime() - date.getTime()

    // Same day: show time
    if (diff < 86400000) {
      return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    }
    // This week: show day and time
    if (diff < 604800000) {
      return date.toLocaleDateString('en-US', { weekday: 'short', hour: '2-digit', minute: '2-digit' })
    }
    // Older: show date and time
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }

  const truncate = (text: string, maxLength: number) => {
    if (text.length <= maxLength) return text
    return text.substring(0, maxLength) + '...'
  }

  switch (entry.type) {
    case 'conversation':
      return (
        <Card
          className="hover:bg-muted/50 cursor-pointer transition-colors"
          onClick={onClick}
        >
          <CardContent className="p-3">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center">
                <MessageSquare className="h-4 w-4 text-blue-500" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">{entry.senderName}</span>
                    {entry.isAI && (
                      <span className="text-xs bg-primary/10 text-primary px-1.5 py-0.5 rounded">
                        AI
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground flex-shrink-0">
                      {formatTime(entry.timestamp)}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={handleMenuClick}>
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                          <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {onViewChainOfTrust && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewChainOfTrust(entry); }}>
                            View Chain of Trust
                          </DropdownMenuItem>
                        )}
                        {onViewAssembly && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewAssembly(entry); }}>
                            View Assembly
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground line-clamp-2">
                  {truncate(entry.content, 120)}
                </p>
                {entry.attachments && entry.attachments.length > 0 && (
                  <div className="mt-1 text-xs text-muted-foreground">
                    {entry.attachments.length} attachment{entry.attachments.length > 1 ? 's' : ''}
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )

    case 'memory':
      return (
        <Card
          className="hover:bg-muted/50 cursor-pointer transition-colors"
          onClick={onClick}
        >
          <CardContent className="p-3">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-purple-500/10 flex items-center justify-center">
                <Brain className="h-4 w-4 text-purple-500" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-medium text-sm">{entry.subjectName}</span>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground flex-shrink-0">
                      {formatTime(entry.timestamp)}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={handleMenuClick}>
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                          <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {onViewChainOfTrust && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewChainOfTrust(entry); }}>
                            View Chain of Trust
                          </DropdownMenuItem>
                        )}
                        {onViewAssembly && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewAssembly(entry); }}>
                            View Assembly
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1 mb-1">
                  {entry.keywords.slice(0, 5).map((keyword, idx) => (
                    <span
                      key={idx}
                      className="text-xs bg-purple-500/10 text-purple-700 dark:text-purple-300 px-1.5 py-0.5 rounded"
                    >
                      {keyword}
                    </span>
                  ))}
                  {entry.keywords.length > 5 && (
                    <span className="text-xs text-muted-foreground">
                      +{entry.keywords.length - 5} more
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  {entry.messageCount} message{entry.messageCount !== 1 ? 's' : ''} · Last seen{' '}
                  {formatTime(entry.lastSeenAt)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )

    case 'llm-call':
      return (
        <Card
          className="hover:bg-muted/50 cursor-pointer transition-colors"
          onClick={onClick}
        >
          <CardContent className="p-3">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-green-500/10 flex items-center justify-center">
                <Cpu className="h-4 w-4 text-green-500" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm">LLM Call</span>
                    <span className="text-xs bg-green-500/10 text-green-700 dark:text-green-300 px-1.5 py-0.5 rounded">
                      {entry.modelId}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground flex-shrink-0">
                      {formatTime(entry.timestamp)}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={handleMenuClick}>
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                          <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {onViewChainOfTrust && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewChainOfTrust(entry); }}>
                            View Chain of Trust
                          </DropdownMenuItem>
                        )}
                        {onViewAssembly && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewAssembly(entry); }}>
                            View Assembly
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground line-clamp-1 mb-1">
                  {truncate(entry.prompt, 80)}
                </p>
                {entry.response && (
                  <p className="text-sm text-muted-foreground/70 line-clamp-1">
                    → {truncate(entry.response, 80)}
                  </p>
                )}
                {entry.tokens && (
                  <div className="mt-1 text-xs text-muted-foreground">
                    {entry.tokens.total.toLocaleString()} tokens
                    {entry.error && <span className="text-destructive ml-2">· Error</span>}
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )

    case 'ai-contact':
      return (
        <Card
          className="hover:bg-muted/50 cursor-pointer transition-colors"
          onClick={onClick}
        >
          <CardContent className="p-3">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-orange-500/10 flex items-center justify-center">
                <Bot className="h-4 w-4 text-orange-500" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-medium text-sm">AI Contact Created</span>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground flex-shrink-0">
                      {formatTime(entry.timestamp)}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={handleMenuClick}>
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                          <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {onViewChainOfTrust && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewChainOfTrust(entry); }}>
                            View Chain of Trust
                          </DropdownMenuItem>
                        )}
                        {onViewAssembly && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewAssembly(entry); }}>
                            View Assembly
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  {entry.displayName}
                  <span className="text-xs ml-2 text-muted-foreground/70">
                    ({entry.modelId})
                  </span>
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )

    case 'system-event':
      return (
        <Card
          className="hover:bg-muted/50 cursor-pointer transition-colors"
          onClick={onClick}
        >
          <CardContent className="p-3">
            <div className="flex items-start gap-3">
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gray-500/10 flex items-center justify-center">
                <Activity className="h-4 w-4 text-gray-500" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-medium text-sm">{entry.eventType}</span>
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground flex-shrink-0">
                      {formatTime(entry.timestamp)}
                    </span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={handleMenuClick}>
                        <Button variant="ghost" size="sm" className="h-6 w-6 p-0">
                          <MoreVertical className="h-3.5 w-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {onViewChainOfTrust && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewChainOfTrust(entry); }}>
                            View Chain of Trust
                          </DropdownMenuItem>
                        )}
                        {onViewAssembly && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onViewAssembly(entry); }}>
                            View Assembly
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
                <p className="text-sm text-muted-foreground">
                  {entry.description}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )

    default:
      return null
  }
}

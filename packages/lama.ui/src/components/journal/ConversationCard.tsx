import { Loader2, MoreVertical, Edit, CheckCheck, UserPlus, Trash2, Settings, Brain, VolumeX, Headphones, MessageCircle } from 'lucide-react'
import { Button } from '../ui/button'
import { ParticipantAvatars } from '../ParticipantAvatars'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu'

export interface Participant {
  id: string
  name: string
  isLLM: boolean
  color?: string
}

export interface Conversation {
  id: string
  name: string
  type?: 'direct' | 'group'
  participants: Participant[]
  participantCount?: number
  lastMessage?: string
  lastMessageTime?: Date | string
  modelName?: string
  isGroup?: boolean
  hasAIParticipant?: boolean
  isAITopic?: boolean
  priority?: number
}

interface ConversationCardProps {
  conversation: Conversation
  isSelected: boolean
  isProcessing: boolean
  isCollapsed: boolean
  onSelect: (id: string) => void
  onRename?: (id: string) => void
  onAddUsers?: (id: string) => void
  onConfigureMCP?: (id: string) => void
  onConfigureLLM?: (id: string) => void
  onSetAIMode?: (id: string, mode: 'off' | 'listen' | 'speak') => void
  onDelete: (id: string) => void
  formatTime: (time?: Date | string) => string
  stripMarkdown: (text: string) => string
}

export function ConversationCard({
  conversation,
  isSelected,
  isProcessing,
  isCollapsed,
  onSelect,
  onRename,
  onAddUsers,
  onConfigureMCP,
  onConfigureLLM,
  onSetAIMode,
  onDelete,
  formatTime,
  stripMarkdown
}: ConversationCardProps) {
  if (isCollapsed) {
    // Collapsed: minimal avatar only
    return (
      <div
        onClick={() => onSelect(conversation.id)}
        className={`cursor-pointer transition-all mx-auto ${
          isSelected ? 'ring-1 ring-primary/50' : ''
        }`}
        title={conversation.name}
      >
        {isProcessing ? (
          <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
          </div>
        ) : (
          <div className="w-8 h-8 flex items-center justify-center">
            <ParticipantAvatars participants={conversation.participants} size="md" maxDisplay={1} />
          </div>
        )}
      </div>
    )
  }

  // Expanded: full conversation card
  return (
    <div
      onClick={() => onSelect(conversation.id)}
      className={`group flex items-start p-2 rounded-lg cursor-pointer transition-colors ${
        isSelected
          ? 'bg-primary/10 border border-primary/30'
          : 'hover:bg-muted/50 border border-transparent'
      }`}
    >
      {/* Content - full width */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-0.5">
          <h3 className="font-medium text-xs overflow-hidden relative pr-2">
            <span className="block truncate">{conversation.name}</span>
            <span className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-current to-transparent pointer-events-none opacity-20" style={{
              background: isSelected
                ? 'linear-gradient(to left, hsl(var(--primary) / 0.1), transparent)'
                : 'linear-gradient(to left, hsl(var(--background)), transparent)'
            }} />
          </h3>
          {/* Time, Avatar, Menu */}
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <span className="text-[10px] text-muted-foreground">{formatTime(conversation.lastMessageTime)}</span>
            {isProcessing ? (
              <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center">
                <Loader2 className="w-3 h-3 text-primary animate-spin" />
              </div>
            ) : (
              <ParticipantAvatars participants={conversation.participants} size="sm" maxDisplay={2} />
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  onClick={(e) => e.stopPropagation()}
                  size="icon"
                  variant="ghost"
                  className="h-5 w-5 flex-shrink-0 opacity-0 group-hover:opacity-100"
                >
                  <MoreVertical className="h-3 w-3" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onRename && (
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation()
                      onRename(conversation.id)
                    }}
                  >
                    <Edit className="mr-2 h-4 w-4" />
                    Rename
                  </DropdownMenuItem>
                )}
                {onAddUsers && (
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation()
                      onAddUsers(conversation.id)
                    }}
                  >
                    <UserPlus className="mr-2 h-4 w-4" />
                    Add User
                  </DropdownMenuItem>
                )}
                {onConfigureMCP && (
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation()
                      onConfigureMCP(conversation.id)
                    }}
                  >
                    <Settings className="mr-2 h-4 w-4" />
                    MCP Settings
                  </DropdownMenuItem>
                )}
                {onConfigureLLM && conversation.isAITopic && (
                  <DropdownMenuItem
                    onClick={(e) => {
                      e.stopPropagation()
                      onConfigureLLM(conversation.id)
                    }}
                  >
                    <Brain className="mr-2 h-4 w-4" />
                    Model Settings
                  </DropdownMenuItem>
                )}
                {onSetAIMode && conversation.isAITopic && (
                  <>
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onSetAIMode(conversation.id, 'off')
                      }}
                    >
                      <VolumeX className="mr-2 h-4 w-4 text-gray-500" />
                      AI: Off
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onSetAIMode(conversation.id, 'listen')
                      }}
                    >
                      <Headphones className="mr-2 h-4 w-4 text-blue-500" />
                      AI: Listen
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={(e) => {
                        e.stopPropagation()
                        onSetAIMode(conversation.id, 'speak')
                      }}
                    >
                      <MessageCircle className="mr-2 h-4 w-4 text-green-500" />
                      AI: Speak
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuItem
                  onClick={(e) => {
                    e.stopPropagation()
                    onDelete(conversation.id)
                  }}
                  className="text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {conversation.lastMessage && (
          <p className="text-[10px] text-muted-foreground mb-0.5 line-clamp-1">
            {(() => {
              const cleaned = stripMarkdown(conversation.lastMessage)
              return cleaned.length > 40
                ? cleaned.substring(0, 40) + '...'
                : cleaned
            })()}
          </p>
        )}

        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1">
            {conversation.lastMessage && (
              <CheckCheck className="h-3 w-3 text-primary/70" />
            )}
          </div>
          {conversation.modelName && (
            <span className="text-primary text-[10px] font-medium">{conversation.modelName}</span>
          )}
        </div>
      </div>
    </div>
  )
}

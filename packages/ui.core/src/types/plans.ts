/**
 * LAMAPlans Interface
 *
 * This interface groups all Plans from lama.core/chat.core/connection.core
 * for platform-agnostic UI component access.
 *
 * KEY INSIGHT: Plans ARE the facade. This interface just organizes them.
 *
 * Each platform provides these Plans via dependency injection:
 * - lama.browser: Model instance has all Plans directly
 * - lama.cube: IPC wrappers that match Plan interfaces
 * - lama.thin: Native bridge wrappers that match Plan interfaces
 */

// Type-only imports (erased at runtime)
import type { AIPlan } from '@lama/core/plans/AIPlan.js'
import type { AIAssistantPlan } from '@lama/core/plans/AIAssistantPlan.js'
import type { TopicAnalysisPlan } from '@lama/core/plans/TopicAnalysisPlan.js'
import type { ProposalsPlan } from '@lama/core/plans/ProposalsPlan.js'
import type { KeywordDetailPlan } from '@lama/core/plans/KeywordDetailPlan.js'
import type { WordCloudSettingsPlan } from '@lama/core/plans/WordCloudSettingsPlan.js'
import type { LLMConfigPlan } from '@lama/core/plans/LLMConfigPlan.js'
import type { CryptoPlan } from '@lama/core/plans/CryptoPlan.js'
import type { AuditPlan } from '@lama/core/plans/AuditPlan.js'
import type { JournalPlan } from '@lama/core/plans/JournalPlan.js'
import type { SubjectsPlan } from '@lama/core/plans/SubjectsPlan.js'
import type { ChatPlan } from '@chat/core/plans/ChatPlan.js'
import type { ContactsPlan } from '@chat/core/plans/ContactsPlan.js'
import type { ExportPlan } from '@chat/core/plans/ExportPlan.js'
import type { FeedForwardPlan } from '@chat/core/plans/FeedForwardPlan.js'
import type { ConnectionPlan } from '@lama/connection.core'
import type { TrustPlan } from '@trust/core/plans/TrustPlan.js'
import type { CubePlan } from '@lama/core/plans/CubePlan.js'

/**
 * Complete Plans interface for LAMA UI components.
 *
 * These are NOT new abstractions - they are the actual Plan classes
 * from lama.core, chat.core, and connection.core packages.
 *
 * Plans use dependency injection for platform-specific behavior
 * (passed to constructor), so the UI just calls Plan methods.
 */
export interface LAMAPlans {
  // ===== AI Plans (from lama.core) =====

  /** AI operations (model selection, chat, streaming) */
  ai: AIPlan

  /** AI Assistant orchestration (component-based architecture) */
  aiAssistant: AIAssistantPlan

  /** Topic analysis (keyword/subject extraction, summaries) */
  topicAnalysis: TopicAnalysisPlan

  /** Context-aware knowledge sharing proposals */
  proposals: ProposalsPlan

  /** Keyword detail management */
  keywordDetail: KeywordDetailPlan

  /** Word cloud visualization settings */
  wordCloudSettings: WordCloudSettingsPlan

  /** LLM configuration management */
  llmConfig: LLMConfigPlan

  /** Cryptographic operations (keys, signing, verification) */
  crypto: CryptoPlan

  /** Audit logging and compliance */
  audit: AuditPlan

  /** Journal for LLM interaction history */
  journal: JournalPlan

  /** Subject management (memory, topics, keywords) */
  subjects: SubjectsPlan

  // ===== Chat Plans (from chat.core) =====

  /** Chat operations (send message, get conversations, etc.) */
  chat: ChatPlan

  /** Contact management (list, create, update) */
  contacts: ContactsPlan

  /** Export conversations (HTML, JSON, etc.) */
  export: ExportPlan

  /** Feed-forward actions (share context between topics) */
  feedForward: FeedForwardPlan

  // ===== Connection Plans (from connection.core) =====

  /** P2P connection management (pairing, sync, transport) */
  connection: ConnectionPlan

  // ===== Trust Plans (from trust.core) =====

  /** Trust and identity management */
  trust?: TrustPlan

  // ===== Cube Plans (dimensional storage) =====

  /** Dimensional storage and queries (AI tracking, memory timelines) */
  cube: CubePlan

  // ===== Platform-Specific Plans (optional) =====

  /**
   * Storage management (browser IndexedDB quota, cleanup)
   * Only available in browser platform
   */
  storage?: StoragePlan

  /**
   * Subscription management (browser-based identity subscriptions)
   * Only available in browser platform
   */
  subscription?: SubscriptionPlan

  /**
   * Filesystem operations (Electron file dialogs, paths)
   * Only available in Electron platform
   */
  filesystem?: FilesystemPlan
}

/**
 * Platform-specific: Browser storage management
 * Used for IndexedDB quota display and cleanup
 */
export interface StoragePlan {
  /** Get current storage quota and usage */
  getQuota(): Promise<{
    usage: number
    quota: number
    available: number
  }>

  /** Clean up old data to free space */
  cleanup(options: {
    dryRun?: boolean
    olderThan?: number // milliseconds
  }): Promise<{
    success: boolean
    freedBytes: number
    itemsDeleted: number
  }>
}

/**
 * Platform-specific: Browser subscription management
 * Used for identity subscription system in browser
 */
export interface SubscriptionPlan {
  /** List all subscriptions */
  list(): Promise<Array<{
    id: string
    name: string
    status: 'active' | 'expired' | 'pending'
    expiresAt: number
  }>>

  /** Export subscription data */
  export(): Promise<string> // JSON string

  /** Verify subscription status */
  verify(id: string): Promise<boolean>
}

/**
 * Platform-specific: Electron filesystem operations
 * Used for file dialogs and path operations in Electron
 */
export interface FilesystemPlan {
  /** Show open file dialog */
  openFile(options?: {
    filters?: Array<{ name: string; extensions: string[] }>
    multiSelect?: boolean
  }): Promise<string[]>

  /** Show save file dialog */
  saveFile(options?: {
    defaultPath?: string
    filters?: Array<{ name: string; extensions: string[] }>
  }): Promise<string | undefined>

  /** Get platform-specific paths (downloads, documents, etc.) */
  getPath(name: 'downloads' | 'documents' | 'pictures' | 'desktop'): Promise<string>
}

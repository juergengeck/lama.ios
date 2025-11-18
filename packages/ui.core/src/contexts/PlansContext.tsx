/**
 * PlansContext - Platform-agnostic Plan access for UI components
 *
 * This context provides access to all lama.core/chat.core/connection.core Plans
 * via a single React Context. Components use Plans directly (Plans ARE the facade).
 *
 * Each platform provides Plans via dependency injection:
 * - lama.browser: Model instance has all Plans
 * - lama.cube: IPC wrappers that match Plan interfaces
 * - lama.thin: Native bridge wrappers that match Plan interfaces
 */

import { createContext, useContext, type ReactNode } from 'react'
import type { LAMAPlans } from '../types/plans.js'

/**
 * React Context holding all LAMA Plans
 */
const PlansContext = createContext<LAMAPlans | null>(null)

/**
 * PlansProvider - Provides Plans to all child components
 *
 * @param plans - LAMAPlans instance from platform (Model, IPC wrapper, etc.)
 * @param children - React children
 *
 * @example
 * // lama.browser
 * const model = useModel()
 * const plans: LAMAPlans = {
 *   ai: model.aiPlan,
 *   llmConfig: model.llmConfigPlan,
 *   chat: model.chatPlan,
 *   // ... etc
 * }
 * <PlansProvider plans={plans}>
 *   <App />
 * </PlansProvider>
 *
 * @example
 * // lama.cube (Electron)
 * const plans: LAMAPlans = {
 *   llmConfig: {
 *     getAllConfigs: () => window.electronAPI.invoke('llmConfig:getAll'),
 *     // ... wrap all methods
 *   },
 *   // ... etc
 * }
 * <PlansProvider plans={plans}>
 *   <App />
 * </PlansProvider>
 */
export function PlansProvider({ plans, children }: {
  plans: LAMAPlans
  children: ReactNode
}) {
  return (
    <PlansContext.Provider value={plans}>
      {children}
    </PlansContext.Provider>
  )
}

/**
 * usePlans - Access LAMA Plans from any component
 *
 * Returns all Plans as a single object. Components can destructure
 * only the Plans they need.
 *
 * @throws {Error} If used outside of PlansProvider
 *
 * @example
 * // Use single Plan
 * function LLMSettings() {
 *   const { llmConfig } = usePlans()
 *   const configs = await llmConfig.getAllConfigs()
 *   // ...
 * }
 *
 * @example
 * // Use multiple Plans
 * function ChatView() {
 *   const { chat, contacts, topicAnalysis } = usePlans()
 *   await chat.sendMessage(...)
 *   const contactList = await contacts.list()
 *   // ...
 * }
 *
 * @example
 * // Check for optional Plans (platform-specific)
 * function SettingsView() {
 *   const plans = usePlans()
 *   return (
 *     <>
 *       <LLMSettings llmConfig={plans.llmConfig} />
 *       {plans.storage && <StorageQuota storage={plans.storage} />}
 *       {plans.subscription && <SubscriptionSettings subscription={plans.subscription} />}
 *     </>
 *   )
 * }
 */
export function usePlans(): LAMAPlans {
  const plans = useContext(PlansContext)

  if (!plans) {
    throw new Error(
      'usePlans must be used within PlansProvider. ' +
      'Wrap your app with <PlansProvider plans={...}> at the root.'
    )
  }

  return plans
}

/**
 * usePlan - Access a single Plan by key (convenience helper)
 *
 * @param key - Plan key from LAMAPlans interface
 * @returns Single Plan instance
 *
 * @example
 * function LLMSettings() {
 *   const llmConfig = usePlan('llmConfig')
 *   const configs = await llmConfig.getAllConfigs()
 * }
 */
export function usePlan<K extends keyof LAMAPlans>(key: K): NonNullable<LAMAPlans[K]> {
  const plans = usePlans()
  const plan = plans[key]

  if (!plan) {
    throw new Error(
      `Plan '${String(key)}' is not available on this platform. ` +
      'This is likely a platform-specific Plan that is not provided.'
    )
  }

  return plan
}

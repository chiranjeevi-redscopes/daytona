import type { Browser } from './browser'
import type { Goal, ResolvedActions, ResolvedAction, SemanticSnapshot } from './types'
import { resolve } from './snapshot'
import { verify, type VerificationResult } from './verify'

export interface TaskInput {
  goal: Goal
  email?: string
  password?: string
  username?: string
  query?: string
}

export interface TaskResult {
  success: boolean
  reason?: string
  verificationResult?: VerificationResult
  durationMs: number
  actions: ResolvedAction[]
}

export interface TaskMetrics {
  totalTasks: number
  successfulTasks: number
  failedTasks: number
  taskSuccessRate: number
  averageExecutionTime: number
  resolutionFailures: number
  verificationFailures: number
  actionFailures: number
}

const metrics: TaskMetrics = {
  totalTasks: 0,
  successfulTasks: 0,
  failedTasks: 0,
  taskSuccessRate: 0,
  averageExecutionTime: 0,
  resolutionFailures: 0,
  verificationFailures: 0,
  actionFailures: 0,
}

function getInput(action: ResolvedAction, input: TaskInput): string | undefined {
  switch (action.kind) {
    case 'email': return input.email
    case 'password': return input.password
    case 'username': return input.username
    case 'search': return input.query
    default: return undefined
  }
}

function missingRequired(actions: ResolvedAction[], goal: Goal): string | null {
  const kinds = new Set(actions.map(a => a.kind))

  if (goal === 'login') {
    if (!actions.some(a => a.kind === 'email' && a.element.tag === 'input')) return 'email_field_not_found'
    if (!actions.some(a => a.kind === 'password' && a.element.tag === 'input')) return 'password_field_not_found'
    if (!kinds.has('submit')) return 'submit_button_not_found'
  }
  if (goal === 'search') {
    if (!actions.some(a => a.kind === 'search' && a.element.tag === 'input')) return 'search_field_not_found'
  }
  if (goal === 'register') {
    if (!actions.some(a => (a.kind === 'email' || a.kind === 'username') && a.element.tag === 'input')) return 'username_field_not_found'
    if (!actions.some(a => a.kind === 'password' && a.element.tag === 'input')) return 'password_field_not_found'
    if (!kinds.has('submit')) return 'submit_button_not_found'
  }
  if (goal === 'checkout') {
    if (actions.length === 0) return 'checkout_action_not_found'
  }
  return null
}

async function executeAction(browser: Browser, action: ResolvedAction, input: TaskInput): Promise<void> {
  const sel = action.element.selector
  if (!sel) throw new Error('no_selector')
  const text = getInput(action, input)
  if (text !== undefined) {
    await browser.type(sel, text)
  } else {
    await browser.click(sel)
  }
}

export async function runTask(browser: Browser, input: TaskInput): Promise<TaskResult> {
  const start = performance.now()
  metrics.totalTasks++

  const before = await browser.snapshot()
  const resolved: ResolvedActions = resolve(input.goal, before)

  if (resolved.actions.length === 0) {
    metrics.resolutionFailures++
    metrics.failedTasks++
    updateMetrics(performance.now() - start)
    return { success: false, reason: 'no_actions_resolved', durationMs: elapsed(performance.now() - start), actions: [] }
  }

  const missing = missingRequired(resolved.actions, input.goal)
  if (missing) {
    metrics.resolutionFailures++
    metrics.failedTasks++
    updateMetrics(performance.now() - start)
    return { success: false, reason: missing, durationMs: elapsed(performance.now() - start), actions: resolved.actions }
  }

  try {
    for (const action of resolved.actions) {
      await executeAction(browser, action, input)
    }
  } catch (err) {
    metrics.actionFailures++
    metrics.failedTasks++
    updateMetrics(performance.now() - start)
    return { success: false, reason: 'action_failed', durationMs: elapsed(performance.now() - start), actions: resolved.actions }
  }

  await browser.waitReady().catch(() => {})
  const after = await browser.snapshot()

  if (input.goal !== 'none') {
    const vr = verify(before, after, input.goal)
    if (!vr.success) {
      metrics.verificationFailures++
      metrics.failedTasks++
      updateMetrics(performance.now() - start)
      return { success: false, reason: 'verification_failed', verificationResult: vr, durationMs: elapsed(performance.now() - start), actions: resolved.actions }
    }
    metrics.successfulTasks++
    updateMetrics(performance.now() - start)
    return { success: true, verificationResult: vr, durationMs: elapsed(performance.now() - start), actions: resolved.actions }
  }

  metrics.successfulTasks++
  updateMetrics(performance.now() - start)
  return { success: true, durationMs: elapsed(performance.now() - start), actions: resolved.actions }
}

function elapsed(durationMs: number): number {
  return Math.round(durationMs)
}

function updateMetrics(durationMs: number): void {
  const total = metrics.successfulTasks + metrics.failedTasks
  metrics.taskSuccessRate = total > 0 ? metrics.successfulTasks / total : 0
  metrics.averageExecutionTime = total > 0
    ? (metrics.averageExecutionTime * (total - 1) + durationMs) / total
    : durationMs
}

export function getMetrics(): TaskMetrics {
  return { ...metrics }
}

export function resetMetrics(): void {
  metrics.totalTasks = 0
  metrics.successfulTasks = 0
  metrics.failedTasks = 0
  metrics.taskSuccessRate = 0
  metrics.averageExecutionTime = 0
  metrics.resolutionFailures = 0
  metrics.verificationFailures = 0
  metrics.actionFailures = 0
}

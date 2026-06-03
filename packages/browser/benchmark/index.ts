import { connect } from 'puppeteer-core'
import type { Page } from 'puppeteer-core'
import { resolve } from '../src/snapshot'
import { verify } from '../src/verify'
import type { SemanticSnapshot, Goal } from '../src/types'
import type { VerificationResult } from '../src/verify'
import { CASES } from './cases'

export { CASES }

export interface BenchResult {
  name: string
  url: string
  goal: string
  category: string
  durationMs: number
  snapshotTimeMs: number
  resolveTimeMs: number
  executeTimeMs: number
  verifyTimeMs: number
  success: boolean
  reason?: string
  elementCount: number
  resolvedCount: number
  verificationConfidence: number
  classification: 'semantic' | 'resolver' | 'execution' | 'verification' | 'website' | 'unknown'
  note?: string
}

export interface BenchMetrics {
  totalCases: number
  successful: number
  failed: number
  successRate: number
  resolverSuccessRate: number
  verificationSuccessRate: number
  averageDurationMs: number
  averageSnapshotMs: number
  averageResolveMs: number
  averageExecuteMs: number
  averageVerifyMs: number
  byCategory: Record<string, { total: number; success: number; fail: number }>
  failureReasons: Record<string, number>
  topFailureReasons: { reason: string; count: number }[]
}

let metrics: BenchMetrics | null = null

async function snapshot(page: Page): Promise<SemanticSnapshot> {
  const url = page.url()
  const title = await page.title().catch(() => '')
  const elements = await page.evaluate(() => {
    function getLabel(el: Element): string | undefined {
      const id = el.id
      if (id) {
        const label = document.querySelector('label[for="' + id + '"]')
        if (label) return (label.textContent || '').trim()
      }
      const ariaLabel = el.getAttribute('aria-label')
      if (ariaLabel) return ariaLabel.trim()
      return undefined
    }

    function classifyInput(input: HTMLInputElement): string {
      const type = input.type; const name = input.name.toLowerCase()
      const ph = (input.placeholder || '').toLowerCase()
      const al = (input.getAttribute('aria-label') || '').toLowerCase()
      const lb = getLabel(input) || ''; const lbLower = lb.toLowerCase()
      if (type === 'email' || name.includes('email') || name.includes('e-mail') || ph.includes('email') || al.includes('email') || lbLower.includes('email')) return 'email'
      if (type === 'password' || name.includes('password') || name.includes('passwd') || ph.includes('password') || al.includes('password') || lbLower.includes('password')) return 'password'
      if (type === 'search' || name === 'q' || name === 'query' || name === 'search' || ph.includes('search') || al.includes('search') || lbLower.includes('search')) return 'search'
      if (name.includes('user') || name.includes('login') || name.includes('account') || ph.includes('username') || lbLower.includes('username')) return 'username'
      return 'field'
    }

    function classifyButton(button: Element): string {
      const text = ((button.textContent || '') + ' ' + (button.getAttribute('aria-label') || '')).toLowerCase().trim()
      if (text.includes('submit') || text.includes('log in') || text.includes('login') || text.includes('sign in')) return 'submit'
      if (text.includes('search') || text.includes('find') || text.includes('go')) return 'search'
      if (text.includes('sign up') || text.includes('register') || text.includes('create account')) return 'submit'
      if (text.includes('add to cart') || text.includes('checkout') || text.includes('buy') || text.includes('purchase')) return 'checkout'
      if (text.includes('filter') || text.includes('sort') || text.includes('apply')) return 'filter'
      return 'button'
    }

    function detectFormContext(form: HTMLFormElement): string {
      const id = (form.id || '').toLowerCase()
      const ariaLabel = (form.getAttribute('aria-label') || '').toLowerCase()
      const text = (form.textContent || '').toLowerCase().substring(0, 500)
      const all = id + ' ' + ariaLabel + ' ' + text
      if (all.includes('login') || all.includes('sign in')) return 'login'
      if (all.includes('search') || all.includes('find') || all.includes('query')) return 'search'
      if (all.includes('register') || all.includes('sign up') || all.includes('create account')) return 'registration'
      if (all.includes('checkout') || all.includes('payment') || all.includes('billing') || all.includes('order')) return 'checkout'
      return 'generic'
    }

    function classifyButtonInContext(button: Element): string {
      const basic = classifyButton(button)
      if (basic !== 'button') return basic
      const form = (button as HTMLElement).closest('form')
      if (form) {
        const ctx = detectFormContext(form)
        if (ctx === 'login' || ctx === 'registration') return 'submit'
        if (ctx === 'search') return 'search'
        if (ctx === 'checkout') return 'checkout'
      }
      return 'button'
    }

    const selectors = 'button, a[href]:not([href=""]):not([href^="#"]), input:not([type="hidden"]), select, textarea, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="textbox"], [role="combobox"]'
    const items = document.querySelectorAll(selectors)

    return Array.from(items).map((el, idx) => {
      const tag = el.tagName.toLowerCase()
      const inputType = (el as HTMLInputElement).type?.toLowerCase() || ''
      const isInput = tag === 'input' || tag === 'select' || tag === 'textarea'
      let semantic: string
      if (tag === 'a') { semantic = 'link' }
      else if (tag === 'select') { semantic = 'select' }
      else if (tag === 'textarea') { semantic = 'textarea' }
      else if (tag === 'input') { semantic = classifyInput(el as HTMLInputElement) }
      else { semantic = classifyButtonInContext(el) }

      let formContext: string | undefined
      if (isInput || tag === 'button' || tag === 'select' || tag === 'textarea') {
        const form = (el as HTMLElement).closest('form')
        if (form) formContext = detectFormContext(form)
      }

      return {
        tag,
        type: isInput ? inputType : undefined,
        text: (el.textContent || '').trim() || (el as HTMLInputElement).value?.trim() || undefined,
        placeholder: (el as HTMLInputElement).placeholder?.trim() || undefined,
        ariaLabel: el.getAttribute('aria-label')?.trim() || undefined,
        label: getLabel(el),
        semantic,
        formContext,
        visible: (el as HTMLElement).offsetWidth > 0 && (el as HTMLElement).offsetHeight > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden',
        enabled: !(el as HTMLInputElement).disabled && !el.hasAttribute('disabled'),
      }
    })
  }).catch(() => [])

  return { url, title, elements }
}

function classifyFailure(reason: string | undefined, note: string | undefined): BenchResult['classification'] {
  if (!reason) return 'unknown'
  if (reason.includes('_field_not_found') || reason.includes('_button_not_found') || reason.includes('_action_not_found') || reason === 'no_actions_resolved') return 'semantic'
  if (reason === 'action_failed') return 'execution'
  if (reason === 'verification_failed') return 'verification'
  if (note?.includes('expected') || note?.includes('Negative')) return 'website'
  if (reason.includes('timeout') || reason.includes('navigation') || reason.includes('DNS')) return 'website'
  return 'unknown'
}

function formatDuration(ms: number): string {
  if (ms < 1000) return ms.toFixed(0) + 'ms'
  return (ms / 1000).toFixed(2) + 's'
}

export async function runBenchmarks(connectionPort: number = 9223): Promise<BenchResult[]> {
  const conn = await connect({ browserURL: `http://127.0.0.1:${connectionPort}`, timeout: 10000 })
  const results: BenchResult[] = []
  const total = CASES.length

  let page: Page | null = null
  try {
    page = await conn.newPage()
    page.setDefaultTimeout(12000)
    page.setDefaultNavigationTimeout(15000)

    for (let i = 0; i < total; i++) {
      const bench = CASES[i]
      const startedAt = performance.now()
      let navOk = false

      // Phase 1: Navigate
      const navStart = performance.now()
      try {
        const resp = await page.goto(bench.url, { waitUntil: 'domcontentloaded', timeout: 10000 })
        navOk = resp !== null
      } catch {
        navOk = false
      }
      if (navOk) {
        await page.waitForNetworkIdle({ idleTime: 300, timeout: 3000 }).catch(() => {})
      }

      if (!navOk) {
        const durationMs = Math.round(performance.now() - startedAt)
        results.push({
          name: bench.name, url: bench.url, goal: bench.goal, category: bench.category,
          durationMs, snapshotTimeMs: 0, resolveTimeMs: 0, executeTimeMs: 0, verifyTimeMs: 0,
          success: false, reason: 'navigation_failed', elementCount: 0, resolvedCount: 0,
          verificationConfidence: 0, classification: 'website', note: bench.note,
        })
        if ((i + 1) % 5 === 0 || i === total - 1) {
          const pct = ((i + 1) / total * 100).toFixed(0)
          console.log(`  [${pct}%] ${bench.name.padEnd(30)} ✗ navigation_failed${' '.repeat(14)} ${durationMs}ms`)
        }
        continue
      }

      // Phase 2: Snapshot
      const snapStart = performance.now()
      let snap: SemanticSnapshot
      try { snap = await snapshot(page) } catch { snap = { url: bench.url, title: '', elements: [] } }
      const snapTimeMs = performance.now() - snapStart

      // Phase 3: Resolve (for standard goals)
      const resolveStart = performance.now()
      let goal: Goal | 'navigate' | 'form' | 'filter' | 'crud' = 'none'
      if (['login', 'search', 'register', 'checkout'].includes(bench.goal as string)) {
        goal = bench.goal as Goal
      }
      const resolved = goal !== 'none' ? resolve(goal, snap) : { goal, actions: snap.elements.filter(e => e.visible && e.enabled).map(e => ({ kind: 'field' as const, element: e, confidence: 1 })) }
      const resolveTimeMs = performance.now() - resolveStart

      // Phase 4: Execute
      const executeStart = performance.now()
      let execSuccess = true
      let execReason: string | undefined

      if (resolved.actions.length === 0) {
        execSuccess = false
        execReason = bench.goal === 'checkout' ? 'checkout_action_not_found' : 'no_actions_resolved'
      } else if (bench.goal === 'login' || bench.goal === 'register' || bench.goal === 'search') {
        try {
          const vals = bench.inputs || {}
          const typed: string[] = []

          for (const action of resolved.actions) {
            let val: string | undefined
            if (action.kind === 'email') val = vals.email || 'test@example.com'
            else if (action.kind === 'password') val = vals.password || 'Password123!'
            else if (action.kind === 'username') val = vals.username || 'testuser'
            else if (action.kind === 'search') val = vals.query || 'test'

            if (val !== undefined && action.element.tag === 'input') {
              const found = await page.evaluate(({ kind, text }) => {
                const inputs = Array.from(document.querySelectorAll('input:not([type="hidden"]):not([disabled])'))
                for (const inp of inputs) {
                  const el = inp as HTMLInputElement
                  const t = el.type?.toLowerCase() || ''
                  const n = el.name?.toLowerCase() || ''
                  const ph = el.placeholder?.toLowerCase() || ''
                  const aria = el.getAttribute('aria-label')?.toLowerCase() || ''
                  const label = el.closest('label')?.textContent?.toLowerCase() || ''
                  if (kind === 'email' && (t === 'email' || n.includes('email') || ph.includes('email') || aria.includes('email') || label.includes('email'))) {
                    el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true
                  }
                  if (kind === 'password' && (t === 'password' || n.includes('password') || n.includes('passwd') || ph.includes('password') || aria.includes('password') || label.includes('password'))) {
                    el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true
                  }
                  if (kind === 'username' && (n.includes('user') || n.includes('login') || ph.includes('username') || ph.includes('user') || aria.includes('username') || label.includes('username'))) {
                    el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true
                  }
                  if (kind === 'search' && (t === 'search' || n === 'q' || n === 'query' || n === 'search' || ph.includes('search') || aria.includes('search') || label.includes('search'))) {
                    el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true
                  }
                }
                return false
              }, { kind: action.kind, text: val })
              if (found) typed.push(action.kind)
            }

            if ((action.kind === 'submit' || action.kind === 'search' || action.kind === 'checkout') && action.element.tag === 'button') {
              const clicked = await page.evaluate((btnText) => {
                const btns = Array.from(document.querySelectorAll('button:not([disabled]):not([type="hidden"])'))
                const t = btnText?.toLowerCase() || ''
                for (const btn of btns) {
                  const txt = (btn.textContent || '').toLowerCase().trim()
                  if (t && (txt.includes(t) || txt.includes('submit') || txt.includes('search') || txt.includes('go') || txt.includes('sign in') || txt.includes('login'))) {
                    (btn as HTMLElement).click(); return true
                  }
                }
                // Fallback: click any button
                if (btns.length > 0) { (btns[0] as HTMLElement).click(); return true }
                return false
              }, action.element.text || action.element.ariaLabel || '')
              if (!clicked) execSuccess = false
            }
          }
          if (typed.length === 0 && resolved.actions.some(a => a.kind !== 'submit' && a.kind !== 'checkout' && a.kind !== 'search')) {
            execSuccess = false
            execReason = 'action_failed'
          }
        } catch {
          execSuccess = false
          execReason = 'action_failed'
        }
      } else if (bench.goal === 'checkout') {
        try {
          const clicked = await page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('button:not([disabled]), a[href]:not([href=""]):not([href^="#"]), input[type="submit"]:not([disabled])'))
            for (const btn of btns) {
              const t = (btn.textContent || '').toLowerCase() || (btn as HTMLInputElement).value?.toLowerCase() || ''
              if (t.includes('checkout') || t.includes('cart') || t.includes('buy') || t.includes('purchase') || t.includes('order')) {
                (btn as HTMLElement).click(); return true
              }
            }
            return false
          })
          if (!clicked) {
            execSuccess = false
            execReason = 'action_failed'
          }
        } catch {
          execSuccess = false
          execReason = 'action_failed'
        }
      }

      // Navigate goal: no execution needed, page already loaded
      // Form/Filter/CRUD: no specific execution in current scope

      await page.waitForNetworkIdle({ idleTime: 300, timeout: 5000 }).catch(() => {})
      const executeTimeMs = performance.now() - executeStart

      // Phase 5: Snapshot (after) and Verify
      const verifyStart = performance.now()
      let afterSnap: SemanticSnapshot
      try { afterSnap = await snapshot(page) } catch { afterSnap = { url: bench.url, title: '', elements: [] } }
      let vr: VerificationResult | null = null
      let verifySuccess = true

      if (['login', 'search', 'register', 'checkout'].includes(bench.goal as string) && execSuccess) {
        vr = verify(snap, afterSnap, bench.goal as Goal)
        verifySuccess = vr.success
      } else if (bench.goal === 'navigate' || bench.goal === 'form' || bench.goal === 'filter' || bench.goal === 'crud') {
        vr = { success: afterSnap.elements.length > 0, confidence: afterSnap.elements.length > 0 ? 0.8 : 0, reason: afterSnap.elements.length > 0 ? 'page_loaded' : 'page_empty' }
        verifySuccess = vr.success
      }
      const verifyTimeMs = performance.now() - verifyStart

      const totalSuccess = navOk && execSuccess && verifySuccess
      const reason = !execSuccess ? execReason : (!verifySuccess && vr ? 'verification_failed' : vr && !vr.success ? 'verification_failed' : navOk && totalSuccess ? undefined : 'unknown_failure')

      const durationMs = Math.round(performance.now() - startedAt)
      const elemCount = snap ? snap.elements.length : 0
      const resCount = resolved ? resolved.actions.length : 0

      results.push({
        name: bench.name, url: bench.url, goal: bench.goal, category: bench.category,
        durationMs, elementCount: elemCount, resolvedCount: resCount,
        snapshotTimeMs: Math.round(snapTimeMs), resolveTimeMs: Math.round(resolveTimeMs),
        executeTimeMs: Math.round(executeTimeMs), verifyTimeMs: Math.round(verifyTimeMs),
        success: totalSuccess, reason,
        verificationConfidence: vr ? vr.confidence : 0,
        classification: classifyFailure(reason, bench.note), note: bench.note,
      })

      if ((i + 1) % 10 === 0 || i === total - 1 || !totalSuccess) {
        const pct = ((i + 1) / total * 100).toFixed(0)
        const icon = totalSuccess ? '✓' : '✗'
        console.log(`  [${pct}%] ${bench.name.padEnd(30)} ${icon} ${(reason || 'ok').padEnd(25)} ${durationMs}ms`)
      }
    }
  } finally {
    if (page) await page.close().catch(() => {})
  }

  return results
}

export function computeMetrics(results: BenchResult[]): BenchMetrics {
  const total = results.length
  const successful = results.filter(r => r.success).length
  const failed = total - successful
  const withSnapshot = results.filter(r => r.snapshotTimeMs > 0)

  const resolverSuccess = results.filter(r => r.reason !== 'no_actions_resolved' && r.reason !== 'checkout_action_not_found' && !r.reason?.includes('_field_not_found') && !r.reason?.includes('_button_not_found')).length
  const verificationSuccess = results.filter(r => r.verificationConfidence > 0).length

  const byCategory: Record<string, { total: number; success: number; fail: number }> = {}
  const failureReasons: Record<string, number> = {}

  for (const r of results) {
    byCategory[r.category] = byCategory[r.category] || { total: 0, success: 0, fail: 0 }
    byCategory[r.category].total++
    if (r.success) byCategory[r.category].success++
    else byCategory[r.category].fail++

    if (r.reason) {
      failureReasons[r.reason] = (failureReasons[r.reason] || 0) + 1
    }
  }

  const topFailureReasons = Object.entries(failureReasons)
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => ({ reason, count }))

  return {
    totalCases: total, successful, failed,
    successRate: total > 0 ? successful / total : 0,
    resolverSuccessRate: total > 0 ? resolverSuccess / total : 0,
    verificationSuccessRate: total > 0 ? verificationSuccess / total : 0,
    averageDurationMs: total > 0 ? Math.round(results.reduce((s, r) => s + r.durationMs, 0) / total) : 0,
    averageSnapshotMs: withSnapshot.length > 0 ? Math.round(withSnapshot.reduce((s, r) => s + r.snapshotTimeMs, 0) / withSnapshot.length) : 0,
    averageResolveMs: total > 0 ? Math.round(results.reduce((s, r) => s + r.resolveTimeMs, 0) / total) : 0,
    averageExecuteMs: total > 0 ? Math.round(results.reduce((s, r) => s + r.executeTimeMs, 0) / total) : 0,
    averageVerifyMs: total > 0 ? Math.round(results.reduce((s, r) => s + r.verifyTimeMs, 0) / total) : 0,
    byCategory, failureReasons, topFailureReasons,
  }
}

function classificationCounts(results: BenchResult[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const r of results) {
    if (!r.success) counts[r.classification] = (counts[r.classification] || 0) + 1
  }
  return counts
}

export function generateReport(results: BenchResult[], metrics: BenchMetrics): { json: string; md: string } {
  const jsonReport = JSON.stringify({
    generatedAt: new Date().toISOString(),
    totalCases: metrics.totalCases,
    successfulTasks: metrics.successful,
    failedTasks: metrics.failed,
    successPercent: (metrics.successRate * 100).toFixed(1) + '%',
    resolverSuccessPercent: (metrics.resolverSuccessRate * 100).toFixed(1) + '%',
    verificationSuccessPercent: (metrics.verificationSuccessRate * 100).toFixed(1) + '%',
    averageExecutionTimeMs: metrics.averageDurationMs,
    averageSnapshotTimeMs: metrics.averageSnapshotMs,
    averageVerifyTimeMs: metrics.averageVerifyMs,
    topFailureReasons: metrics.topFailureReasons.slice(0, 10),
    failureClassification: classificationCounts(results),
    byCategory: metrics.byCategory,
    results: results.map(r => ({
      name: r.name,
      success: r.success,
      reason: r.reason,
      classification: r.classification,
      durationMs: r.durationMs,
      elementCount: r.elementCount,
      resolvedCount: r.resolvedCount,
      verificationConfidence: r.verificationConfidence,
    })),
  }, null, 2)

  const lines: string[] = []
  lines.push('# Benchmark Report', '')
  lines.push(`Generated: ${new Date().toISOString().slice(0, 16)}`, '')
  lines.push('## Summary', '')
  lines.push(`| Metric | Value |`)
  lines.push(`|--------|-------|`)
  lines.push(`| Total Cases | ${metrics.totalCases} |`)
  lines.push(`| Successful | ${metrics.successful} |`)
  lines.push(`| Failed | ${metrics.failed} |`)
  lines.push(`| Success Rate | ${(metrics.successRate * 100).toFixed(1)}% |`)
  lines.push(`| Resolver Success Rate | ${(metrics.resolverSuccessRate * 100).toFixed(1)}% |`)
  lines.push(`| Verification Success Rate | ${(metrics.verificationSuccessRate * 100).toFixed(1)}% |`)
  lines.push(`| Avg Execution | ${formatDuration(metrics.averageDurationMs)} |`)
  lines.push(`| Avg Snapshot | ${formatDuration(metrics.averageSnapshotMs)} |`)
  lines.push(`| Avg Verify | ${formatDuration(metrics.averageVerifyMs)} |`)
  lines.push('')

  if (metrics.topFailureReasons.length > 0) {
    lines.push('## Top Failure Reasons', '')
    lines.push(`| Reason | Count |`)
    lines.push(`|--------|-------|`)
    for (const f of metrics.topFailureReasons.slice(0, 10)) {
      lines.push(`| ${f.reason} | ${f.count} |`)
    }
    lines.push('')
  }

  lines.push('## By Category', '')
  lines.push(`| Category | Total | Success | Fail | Rate |`)
  lines.push(`|----------|-------|---------|------|------|`)
  for (const [cat, stats] of Object.entries(metrics.byCategory)) {
    const rate = stats.total > 0 ? (stats.success / stats.total * 100).toFixed(1) : '0.0'
    lines.push(`| ${cat} | ${stats.total} | ${stats.success} | ${stats.fail} | ${rate}% |`)
  }
  lines.push('')

  const cls = classificationCounts(results)
  lines.push('## Failure Classification', '')
  lines.push(`| Type | Count |`)
  lines.push(`|------|-------|`)
  for (const [type, count] of Object.entries(cls).sort((a, b) => b[1] - a[1])) {
    lines.push(`| ${type} | ${count} |`)
  }
  lines.push('')

  lines.push('## Detailed Results', '')
  lines.push(`| Name | Goal | Duration | Success | Reason | Classification | Elements |`)
  lines.push(`|------|------|----------|---------|--------|----------------|----------|`)
  for (const r of results) {
    const icon = r.success ? '✓' : '✗'
    lines.push(`| ${r.name} | ${r.goal} | ${formatDuration(r.durationMs)} | ${icon} | ${r.reason || '-'} | ${r.classification} | ${r.elementCount} |`)
  }
  lines.push('')

  const md = lines.join('\n')

  return { json: jsonReport, md }
}

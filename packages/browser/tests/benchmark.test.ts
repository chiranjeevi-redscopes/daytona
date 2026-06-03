import { test, expect, beforeAll, afterAll } from 'bun:test'
import { spawn } from 'child_process'
import { existsSync, writeFileSync } from 'fs'
import { join } from 'path'
import { runBenchmarks, computeMetrics, generateReport, CASES } from '../benchmark/index'

const CHROME_PORT = 9224
const REPORTS_DIR = join(__dirname, '..', 'benchmark')
let chromeProcess: ReturnType<typeof spawn> | null = null

beforeAll(async () => {
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  const userDir = join(process.env.TEMP || '', `chrome-bench-${Date.now()}`)
  chromeProcess = spawn(chromePath, [
    `--remote-debugging-port=${CHROME_PORT}`,
    '--headless=new',
    '--no-first-run',
    '--disable-gpu',
    '--disable-software-rasterizer',
    `--user-data-dir=${userDir}`,
  ], { stdio: 'ignore' })

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Chrome start timeout')), 12000)
    const poll = async () => {
      try {
        const res = await fetch(`http://127.0.0.1:${CHROME_PORT}/json/version`)
        if (res.ok) { clearTimeout(timeout); resolve(); return }
      } catch {}
      setTimeout(poll, 500)
    }
    poll()
  })
}, 20000)

afterAll(() => {
  if (chromeProcess) {
    chromeProcess.kill()
    chromeProcess = null
  }
})

test('has 100+ benchmark cases', () => {
  expect(CASES.length).toBeGreaterThanOrEqual(100)
})

test('covers all 8 categories', () => {
  const cats = new Set(CASES.map(c => c.category))
  expect(cats.has('login')).toBe(true)
  expect(cats.has('search')).toBe(true)
  expect(cats.has('register')).toBe(true)
  expect(cats.has('checkout')).toBe(true)
  expect(cats.has('navigate')).toBe(true)
  expect(cats.has('form')).toBe(true)
  expect(cats.has('filter')).toBe(true)
  expect(cats.has('crud')).toBe(true)
})

test('runs benchmarks and generates reports', async () => {
  const results = await runBenchmarks(CHROME_PORT)
  const metrics = computeMetrics(results)

  console.log(`\n=== Benchmark Results ===`)
  console.log(`Total: ${metrics.totalCases}`)
  console.log(`Success: ${metrics.successful}`)
  console.log(`Failed: ${metrics.failed}`)
  console.log(`Rate: ${(metrics.successRate * 100).toFixed(1)}%`)
  console.log(`Avg Duration: ${metrics.averageDurationMs}ms`)

  console.log(`\nBy Category:`)
  for (const [cat, stats] of Object.entries(metrics.byCategory)) {
    const rate = stats.total > 0 ? (stats.success / stats.total * 100).toFixed(1) : '0.0'
    console.log(`  ${cat}: ${stats.success}/${stats.total} (${rate}%)`)
  }

  if (metrics.topFailureReasons.length > 0) {
    console.log(`\nTop Failure Reasons:`)
    for (const f of metrics.topFailureReasons.slice(0, 5)) {
      console.log(`  ${f.reason}: ${f.count}`)
    }
  }

  const { json, md } = generateReport(results, metrics)

  writeFileSync(join(REPORTS_DIR, 'benchmark-report.json'), json, 'utf-8')
  writeFileSync(join(REPORTS_DIR, 'benchmark-report.md'), md, 'utf-8')

  console.log(`\nReports written to ${REPORTS_DIR}`)

  expect(results.length).toBe(CASES.length)
  expect(metrics.totalCases).toBe(CASES.length)
  expect(metrics.averageDurationMs).toBeGreaterThanOrEqual(0)
}, 600000)

test('records specific failure reasons (no generic failures)', () => {
  const jsonPath = join(REPORTS_DIR, 'benchmark-report.json')
  if (!existsSync(jsonPath)) return
  const report = JSON.parse(require('fs').readFileSync(jsonPath, 'utf-8'))
  const genericFailures = report.results.filter((r: any) =>
    !r.success && (!r.reason || r.reason === 'unknown_failure')
  )
  expect(genericFailures.length).toBe(0)
})

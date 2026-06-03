import { spawn, execSync } from 'child_process'
import { writeFileSync, existsSync } from 'fs'
import { join } from 'path'
import { runBenchmarks, computeMetrics, generateReport, CASES } from './index'

const PORT = 9240
const DIR = __dirname

async function main() {
  // Kill any Chrome on our port
  try { execSync(`netstat -ano | findstr :${PORT}`, { stdio: 'pipe' }) } catch {}

  // Start Chrome
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  const userDir = join(process.env.TEMP || '', `chrome-bench-${Date.now()}`)
  console.log(`Starting Chrome on port ${PORT}...`)
  const chrome = spawn(chromePath, [
    `--remote-debugging-port=${PORT}`,
    '--headless=new',
    '--no-first-run',
    '--disable-gpu',
    '--disable-software-rasterizer',
    `--user-data-dir=${userDir}`,
  ], { stdio: 'ignore' })

  // Wait for Chrome to be ready
  const startTime = Date.now()
  while (Date.now() - startTime < 15000) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`)
      if (res.ok) { console.log('Chrome ready!'); break }
    } catch {}
    await new Promise(r => setTimeout(r, 500))
  }

  try {
    console.log(`\nRunning ${CASES.length} benchmark cases...\n`)
    const results = await runBenchmarks(PORT)
    const metrics = computeMetrics(results)

    // Print summary
    console.log(`\n${'='.repeat(50)}`)
    console.log(`BENCHMARK RESULTS`)
    console.log(`${'='.repeat(50)}`)
    console.log(`Total: ${metrics.totalCases}`)
    console.log(`Success: ${metrics.successful}`)
    console.log(`Failed: ${metrics.failed}`)
    console.log(`Rate: ${(metrics.successRate * 100).toFixed(1)}%`)
    console.log(`Avg Duration: ${metrics.averageDurationMs}ms`)

    console.log(`\nBy Category:`)
    for (const [cat, stats] of Object.entries(metrics.byCategory)) {
      const rate = stats.total > 0 ? (stats.success / stats.total * 100).toFixed(1) : '0.0'
      console.log(`  ${cat.padEnd(12)} ${stats.success}/${stats.total} (${rate}%)`)
    }

    console.log(`\nTop Failure Reasons:`)
    for (const f of metrics.topFailureReasons.slice(0, 10)) {
      console.log(`  ${f.reason}: ${f.count}`)
    }

    // Generate reports
    const { json, md } = generateReport(results, metrics)
    writeFileSync(join(DIR, 'benchmark-report.json'), json, 'utf-8')
    writeFileSync(join(DIR, 'benchmark-report.md'), md, 'utf-8')
    console.log(`\nReports written to ${DIR}`)

    // Also write per-case CSV for analysis
    const csv = ['name,category,success,reason,classification,durationMs,elements,resolved']
    for (const r of results) {
      csv.push(`${r.name},${r.category},${r.success},${r.reason || ''},${r.classification},${r.durationMs},${r.elementCount},${r.resolvedCount}`)
    }
    writeFileSync(join(DIR, 'benchmark-results.csv'), csv.join('\n'), 'utf-8')
    console.log(`CSV written to ${DIR}/benchmark-results.csv`)

  } finally {
    chrome.kill()
    console.log('\nChrome terminated.')
  }
}

main().catch(err => {
  console.error('Benchmark failed:', err)
  process.exit(1)
})

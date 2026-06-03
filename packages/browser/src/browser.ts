import type { Browser as PlaywrightBrowser, BrowserContext, Page } from 'playwright'
import type { BrowserConfig, NavigationResult, SemanticSnapshot } from './types'
import { snapshot as takeSnapshot } from './snapshot'

type PlaywrightModule = {
  chromium: {
    launch: (opts?: Record<string, unknown>) => Promise<PlaywrightBrowser>
  }
}

async function loadPlaywright(): Promise<PlaywrightModule> {
  return import('playwright') as Promise<PlaywrightModule>
}

export class Browser {
  private browser: PlaywrightBrowser | null = null
  private context: BrowserContext | null = null
  private page: Page | null = null
  private _closed = false
  private navigations = 0
  private failedNavigations = 0

  static async launch(config?: BrowserConfig): Promise<Browser> {
    const pw = await loadPlaywright()
    const instance = new Browser()
    instance.browser = await pw.chromium.launch({
      headless: config?.headless ?? true,
      slowMo: config?.slowMo ?? 0,
    })
    instance.context = await instance.browser.newContext({
      viewport: {
        width: config?.viewportWidth ?? 1280,
        height: config?.viewportHeight ?? 720,
      },
    })
    instance.page = await instance.context.newPage()
    instance.page.setDefaultTimeout(config?.actionTimeout ?? 10000)
    instance.page.setDefaultNavigationTimeout(config?.navigationTimeout ?? 30000)
    return instance
  }

  private constructor() {}

  get isClosed(): boolean {
    return this._closed
  }

  get currentUrl(): string {
    return this.page?.url() ?? ''
  }

  private pageOrThrow(): Page {
    if (!this.page || this._closed) throw new Error('Browser is not launched or already closed')
    return this.page
  }

  async navigate(url: string): Promise<NavigationResult> {
    const page = this.pageOrThrow()
    const start = performance.now()
    try {
      const response = await page.goto(url, { waitUntil: 'domcontentloaded' })
      const durationMs = Math.round(performance.now() - start)
      const title = await page.title()
      this.navigations++
      return {
        url: page.url(),
        title,
        success: response !== null,
        durationMs,
      }
    } catch (err) {
      const durationMs = Math.round(performance.now() - start)
      this.navigations++
      this.failedNavigations++
      return {
        url,
        title: '',
        success: false,
        durationMs,
        error: err instanceof Error ? err.message : String(err),
      }
    }
  }

  async waitReady(options?: { timeout?: number }): Promise<boolean> {
    const page = this.pageOrThrow()
    try {
      await page.waitForLoadState('networkidle', { timeout: options?.timeout ?? 10000 })
    } catch {
      return false
    }
    try {
      const count: number = await page.evaluate(() => {
        return document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [role="link"]').length
      })
      return count > 0
    } catch {
      return false
    }
  }

  async click(selector: string): Promise<void> {
    const page = this.pageOrThrow()
    await page.click(selector)
  }

  async type(selector: string, text: string): Promise<void> {
    const page = this.pageOrThrow()
    await page.fill(selector, text)
  }

  async snapshot(): Promise<SemanticSnapshot> {
    return takeSnapshot(this.pageOrThrow())
  }

  async close(): Promise<void> {
    if (this._closed) return
    this._closed = true
    try {
      await this.page?.close()
      await this.context?.close()
      await this.browser?.close()
    } catch {
      // best-effort cleanup
    }
    this.page = null
    this.context = null
    this.browser = null
  }
}

import { describe, it, expect, mock } from 'bun:test'

mock.module('playwright', () => {
  let navOk = true
  const mockPage = {
    url: () => navOk ? 'https://example.com' : 'about:blank',
    title: () => Promise.resolve('Example'),
    goto: () => { navOk = true; return Promise.resolve({ status: () => 200, ok: true }) },
    click: () => Promise.resolve(),
    fill: () => Promise.resolve(),
    close: () => Promise.resolve(),
    setDefaultTimeout: () => {},
    setDefaultNavigationTimeout: () => {},
    evaluate: (fn: () => unknown) => {
      if (typeof fn === 'function') {
        const code = fn.toString()
        if (code.includes('.length')) return Promise.resolve(5)
        return Promise.resolve([{
          tag: 'button', type: undefined, text: 'Click', visible: true, enabled: true,
          semantic: 'button', formContext: undefined, label: undefined,
          placeholder: undefined, ariaLabel: undefined,
        }])
      }
      return Promise.resolve(0)
    },
    waitForLoadState: () => Promise.resolve(),
    isClosed: () => false,
  }

  const mockContext = {
    newPage: () => Promise.resolve(mockPage),
    close: () => Promise.resolve(),
  }

  const mockBrowser = {
    newContext: () => Promise.resolve(mockContext),
    close: () => Promise.resolve(),
  }

  return { chromium: { launch: () => Promise.resolve(mockBrowser) } }
})

const { Browser } = await import('../src/browser')

describe('Browser', () => {
  it('launches and returns an instance', async () => {
    const browser = await Browser.launch()
    expect(browser).toBeInstanceOf(Browser)
    expect(browser.isClosed).toBe(false)
    await browser.close()
  })

  it('navigates to a URL', async () => {
    const browser = await Browser.launch()
    const result = await browser.navigate('https://example.com')
    expect(result.success).toBe(true)
    expect(result.url).toBe('https://example.com')
    expect(result.title).toBe('Example')
    expect(result.durationMs).toBeGreaterThanOrEqual(0)
    await browser.close()
  })

  it('waitReady returns true on navigated page', async () => {
    const browser = await Browser.launch()
    await browser.navigate('https://example.com')
    const ready = await browser.waitReady()
    expect(ready).toBe(true)
    await browser.close()
  })

  it('click delegates to page.click', async () => {
    const browser = await Browser.launch()
    await expect(browser.click('#submit')).resolves.toBeUndefined()
    await browser.close()
  })

  it('type delegates to page.fill', async () => {
    const browser = await Browser.launch()
    await expect(browser.type('#search', 'hello')).resolves.toBeUndefined()
    await browser.close()
  })

  it('snapshot returns a valid snapshot', async () => {
    const browser = await Browser.launch()
    await browser.navigate('https://example.com')
    const snap = await browser.snapshot()
    expect(snap.url).toBe('https://example.com')
    expect(snap.title).toBe('Example')
    expect(Array.isArray(snap.elements)).toBe(true)
    await browser.close()
  })

  it('close marks browser as closed', async () => {
    const browser = await Browser.launch()
    await browser.close()
    expect(browser.isClosed).toBe(true)
  })

  it('methods throw after close', async () => {
    const browser = await Browser.launch()
    await browser.close()
    expect(browser.navigate('https://example.com')).rejects.toThrow('closed')
    expect(browser.waitReady()).rejects.toThrow('closed')
    expect(browser.click('#x')).rejects.toThrow('closed')
    expect(browser.type('#x', 'a')).rejects.toThrow('closed')
  })

  it('currentUrl returns page URL', async () => {
    const browser = await Browser.launch()
    await browser.navigate('https://example.com')
    expect(browser.currentUrl).toBe('https://example.com')
    await browser.close()
  })
})

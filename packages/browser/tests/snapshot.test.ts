import { describe, it, expect } from 'bun:test'
import type { Page } from 'playwright'
import { snapshot } from '../src/snapshot'

function makePage(elements: any[] = []): Page {
  return {
    url: () => 'https://x.com',
    title: () => Promise.resolve('X'),
    evaluate: (fn: any) => {
      if (typeof fn === 'function') {
        try { return Promise.resolve(fn()) } catch { return Promise.resolve(elements) }
      }
      return Promise.resolve(elements)
    },
    isClosed: () => false,
  } as unknown as Page
}

describe('snapshot', () => {
  it('returns url and title', async () => {
    const result = await snapshot(makePage([]))
    expect(result.url).toBe('https://x.com')
    expect(result.title).toBe('X')
    expect(Array.isArray(result.elements)).toBe(true)
  })

  it('returns empty elements for empty page', async () => {
    const result = await snapshot(makePage([]))
    expect(result.elements).toEqual([])
  })

  it('maps element fields correctly', async () => {
    const page = makePage([{ tag: 'button', type: undefined, text: 'Submit', visible: true, enabled: true }])
    const result = await snapshot(page)
    expect(result.elements.length).toBe(1)
    expect(result.elements[0]?.tag).toBe('button')
    expect(result.elements[0]?.text).toBe('Submit')
    expect(result.elements[0]?.visible).toBe(true)
    expect(result.elements[0]?.enabled).toBe(true)
  })
})

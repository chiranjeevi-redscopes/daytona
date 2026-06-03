import { describe, it, expect } from 'bun:test'
import { verify } from '../src/verify'
import type { SemanticSnapshot, Goal } from '../src/types'

function createSnapshot(elements: any[] = [], url = 'https://example.com', title = 'Example'): SemanticSnapshot {
  return {
    url,
    title,
    elements: elements.map(e => ({
      tag: 'input',
      type: 'text',
      semantic: 'field',
      formContext: 'generic',
      visible: true,
      enabled: true,
      ...e,
    })),
  }
}

describe('verify', () => {
  describe('login', () => {
    it('detects successful login', () => {
      const before = createSnapshot([
        { semantic: 'email', formContext: 'login' },
        { semantic: 'password', formContext: 'login' },
        { semantic: 'submit', formContext: 'login' },
      ])
      const after = createSnapshot([
        { semantic: 'navigation', text: 'Dashboard' },
        { semantic: 'button', text: 'Logout' },
      ], 'https://example.com/dashboard', 'Dashboard')
      const result = verify(before, after, 'login')
      expect(result.success).toBe(true)
      expect(result.confidence).toBeGreaterThanOrEqual(0.7)
      expect(result.reason).toContain('dashboard_detected')
    })

    it('detects failed login', () => {
      const before = createSnapshot([
        { semantic: 'email', formContext: 'login' },
        { semantic: 'password', formContext: 'login' },
      ])
      const after = createSnapshot([
        { semantic: 'email', formContext: 'login' },
        { semantic: 'password', formContext: 'login' },
        { semantic: 'field', text: 'Invalid password' },
      ])
      const result = verify(before, after, 'login')
      expect(result.success).toBe(false)
      expect(result.confidence).toBeLessThan(0.7)
      expect(result.reason).toBe('login_failed')
    })
  })

  describe('search', () => {
    it('detects successful search', () => {
      const before = createSnapshot([
        { semantic: 'search', formContext: 'search' },
      ])
      const after = createSnapshot([
        { semantic: 'search', formContext: 'search' },
        { text: '5 results found' },
      ], 'https://example.com/search?q=test')
      const result = verify(before, after, 'search')
      expect(result.success).toBe(true)
      expect(result.confidence).toBeGreaterThanOrEqual(0.7)
      expect(result.reason).toContain('result_count_detected')
    })

    it('detects failed search', () => {
      const before = createSnapshot([
        { semantic: 'search', formContext: 'search' },
      ])
      const after = createSnapshot([
        { semantic: 'search', formContext: 'search' },
        { text: 'No results found' },
      ])
      const result = verify(before, after, 'search')
      expect(result.success).toBe(false)
      expect(result.confidence).toBeLessThan(0.7)
      expect(result.reason).toBe('search_failed')
    })
  })

  describe('register', () => {
    it('detects successful registration', () => {
      const before = createSnapshot([
        { semantic: 'email', formContext: 'registration' },
        { semantic: 'password', formContext: 'registration' },
      ])
      const after = createSnapshot([
        { text: 'Welcome to our service!' },
      ], 'https://example.com/welcome')
      const result = verify(before, after, 'register')
      expect(result.success).toBe(true)
      expect(result.confidence).toBeGreaterThanOrEqual(0.7)
      expect(result.reason).toContain('welcome_page_detected')
    })

    it('detects failed registration', () => {
      const before = createSnapshot([
        { semantic: 'email', formContext: 'registration' },
      ])
      const after = createSnapshot([
        { semantic: 'email', formContext: 'registration' },
        { text: 'Email already exists' },
      ])
      const result = verify(before, after, 'register')
      expect(result.success).toBe(false)
      expect(result.confidence).toBeLessThan(0.7)
      expect(result.reason).toBe('registration_failed')
    })
  })

  describe('checkout', () => {
    it('detects successful checkout', () => {
      const before = createSnapshot([
        { semantic: 'field', formContext: 'checkout' },
      ])
      const after = createSnapshot([
        { text: 'Order Confirmation' },
      ], 'https://example.com/order-confirmation')
      const result = verify(before, after, 'checkout')
      expect(result.success).toBe(true)
      expect(result.confidence).toBeGreaterThanOrEqual(0.7)
      expect(result.reason).toContain('order_confirmation_visible')
    })

    it('detects failed checkout', () => {
      const before = createSnapshot([
        { semantic: 'field', formContext: 'checkout' },
      ])
      const after = createSnapshot([
        { semantic: 'field', formContext: 'checkout' },
        { text: 'Payment failed' },
      ])
      const result = verify(before, after, 'checkout')
      expect(result.success).toBe(false)
      expect(result.confidence).toBeLessThan(0.7)
      expect(result.reason).toBe('checkout_failed')
    })
  })

  describe('edge cases', () => {
    it('handles no changes', () => {
      const before = createSnapshot([
        { semantic: 'field', text: 'Search' },
      ])
      const after = createSnapshot([
        { semantic: 'field', text: 'Search' },
      ])
      const result = verify(before, after, 'search')
      expect(result.success).toBe(false)
      expect(result.confidence).toBeLessThan(0.7)
      expect(result.reason).toBe('search_failed')
    })

    it('handles partial changes', () => {
      const before = createSnapshot([
        { semantic: 'email', formContext: 'login' },
      ])
      const after = createSnapshot([
        { semantic: 'email', formContext: 'login' },
        { semantic: 'password', formContext: 'login' },
      ])
      const result = verify(before, after, 'login')
      expect(result.success).toBe(false)
      expect(result.confidence).toBeLessThan(0.7)
      expect(result.reason).toBe('login_failed')
    })
  })
})

import { describe, it, expect } from 'bun:test'
import { resolve } from '../src/snapshot'
import type { SemanticSnapshot, SemanticElement } from '../src/types'

function el(overrides: Partial<SemanticElement>): SemanticElement {
  return {
    tag: 'input', type: 'text', text: undefined, placeholder: undefined,
    ariaLabel: undefined, label: undefined, semantic: 'field',
    formContext: undefined, visible: true, enabled: true, ...overrides,
  }
}

function snap(elements: SemanticElement[]): SemanticSnapshot {
  return { url: 'https://test.com', title: 'Test', elements }
}

describe('resolve', () => {
  describe('login', () => {
    it('resolves email, password, submit from login context', () => {
      const s = snap([
        el({ semantic: 'email', formContext: 'login', placeholder: 'Email' }),
        el({ semantic: 'password', formContext: 'login', placeholder: 'Password' }),
        el({ tag: 'button', semantic: 'submit', formContext: 'login', text: 'Log In' }),
      ])
      const r = resolve('login', s)
      expect(r.actions.length).toBe(3)
      expect(r.actions[0]?.kind).toBe('email')
      expect(r.actions[1]?.kind).toBe('password')
      expect(r.actions[2]?.kind).toBe('submit')
      expect(r.actions.every(a => a.confidence === 1)).toBe(true)
    })

    it('falls back to any email/password when no login context', () => {
      const s = snap([
        el({ semantic: 'email', formContext: 'generic', placeholder: 'Email' }),
        el({ semantic: 'password', formContext: 'generic', placeholder: 'Password' }),
        el({ tag: 'button', semantic: 'submit', formContext: 'generic', text: 'Submit' }),
      ])
      const r = resolve('login', s)
      expect(r.actions.length).toBe(3)
      expect(r.actions.every(a => a.confidence === 0.8)).toBe(true)
    })

    it('returns empty when no matching elements', () => {
      const s = snap([
        el({ semantic: 'field', placeholder: 'Name' }),
        el({ tag: 'a', semantic: 'link', text: 'Home' }),
      ])
      const r = resolve('login', s)
      expect(r.actions.length).toBe(0)
    })
  })

  describe('search', () => {
    it('resolves search field and search button', () => {
      const s = snap([
        el({ semantic: 'search', formContext: 'search', placeholder: 'Search...' }),
        el({ tag: 'button', semantic: 'search', formContext: 'search', text: 'Search' }),
      ])
      const r = resolve('search', s)
      expect(r.actions.length).toBe(2)
      expect(r.actions[0]?.kind).toBe('search')
      expect(r.actions[1]?.kind).toBe('search')
    })

    it('resolves standalone search input', () => {
      const s = snap([
        el({ semantic: 'search', placeholder: 'Search everything' }),
      ])
      const r = resolve('search', s)
      expect(r.actions.length).toBe(1)
      expect(r.actions[0]?.kind).toBe('search')
      expect(r.actions[0]?.confidence).toBe(0.8)
    })
  })

  describe('register', () => {
    it('resolves username, email, password, submit', () => {
      const s = snap([
        el({ semantic: 'username', formContext: 'registration', placeholder: 'Username' }),
        el({ semantic: 'email', formContext: 'registration', placeholder: 'Email' }),
        el({ semantic: 'password', formContext: 'registration', placeholder: 'Password' }),
        el({ tag: 'button', semantic: 'submit', formContext: 'registration', text: 'Sign Up' }),
      ])
      const r = resolve('register', s)
      expect(r.actions.length).toBe(4)
      expect(r.actions[0]?.kind).toBe('username')
      expect(r.actions[1]?.kind).toBe('email')
      expect(r.actions[2]?.kind).toBe('password')
      expect(r.actions[3]?.kind).toBe('submit')
      expect(r.actions.every(a => a.confidence === 1)).toBe(true)
    })

    it('falls back when no registration context', () => {
      const s = snap([
        el({ semantic: 'email', placeholder: 'Email' }),
        el({ semantic: 'password', placeholder: 'Password' }),
        el({ tag: 'button', semantic: 'submit', text: 'Submit' }),
      ])
      const r = resolve('register', s)
      expect(r.actions.length).toBe(3)
      expect(r.actions.every(a => a.confidence === 0.8)).toBe(true)
    })
  })

  describe('checkout', () => {
    it('resolves checkout button and checkout fields', () => {
      const s = snap([
        el({ tag: 'button', semantic: 'checkout', text: 'Add to Cart' }),
        el({ semantic: 'field', formContext: 'checkout', placeholder: 'Card number' }),
        el({ semantic: 'field', formContext: 'checkout', placeholder: 'Expiry' }),
      ])
      const r = resolve('checkout', s)
      expect(r.actions.length).toBe(3)
      expect(r.actions[0]?.kind).toBe('checkout')
      expect(r.actions[1]?.kind).toBe('field')
      expect(r.actions[2]?.kind).toBe('field')
    })

    it('falls back to submit when no checkout elements', () => {
      const s = snap([
        el({ tag: 'button', semantic: 'submit', text: 'Place Order' }),
      ])
      const r = resolve('checkout', s)
      expect(r.actions.length).toBe(1)
      expect(r.actions[0]?.kind).toBe('submit')
      expect(r.actions[0]?.confidence).toBe(0.7)
    })
  })

  describe('none', () => {
    it('returns all visible enabled elements', () => {
      const s = snap([
        el({ semantic: 'email', visible: true, enabled: true }),
        el({ semantic: 'password', visible: true, enabled: true }),
        el({ semantic: 'field', visible: false, enabled: true }),
        el({ semantic: 'field', visible: true, enabled: false }),
      ])
      const r = resolve('none', s)
      expect(r.actions.length).toBe(2)
    })
  })

  describe('accuracy benchmark', () => {
    const loginSnapshot: SemanticSnapshot = {
      url: 'https://github.com/login',
      title: 'Sign in to GitHub',
      elements: [
        el({ tag: 'input', type: 'email', semantic: 'email', formContext: 'login', placeholder: 'Email address', label: 'Email address' }),
        el({ tag: 'input', type: 'password', semantic: 'password', formContext: 'login', placeholder: 'Password', label: 'Password' }),
        el({ tag: 'button', semantic: 'submit', formContext: 'login', text: 'Sign in' }),
        el({ tag: 'a', semantic: 'link', text: 'Create an account' }),
        el({ tag: 'a', semantic: 'link', text: 'Forgot password?' }),
      ],
    }

    const searchSnapshot: SemanticSnapshot = {
      url: 'https://google.com',
      title: 'Google',
      elements: [
        el({ tag: 'input', type: 'search', semantic: 'search', placeholder: 'Search Google or type a URL', ariaLabel: 'Search' }),
        el({ tag: 'button', semantic: 'search', text: 'Google Search' }),
        el({ tag: 'button', semantic: 'button', text: "I'm Feeling Lucky" }),
      ],
    }

    const registerSnapshot: SemanticSnapshot = {
      url: 'https://example.com/register',
      title: 'Create Account',
      elements: [
        el({ tag: 'input', type: 'text', semantic: 'username', formContext: 'registration', placeholder: 'Choose a username', label: 'Username' }),
        el({ tag: 'input', type: 'email', semantic: 'email', formContext: 'registration', placeholder: 'Your email', label: 'Email' }),
        el({ tag: 'input', type: 'password', semantic: 'password', formContext: 'registration', placeholder: 'Create password', label: 'Password' }),
        el({ tag: 'button', semantic: 'submit', formContext: 'registration', text: 'Sign Up' }),
      ],
    }

    const checkoutSnapshot: SemanticSnapshot = {
      url: 'https://shop.com/checkout',
      title: 'Checkout',
      elements: [
        el({ tag: 'input', type: 'text', semantic: 'field', formContext: 'checkout', placeholder: 'Card number' }),
        el({ tag: 'input', type: 'text', semantic: 'field', formContext: 'checkout', placeholder: 'Expiry date' }),
        el({ tag: 'input', type: 'text', semantic: 'field', formContext: 'checkout', placeholder: 'CVV' }),
        el({ tag: 'button', semantic: 'checkout', text: 'Place Order' }),
      ],
    }

    it('login: resolves email + password + submit', () => {
      const r = resolve('login', loginSnapshot)
      expect(r.actions.length).toBe(3)
      expect(r.actions[0]?.kind).toBe('email')
      expect(r.actions[1]?.kind).toBe('password')
      expect(r.actions[2]?.kind).toBe('submit')
      expect(r.actions.every(a => a.confidence === 1)).toBe(true)
    })

    it('search: resolves search field + search button', () => {
      const r = resolve('search', searchSnapshot)
      expect(r.actions.length).toBe(2)
      expect(r.actions[0]?.kind).toBe('search')
      expect(r.actions[1]?.kind).toBe('search')
    })

    it('register: resolves username + email + password + submit', () => {
      const r = resolve('register', registerSnapshot)
      expect(r.actions.length).toBe(4)
      expect(r.actions[0]?.kind).toBe('username')
      expect(r.actions[1]?.kind).toBe('email')
      expect(r.actions[2]?.kind).toBe('password')
      expect(r.actions[3]?.kind).toBe('submit')
    })

    it('checkout: resolves checkout button + payment fields', () => {
      const r = resolve('checkout', checkoutSnapshot)
      expect(r.actions.length).toBe(4)
      expect(r.actions[0]?.kind).toBe('checkout')
      expect(r.actions[1]?.kind).toBe('field')
      expect(r.actions[2]?.kind).toBe('field')
      expect(r.actions[3]?.kind).toBe('field')
    })

    it('disables confidence fallback when context matches', () => {
      const r = resolve('login', loginSnapshot)
      expect(r.actions.every(a => a.confidence === 1)).toBe(true)
    })
  })
})

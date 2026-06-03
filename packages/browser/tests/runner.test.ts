import { describe, it, expect, beforeEach } from 'bun:test'
import type { SemanticSnapshot, Browser } from '../src/types'
import { runTask, getMetrics, resetMetrics } from '../src/runner'

function mockBrowser(before: SemanticSnapshot, after: SemanticSnapshot, opts?: { failAction?: boolean }): Browser {
  let callCount = 0
  return {
    snapshot: async () => {
      callCount++
      return callCount === 1 ? before : after
    },
    type: async () => {
      if (opts?.failAction) throw new Error('type failed')
    },
    click: async () => {
      if (opts?.failAction) throw new Error('click failed')
    },
    waitReady: async () => true,
  } as unknown as Browser
}

function el(overrides: Record<string, unknown> = {}) {
  return {
    tag: 'input',
    type: undefined,
    text: undefined,
    placeholder: undefined,
    ariaLabel: undefined,
    label: undefined,
    semantic: 'field',
    formContext: undefined,
    visible: true,
    enabled: true,
    selector: 'input',
    ...overrides,
  }
}

beforeEach(() => {
  resetMetrics()
})

describe('Login goal', () => {
  const before: SemanticSnapshot = {
    url: 'https://example.com/login',
    title: 'Sign In',
    elements: [
      el({ semantic: 'email', formContext: 'login', selector: '#email' }),
      el({ tag: 'input', semantic: 'password', formContext: 'login', selector: '#password' }),
      el({ tag: 'button', text: 'Login', semantic: 'submit', formContext: 'login', selector: '#submit' }),
    ],
  }
  const after: SemanticSnapshot = {
    url: 'https://example.com/dashboard',
    title: 'Dashboard',
    elements: [
      el({ tag: 'button', text: 'Logout', semantic: 'button', selector: '#logout' }),
    ],
  }

  it('succeeds when email, password, submit found', async () => {
    const browser = mockBrowser(before, after)
    const result = await runTask(browser, { goal: 'login', email: 'a@b.com', password: 'secret' })
    expect(result.success).toBe(true)
    expect(result.reason).toBeUndefined()
    expect(result.verificationResult?.success).toBe(true)
    expect(result.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('returns email_field_not_found when email missing', async () => {
    const noEmail = { ...before, elements: before.elements.filter(e => e.semantic !== 'email') }
    const browser = mockBrowser(noEmail, after)
    const result = await runTask(browser, { goal: 'login', email: 'a@b.com', password: 'secret' })
    expect(result.success).toBe(false)
    expect(result.reason).toBe('email_field_not_found')
  })

  it('returns password_field_not_found when password missing', async () => {
    const noPass = { ...before, elements: before.elements.filter(e => e.semantic !== 'password') }
    const browser = mockBrowser(noPass, after)
    const result = await runTask(browser, { goal: 'login', email: 'a@b.com', password: 'secret' })
    expect(result.success).toBe(false)
    expect(result.reason).toBe('password_field_not_found')
  })

  it('returns submit_button_not_found when submit missing', async () => {
    const noSubmit = { ...before, elements: before.elements.filter(e => e.semantic !== 'submit') }
    const browser = mockBrowser(noSubmit, after)
    const result = await runTask(browser, { goal: 'login', email: 'a@b.com', password: 'secret' })
    expect(result.success).toBe(false)
    expect(result.reason).toBe('submit_button_not_found')
  })

  it('returns verification_failed when login form persists', async () => {
    const browser = mockBrowser(before, before)
    const result = await runTask(browser, { goal: 'login', email: 'a@b.com', password: 'secret' })
    expect(result.success).toBe(false)
    expect(result.reason).toBe('verification_failed')
  })

  it('returns action_failed when type throws', async () => {
    const browser = mockBrowser(before, after, { failAction: true })
    const result = await runTask(browser, { goal: 'login', email: 'a@b.com', password: 'secret' })
    expect(result.success).toBe(false)
    expect(result.reason).toBe('action_failed')
  })
})

describe('Search goal', () => {
  const before: SemanticSnapshot = {
    url: 'https://example.com',
    title: 'Home',
    elements: [
      el({ tag: 'input', semantic: 'search', formContext: 'search', selector: '#search', placeholder: 'Search...' }),
      el({ tag: 'button', text: 'Go', semantic: 'search', formContext: 'search', selector: '#go' }),
    ],
  }
  const after: SemanticSnapshot = {
    url: 'https://example.com/results?q=test',
    title: 'Search Results',
    elements: [
      el({ tag: 'div', text: '3 results found', semantic: 'field', selector: '#results' }),
    ],
  }

  it('succeeds when search field and button found', async () => {
    const browser = mockBrowser(before, after)
    const result = await runTask(browser, { goal: 'search', query: 'test query' })
    expect(result.success).toBe(true)
    expect(result.verificationResult?.success).toBe(true)
    expect(result.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('returns search_field_not_found when search input but no button', async () => {
    const noSearchEls = before.elements.filter(e => e.semantic !== 'search' || e.tag !== 'input')
    const noSearch: SemanticSnapshot = { ...before, elements: noSearchEls }
    const browser = mockBrowser(noSearch, after)
    const result = await runTask(browser, { goal: 'search', query: 'test' })
    expect(result.success).toBe(false)
    expect(result.reason).toBe('search_field_not_found')
  })
})

describe('Register goal', () => {
  const before: SemanticSnapshot = {
    url: 'https://example.com/signup',
    title: 'Create Account',
    elements: [
      el({ tag: 'input', semantic: 'username', formContext: 'registration', selector: '#username' }),
      el({ tag: 'input', semantic: 'email', formContext: 'registration', selector: '#email' }),
      el({ tag: 'input', semantic: 'password', formContext: 'registration', selector: '#password' }),
      el({ tag: 'button', text: 'Sign Up', semantic: 'submit', formContext: 'registration', selector: '#signup' }),
    ],
  }
  const after: SemanticSnapshot = {
    url: 'https://example.com/welcome',
    title: 'Welcome',
    elements: [
      el({ tag: 'h1', text: 'Welcome!', semantic: 'field', selector: '#welcome' }),
    ],
  }

  it('succeeds when all fields found', async () => {
    const browser = mockBrowser(before, after)
    const result = await runTask(browser, { goal: 'register', username: 'user1', email: 'a@b.com', password: 'secret' })
    expect(result.success).toBe(true)
    expect(result.verificationResult?.success).toBe(true)
  })

  it('returns username_field_not_found when email and username missing', async () => {
    const noUser = { ...before, elements: before.elements.filter(e => e.semantic !== 'username' && e.semantic !== 'email') }
    const browser = mockBrowser(noUser, after)
    const result = await runTask(browser, { goal: 'register', username: 'user1', email: 'a@b.com', password: 'secret' })
    expect(result.success).toBe(false)
    expect(result.reason).toBe('username_field_not_found')
  })
})

describe('Checkout goal', () => {
  const before: SemanticSnapshot = {
    url: 'https://example.com/cart',
    title: 'Shopping Cart',
    elements: [
      el({ tag: 'button', text: 'Proceed to Checkout', semantic: 'checkout', selector: '#checkout' }),
    ],
  }
  const after: SemanticSnapshot = {
    url: 'https://example.com/checkout',
    title: 'Checkout',
    elements: [
      el({ tag: 'input', semantic: 'field', formContext: 'checkout', selector: '#card' }),
    ],
  }

  it('succeeds when checkout button found', async () => {
    const browser = mockBrowser(before, after)
    const result = await runTask(browser, { goal: 'checkout' })
    expect(result.success).toBe(true)
    expect(result.verificationResult?.success).toBe(true)
  })

  it('returns no_actions_resolved when page empty', async () => {
    const noCheckout = { ...before, elements: [] }
    const browser = mockBrowser(noCheckout, after)
    const result = await runTask(browser, { goal: 'checkout' })
    expect(result.success).toBe(false)
    expect(result.reason).toBe('no_actions_resolved')
  })
})

describe('None goal (no-op)', () => {
  const before: SemanticSnapshot = {
    url: 'https://example.com',
    title: 'Home',
    elements: [el({ tag: 'button', text: 'Click', semantic: 'button', selector: '#btn' })],
  }

  it('succeeds without verification', async () => {
    const browser = mockBrowser(before, before)
    const result = await runTask(browser, { goal: 'none' })
    expect(result.success).toBe(true)
    expect(result.actions.length).toBeGreaterThan(0)
  })
})

describe('Metrics tracking', () => {
  const snap: SemanticSnapshot = {
    url: 'https://example.com',
    title: 'Page',
    elements: [
      el({ semantic: 'email', formContext: 'login', selector: '#email' }),
      el({ semantic: 'password', formContext: 'login', selector: '#password' }),
      el({ tag: 'button', text: 'Login', semantic: 'submit', formContext: 'login', selector: '#submit' }),
    ],
  }

  it('tracks success rate after multiple tasks', async () => {
    const login: SemanticSnapshot = {
      url: 'https://example.com/login', title: 'Login',
      elements: [
        el({ semantic: 'email', formContext: 'login', selector: '#e' }),
        el({ semantic: 'password', formContext: 'login', selector: '#p' }),
        el({ tag: 'button', text: 'Login', semantic: 'submit', formContext: 'login', selector: '#s' }),
      ],
    }
    const dash: SemanticSnapshot = {
      url: 'https://example.com/dash', title: 'Dash',
      elements: [el({ tag: 'button', text: 'Logout', semantic: 'button', selector: '#l' })],
    }

    const b1 = mockBrowser(login, dash)
    await runTask(b1, { goal: 'login', email: 'a@b.com', password: 'x' })

    const b2 = mockBrowser(login, login)
    await runTask(b2, { goal: 'login', email: 'a@b.com', password: 'x' })

    const m = getMetrics()
    expect(m.totalTasks).toBe(2)
    expect(m.successfulTasks).toBe(1)
    expect(m.failedTasks).toBe(1)
    expect(m.taskSuccessRate).toBe(0.5)
    expect(m.verificationFailures).toBe(1)
    expect(m.resolutionFailures).toBe(0)
    expect(m.actionFailures).toBe(0)
    expect(m.averageExecutionTime).toBeGreaterThan(0)
  })

  it('tracks resolution failures', async () => {
    const empty: SemanticSnapshot = { url: 'https://example.com', title: 'Page', elements: [] }
    const browser = mockBrowser(empty, empty)
    await runTask(browser, { goal: 'login', email: 'a@b.com', password: 'x' })
    const m = getMetrics()
    expect(m.resolutionFailures).toBe(1)
    expect(m.totalTasks).toBe(1)
  })
})

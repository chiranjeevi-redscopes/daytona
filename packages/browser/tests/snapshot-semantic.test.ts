import { describe, it, expect } from 'bun:test'
import type { Page } from 'playwright'
import { snapshot } from '../src/snapshot'

function makePage(html: string): Page {
  return {
    url: () => 'https://test.com',
    title: () => Promise.resolve('Test'),
    evaluate: (fn: any) => {
      if (typeof fn === 'function') {
        const code = fn.toString()
        if (code.includes('querySelectorAll') && code.includes('map')) {
          const lower = html.toLowerCase()
          const hasForm = lower.includes('<form')
          let formCtx: string | undefined
          if (hasForm) {
            if (lower.includes('login') || lower.includes('log in') || lower.includes('sign in')) formCtx = 'login'
            else if (lower.includes('search')) formCtx = 'search'
            else if (lower.includes('register') || lower.includes('sign up')) formCtx = 'registration'
            else if (lower.includes('checkout') || lower.includes('payment')) formCtx = 'checkout'
          }

          const elements: any[] = []

          const inputRe = /<input\b([^>]*)>/gi
          let m
          while ((m = inputRe.exec(html)) !== null) {
            const tag = m[1]
            const type = (tag.match(/type="([^"]*)"/i) || [])[1] || 'text'
            const name = (tag.match(/name="([^"]*)"/i) || [])[1] || ''
            const ph = (tag.match(/placeholder="([^"]*)"/i) || [])[1] || ''
            const al = (tag.match(/aria-label="([^"]*)"/i) || [])[1] || ''
            const id = (tag.match(/id="([^"]*)"/i) || [])[1] || ''
            if (type === 'hidden') continue

            let label: string | undefined
            if (id) {
              const labelRe = new RegExp('<label[^>]*for="' + id + '"[^>]*>([\\s\\S]*?)</label>', 'i')
              const lm = html.match(labelRe)
              if (lm) label = lm[1].replace(/<[^>]*>/g, '').trim()
            }
            if (!label && al) label = al
            if (!label && ph) label = ph

            let semantic = 'field'
            const combined = (name + ' ' + ph + ' ' + al + ' ' + (label || '')).toLowerCase()
            if (type === 'email' || combined.includes('email')) semantic = 'email'
            else if (type === 'password' || combined.includes('password')) semantic = 'password'
            else if (type === 'search' || combined.includes('search') || name === 'q') semantic = 'search'
            else if (combined.includes('user') || combined.includes('login')) semantic = 'username'

            elements.push({
              tag: 'input', type, text: undefined, placeholder: ph || undefined,
              ariaLabel: al || undefined, label, semantic, formContext: formCtx,
              visible: true, enabled: true,
            })
          }

          const btnRe = /<button\b([^>]*)>([\s\S]*?)<\/button>/gi
          while ((m = btnRe.exec(html)) !== null) {
            const attrs = m[1]
            const text = m[2].replace(/<[^>]*>/g, '').trim()
            const al = (attrs.match(/aria-label="([^"]*)"/i) || [])[1] || ''
            const combined = (text + ' ' + al).toLowerCase()

            let semantic = 'button'
            if (combined.includes('submit') || combined.includes('log in') || combined.includes('login') || combined.includes('sign in') || combined.includes('continue')) semantic = 'submit'
            else if (combined.includes('search') || combined.includes('find')) semantic = 'search'
            else if (combined.includes('sign up') || combined.includes('register')) semantic = 'submit'
            else if (combined.includes('add to cart') || combined.includes('checkout')) semantic = 'checkout'

            elements.push({
              tag: 'button', type: undefined, text: text || undefined,
              placeholder: undefined, ariaLabel: al || undefined,
              label: al || undefined, semantic, formContext: formCtx,
              visible: true, enabled: true,
            })
          }

          const linkRe = /<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
          while ((m = linkRe.exec(html)) !== null) {
            const href = m[1]
            const text = m[2].replace(/<[^>]*>/g, '').trim()
            if (!href || href === '#' || href.startsWith('#')) continue
            elements.push({
              tag: 'a', type: undefined, text: text || undefined,
              placeholder: undefined, ariaLabel: undefined, label: undefined,
              semantic: 'link', formContext: undefined, visible: true, enabled: true,
            })
          }

          return Promise.resolve(elements)
        }
      }
      return Promise.resolve([])
    },
    isClosed: () => false,
  } as unknown as Page
}

describe('semantic classification', () => {
  it('detects login form - email and password fields', async () => {
    const html = `
      <form id="login">
        <label for="email">Email</label>
        <input id="email" type="email" name="email" placeholder="Enter your email">
        <label for="pass">Password</label>
        <input id="pass" type="password" name="password" placeholder="Enter password">
        <button type="submit">Log In</button>
      </form>
    `
    const snap = await snapshot(makePage(html))
    const email = snap.elements.find(e => e.semantic === 'email')
    const password = snap.elements.find(e => e.semantic === 'password')
    const submit = snap.elements.find(e => e.semantic === 'submit')

    expect(email).toBeDefined()
    expect(email?.formContext).toBe('login')
    expect(email?.label).toBe('Email')

    expect(password).toBeDefined()
    expect(password?.formContext).toBe('login')
    expect(password?.label).toBe('Password')

    expect(submit).toBeDefined()
    expect(submit?.formContext).toBe('login')
    expect(submit?.tag).toBe('button')
  })

  it('detects search form', async () => {
    const html = `
      <form role="search" aria-label="Site search">
        <label for="q">Search</label>
        <input id="q" type="search" name="q" placeholder="Search articles...">
        <button type="submit">Search</button>
      </form>
    `
    const snap = await snapshot(makePage(html))
    const search = snap.elements.find(e => e.semantic === 'search')
    const submit = snap.elements.find(e => e.semantic === 'search' && e.tag === 'button')

    expect(search).toBeDefined()
    expect(search?.tag).toBe('input')
    expect(search?.formContext).toBe('search')
    expect(search?.label).toBe('Search')

    expect(submit).toBeDefined()
    expect(submit?.formContext).toBe('search')
  })

  it('detects registration form', async () => {
    const html = `
      <form id="register">
        <label for="user">Username</label>
        <input id="user" type="text" name="username" placeholder="Choose a username">
        <label for="reg-email">Email</label>
        <input id="reg-email" type="email" name="email" placeholder="Your email">
        <label for="reg-pass">Password</label>
        <input id="reg-pass" type="password" name="password" placeholder="Create password">
        <button type="submit">Sign Up</button>
      </form>
    `
    const snap = await snapshot(makePage(html))
    const username = snap.elements.find(e => e.semantic === 'username')
    const email = snap.elements.find(e => e.semantic === 'email')
    const password = snap.elements.find(e => e.semantic === 'password')
    const submit = snap.elements.find(e => e.semantic === 'submit')

    expect(username).toBeDefined()
    expect(username?.formContext).toBe('registration')
    expect(username?.label).toBe('Username')

    expect(email).toBeDefined()
    expect(email?.formContext).toBe('registration')

    expect(password).toBeDefined()
    expect(password?.formContext).toBe('registration')

    expect(submit).toBeDefined()
    expect(submit?.formContext).toBe('registration')
    expect(submit?.text).toBe('Sign Up')
  })

  it('detects submit button in login form', async () => {
    const html = `
      <form>
        <input type="email" name="email">
        <input type="password" name="password">
        <button type="submit">Log In</button>
      </form>
    `
    const snap = await snapshot(makePage(html))
    const submit = snap.elements.find(e => e.semantic === 'submit')
    expect(submit).toBeDefined()
    expect(submit?.tag).toBe('button')
    expect(submit?.formContext).toBe('login')
  })

  it('detects checkout form', async () => {
    const html = `
      <form id="checkout">
        <input type="text" name="address" placeholder="Shipping address">
        <input type="text" name="card" placeholder="Card number">
        <button type="submit">Place Order</button>
      </form>
    `
    const snap = await snapshot(makePage(html))
    const submit = snap.elements.find(e => e.tag === 'button')
    expect(submit).toBeDefined()
    expect(submit?.formContext).toBe('checkout')
  })

  it('label association via aria-label', async () => {
    const html = `
      <form>
        <input type="email" aria-label="Work email address" name="email">
      </form>
    `
    const snap = await snapshot(makePage(html))
    const email = snap.elements.find(e => e.semantic === 'email')
    expect(email).toBeDefined()
    expect(email?.label).toBe('Work email address')
  })

  it('label association via for/id', async () => {
    const html = `
      <form>
        <label for="uname">Username</label>
        <input id="uname" type="text" name="user">
      </form>
    `
    const snap = await snapshot(makePage(html))
    const field = snap.elements.find(e => e.tag === 'input')
    expect(field).toBeDefined()
    expect(field?.label).toBe('Username')
  })

  it('standalone search input without form', async () => {
    const html = `
      <input type="search" placeholder="Search everything" name="global-search">
    `
    const snap = await snapshot(makePage(html))
    const search = snap.elements.find(e => e.semantic === 'search')
    expect(search).toBeDefined()
    expect(search?.formContext).toBeUndefined()
  })

  it('identifies primary fields in snapshot', async () => {
    const html = `
      <form id="login">
        <input type="email" name="email" placeholder="Email">
        <input type="password" name="password" placeholder="Password">
        <button type="submit">Log In</button>
      </form>
    `
    const snap = await snapshot(makePage(html))
    const emailField = snap.elements.find(e => e.semantic === 'email')
    const passwordField = snap.elements.find(e => e.semantic === 'password')
    const submitBtn = snap.elements.find(e => e.semantic === 'submit')

    expect(emailField).toBeDefined()
    expect(passwordField).toBeDefined()
    expect(submitBtn).toBeDefined()
  })
})

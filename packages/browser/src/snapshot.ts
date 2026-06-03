import type { Page } from 'playwright'
import type { SemanticElement, SemanticSnapshot, Goal, ResolvedAction, ResolvedActions } from './types'

export async function snapshot(page: Page): Promise<SemanticSnapshot> {
  const url = page.url()
  const title = await page.title().catch(() => '')

  const elements: SemanticElement[] = await page.evaluate(() => {
    function getLabel(el: Element): string | undefined {
      const id = el.id
      if (id) {
        const label = document.querySelector('label[for="' + id + '"]')
        if (label) return (label.textContent || '').trim()
      }
      const ariaLabel = el.getAttribute('aria-label')
      if (ariaLabel) return ariaLabel.trim()
      const closestLabel = el.closest('label')
      if (closestLabel) return (closestLabel.textContent || '').trim()
      const labelledBy = el.getAttribute('aria-labelledby')
      if (labelledBy) {
        const ref = document.getElementById(labelledBy)
        if (ref) return (ref.textContent || '').trim()
      }
      return undefined
    }

    function classifyInput(input: HTMLInputElement): string {
      const type = input.type
      const name = input.name.toLowerCase()
      const ph = (input.placeholder || '').toLowerCase()
      const al = (input.getAttribute('aria-label') || '').toLowerCase()
      const lb = getLabel(input) || ''
      const lbLower = lb.toLowerCase()

      if (type === 'email' || name.includes('email') || name.includes('e-mail') || ph.includes('email') || ph.includes('e-mail') || al.includes('email') || lbLower.includes('email')) return 'email'
      if (type === 'password' || name.includes('password') || name.includes('passwd') || ph.includes('password') || ph.includes('passphrase') || al.includes('password') || lbLower.includes('password')) return 'password'
      if (type === 'search' || name === 'q' || name === 'query' || name === 'search' || ph.includes('search') || al.includes('search') || lbLower.includes('search')) return 'search'
      if (name.includes('user') || name.includes('login') || name.includes('account') || ph.includes('username') || ph.includes('user') || lbLower.includes('username')) return 'username'
      if (name.includes('phone') || name.includes('tel') || ph.includes('phone') || ph.includes('mobile') || lbLower.includes('phone')) return 'field'
      if (name.includes('address') || ph.includes('address') || lbLower.includes('address')) return 'field'
      if (type === 'checkbox') return 'checkbox'
      if (type === 'radio') return 'radio'
      return 'field'
    }

    function classifyButton(button: Element): string {
      const text = ((button.textContent || '') + ' ' + (button.getAttribute('aria-label') || '')).toLowerCase().trim()
      if (text.includes('submit') || text.includes('log in') || text.includes('login') || text.includes('sign in') || text.includes('continue')) return 'submit'
      if (text.includes('search') || text.includes('find') || text.includes('go')) return 'search'
      if (text.includes('sign up') || text.includes('register') || text.includes('create account') || text.includes('join')) return 'submit'
      if (text.includes('add to cart') || text.includes('checkout') || text.includes('buy') || text.includes('purchase')) return 'checkout'
      if (text.includes('filter') || text.includes('sort') || text.includes('apply')) return 'filter'
      return 'button'
    }

    function detectFormContext(form: HTMLFormElement): string {
      const id = (form.id || '').toLowerCase()
      const ariaLabel = (form.getAttribute('aria-label') || '').toLowerCase()
      const formText = (form.textContent || '').toLowerCase().substring(0, 500)
      const allText = id + ' ' + ariaLabel + ' ' + formText
      if (allText.includes('login') || allText.includes('log in') || allText.includes('sign in') || allText.includes('authenticate')) return 'login'
      if (allText.includes('search') || allText.includes('find') || allText.includes('query')) return 'search'
      if (allText.includes('register') || allText.includes('sign up') || allText.includes('create account') || allText.includes('new account')) return 'registration'
      if (allText.includes('checkout') || allText.includes('payment') || allText.includes('billing') || allText.includes('order')) return 'checkout'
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

    function genSelector(el: Element, idx: number): string {
      if (el.id) return '#' + el.id.replace(/"/g, '\\"')
      const tag = el.tagName.toLowerCase()
      const aria = el.getAttribute('aria-label')
      if (aria) return tag + '[aria-label="' + aria.replace(/"/g, '\\"') + '"]'
      const ph = (el as HTMLInputElement).placeholder
      if (ph) return tag + '[placeholder="' + ph.replace(/"/g, '\\"') + '"]'
      const nm = el.getAttribute('name')
      if (nm) return tag + '[name="' + nm.replace(/"/g, '\\"') + '"]'
      const parent = el.parentElement
      if (parent) {
        const sibs = Array.from(parent.children).filter(c => c.tagName === el.tagName)
        const pos = sibs.indexOf(el as HTMLElement) + 1
        return parent.tagName.toLowerCase() + ' > ' + tag + ':nth-of-type(' + pos + ')'
      }
      return 'body > ' + tag + ':nth-of-type(' + (idx + 1) + ')'
    }

    return Array.from(items).map((el, idx) => {
      const tag = el.tagName.toLowerCase()
      const inputType = (el as HTMLInputElement).type?.toLowerCase() || ''
      const isInput = tag === 'input' || tag === 'select' || tag === 'textarea'

      let semantic: string
      if (tag === 'a') {
        semantic = 'link'
      } else if (tag === 'select') {
        semantic = 'select'
      } else if (tag === 'textarea') {
        semantic = 'textarea'
      } else if (tag === 'input') {
        semantic = classifyInput(el as HTMLInputElement)
      } else {
        semantic = classifyButtonInContext(el)
      }

      let formContext: string | undefined
      if (isInput || tag === 'button' || tag === 'select' || tag === 'textarea') {
        const form = (el as HTMLElement).closest('form')
        if (form) formContext = detectFormContext(form)
      }

      const sel = genSelector(el, idx)
      return {
        tag,
        type: isInput ? inputType : undefined,
        text: (el.textContent || '').trim() || (el as HTMLInputElement).value?.trim() || (el as HTMLImageElement).alt?.trim() || undefined,
        placeholder: (el as HTMLInputElement).placeholder?.trim() || undefined,
        ariaLabel: el.getAttribute('aria-label')?.trim() || undefined,
        label: getLabel(el),
        semantic,
        formContext,
        visible: (el as HTMLElement).offsetWidth > 0 && (el as HTMLElement).offsetHeight > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden',
        enabled: !(el as HTMLInputElement).disabled && !el.hasAttribute('disabled'),
        selector: sel,
      }
    })
  }).catch(() => [])

  return { url, title, elements }
}

function pick(elements: SemanticElement[], semantic: string, formContext?: string): SemanticElement | undefined {
  if (formContext) {
    return elements.find(e => e.semantic === semantic && e.formContext === formContext && e.visible && e.enabled)
  }
  return elements.find(e => e.semantic === semantic && e.visible && e.enabled)
}

function pickAll(elements: SemanticElement[], semantic: string, formContext?: string): SemanticElement[] {
  if (formContext) {
    return elements.filter(e => e.semantic === semantic && e.formContext === formContext && e.visible && e.enabled)
  }
  return elements.filter(e => e.semantic === semantic && e.visible && e.enabled)
}

function kindFor(semantic: string): ResolvedAction['kind'] {
  if (semantic === 'email' || semantic === 'password' || semantic === 'username' || semantic === 'search' || semantic === 'submit' || semantic === 'checkout') return semantic
  return 'field'
}

function toAction(element: SemanticElement, confidence: number): ResolvedAction {
  return { kind: kindFor(element.semantic), element, confidence }
}

export function resolve(goal: Goal, snapshot: SemanticSnapshot): ResolvedActions {
  const els = snapshot.elements

  if (goal === 'none') {
    return {
      goal,
      actions: els.filter(e => e.visible && e.enabled).map(e => toAction(e, 1)),
    }
  }

  const actions: ResolvedAction[] = []

  if (goal === 'login') {
    const email = pick(els, 'email', 'login')
    if (email) actions.push(toAction(email, 1))
    const password = pick(els, 'password', 'login')
    if (password) actions.push(toAction(password, 1))
    const submit = pick(els, 'submit', 'login')
    if (submit) actions.push(toAction(submit, 1))
    if (actions.length === 0) {
      const emailAny = pick(els, 'email')
      if (emailAny) actions.push(toAction(emailAny, 0.8))
      const passAny = pick(els, 'password')
      if (passAny) actions.push(toAction(passAny, 0.8))
      const submitAny = pick(els, 'submit')
      if (submitAny) actions.push(toAction(submitAny, 0.8))
    }
  }

  if (goal === 'search') {
    const search = pick(els, 'search', 'search')
    if (search) {
      actions.push(toAction(search, 1))
    } else {
      const searchAny = pick(els, 'search')
      if (searchAny) actions.push(toAction(searchAny, 0.8))
    }
    const searchBtn = els.find(e => e.tag === 'button' && (e.semantic === 'search' || e.semantic === 'submit') && e.formContext === 'search' && e.visible && e.enabled)
      || els.find(e => e.tag === 'button' && (e.semantic === 'search' || e.semantic === 'submit') && e.visible && e.enabled)
    if (searchBtn) actions.push(toAction(searchBtn, 1))
  }

  if (goal === 'register') {
    const username = pick(els, 'username', 'registration')
    if (username) actions.push(toAction(username, 1))
    const email = pick(els, 'email', 'registration')
    if (email) actions.push(toAction(email, 1))
    const password = pick(els, 'password', 'registration')
    if (password) actions.push(toAction(password, 1))
    const submit = pick(els, 'submit', 'registration')
    if (submit) actions.push(toAction(submit, 1))
    if (actions.length === 0) {
      const uAny = pick(els, 'username')
      if (uAny) actions.push(toAction(uAny, 0.8))
      const eAny = pick(els, 'email')
      if (eAny) actions.push(toAction(eAny, 0.8))
      const pAny = pick(els, 'password')
      if (pAny) actions.push(toAction(pAny, 0.8))
      const sAny = pick(els, 'submit')
      if (sAny) actions.push(toAction(sAny, 0.8))
    }
  }

  if (goal === 'checkout') {
    const checkout = pick(els, 'checkout')
    if (checkout) actions.push(toAction(checkout, 1))
    const fields = pickAll(els, 'field', 'checkout')
    for (const f of fields) actions.push(toAction(f, 0.9))
    if (actions.length === 0) {
      const submitAny = pick(els, 'submit')
      if (submitAny) actions.push(toAction(submitAny, 0.7))
    }
  }

  return { goal, actions }
}

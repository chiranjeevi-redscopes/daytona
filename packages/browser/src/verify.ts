import type { SemanticSnapshot, Goal } from './types'

export interface VerificationResult {
  success: boolean
  confidence: number
  reason: string
}

export function verify(
  before: SemanticSnapshot,
  after: SemanticSnapshot,
  goal: Goal,
): VerificationResult {
  const beforeEls = before.elements
  const afterEls = after.elements
  const urlChanged = before.url !== after.url
  const titleChanged = before.title !== after.title

  if (goal === 'login') {
    const passwordGone = !afterEls.some(e => e.semantic === 'password')
    const formGone = !afterEls.some(e => e.formContext === 'login')
    const dashboard = afterEls.some(e => e.semantic === 'navigation' || (e.semantic === 'button' && e.text?.includes('Logout')))
    const profile = afterEls.some(e => e.semantic === 'button' && e.text?.includes('Profile'))

    let c = 0
    let r = ''
    if (passwordGone) { c += 0.3; r += 'password_field_disappeared,' }
    if (formGone) { c += 0.3; r += 'login_form_disappeared,' }
    if (dashboard) { c += 0.3; r += 'dashboard_detected,' }
    if (profile) { c += 0.1; r += 'profile_menu_detected,' }
    if (urlChanged) { c += 0.1; r += 'url_changed,' }
    if (titleChanged) { c += 0.1; r += 'title_changed,' }
    return { success: c >= 0.7, confidence: Math.min(c, 1), reason: c >= 0.7 ? r : 'login_failed' }
  }

  if (goal === 'search') {
    const searchResults = afterEls.some(e => e.formContext === 'search')
    const resultText = afterEls.some(e => e.text?.includes('results') || e.text?.includes('found'))
    const noResults = afterEls.some(e => e.text?.includes('No results'))
    const listChanged = beforeEls.length !== afterEls.length

    let c = 0
    let r = ''
    if (searchResults) { c += 0.3; r += 'search_results_detected,' }
    if (resultText && !noResults) { c += 0.3; r += 'result_count_detected,' }
    if (noResults) { c -= 0.2; r += 'no_results_message,' }
    if (listChanged) { c += 0.2; r += 'result_list_changed,' }
    if (urlChanged) { c += 0.1; r += 'url_changed,' }
    if (titleChanged) { c += 0.1; r += 'title_changed,' }
    return { success: c >= 0.7, confidence: Math.min(c, 1), reason: c >= 0.7 ? r : 'search_failed' }
  }

  if (goal === 'register') {
    const formGone = !afterEls.some(e => e.formContext === 'registration')
    const welcome = afterEls.some(e => e.text?.includes('Welcome') || e.text?.includes('Success'))
    const verify = afterEls.some(e => e.text?.includes('Verify') || e.text?.includes('Confirmation'))
    const emailExists = afterEls.some(e => e.text?.includes('Email already exists'))

    let c = 0
    let r = ''
    if (emailExists) { c -= 0.5; r += 'email_exists_error,' }
    if (formGone) { c += 0.4; r += 'registration_form_disappeared,' }
    if (welcome) { c += 0.3; r += 'welcome_page_detected,' }
    if (verify) { c += 0.2; r += 'verification_page_detected,' }
    if (urlChanged) { c += 0.1; r += 'url_changed,' }
    return { success: c >= 0.7, confidence: Math.min(c, 1), reason: c >= 0.7 ? r : 'registration_failed' }
  }

  if (goal === 'checkout') {
    const ov = afterEls.some(e => (e.text?.includes('Order') && e.text?.includes('Confirmation')) || e.text?.includes('Thank you'))
    const fv = afterEls.some(e => e.formContext === 'checkout')
    const pv = afterEls.some(e => e.semantic === 'field' && e.formContext === 'checkout')
    const pf = afterEls.some(e => e.text?.includes('Payment failed'))

    let c = 0
    let r = ''
    if (pf) { c -= 0.5; r += 'payment_failed,' }
    if (ov) { c += 0.7; r += 'order_confirmation_visible,' }
    if (fv && !ov) { c += 0.3; r += 'checkout_page_opened,' }
    if (pv && !ov) { c += 0.3; r += 'payment_form_visible,' }
    if (urlChanged) { c += 0.1; r += 'url_changed,' }
    return { success: c >= 0.5, confidence: Math.min(c, 1), reason: c >= 0.5 ? r : 'checkout_failed' }
  }

  return { success: false, confidence: 0, reason: 'unknown_goal' }
}

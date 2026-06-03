export interface NavigationResult {
  url: string
  title: string
  success: boolean
  durationMs: number
  error?: string
}

export interface BrowserConfig {
  headless?: boolean
  viewportWidth?: number
  viewportHeight?: number
  slowMo?: number
  navigationTimeout?: number
  actionTimeout?: number
}

export interface SemanticElement {
  tag: string
  type?: string
  text?: string
  placeholder?: string
  ariaLabel?: string
  label?: string
  semantic: SemanticRole
  formContext?: FormContext
  visible: boolean
  enabled: boolean
  selector?: string
}

export type SemanticRole =
  | 'email'
  | 'password'
  | 'username'
  | 'search'
  | 'submit'
  | 'navigation'
  | 'filter'
  | 'checkout'
  | 'button'
  | 'link'
  | 'field'
  | 'checkbox'
  | 'radio'
  | 'select'
  | 'textarea'

export type FormContext =
  | 'login'
  | 'search'
  | 'registration'
  | 'checkout'
  | 'generic'

export interface SemanticSnapshot {
  url: string
  title: string
  elements: SemanticElement[]
}

export type Goal = 'login' | 'search' | 'register' | 'checkout' | 'none'

export type ActionKind = 'email' | 'password' | 'username' | 'search' | 'submit' | 'checkout' | 'field'

export interface ResolvedAction {
  kind: ActionKind
  element: SemanticElement
  confidence: number
}

export interface ResolvedActions {
  goal: Goal
  actions: ResolvedAction[]
}

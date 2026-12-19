export type ProviderId = 'claude' | 'chatgpt' | 'gemini' | 'grok' | 'perplexity'
export const PROVIDERS: ProviderId[] = ['claude', 'chatgpt', 'gemini', 'grok', 'perplexity']

export type Mode = 'router' | 'council' | 'pipeline'

/** USD per 1M tokens */
export interface ModelPrice {
  input: number
  output: number
}

export interface ProviderConfig {
  enabled: boolean
  normalModel: string
  maxModel: string
  /** cheap model used for quick routing decisions (optional) */
  fastModel?: string
  prices: Record<string, ModelPrice>
}

export interface Settings {
  appName: string
  monthlyCap: number
  leadProvider: ProviderId
  providers: Record<ProviderId, ProviderConfig>
  memory: string
  /** custom picture per AI (small data URL) */
  avatars?: Partial<Record<ProviderId, string>>
  /** model names each key can use, saved when the key is tested */
  modelLists?: Partial<Record<ProviderId, string[]>>
}

export interface UsageEntry {
  id: string
  ts: number
  jobId: string
  provider: ProviderId
  model: string
  step: string
  inputTokens: number
  outputTokens: number
  cost: number
  priced: boolean
  ok: boolean
  error?: string
}

export interface PanelState {
  provider: ProviderId
  step: string
  model: string
  status: 'idle' | 'thinking' | 'done' | 'error' | 'skipped'
  text: string
  cost: number
  error?: string
}

export interface Job {
  id: string
  threadId: string
  ts: number
  mode: Mode
  max: boolean
  prompt: string
  attachments: { name: string; chars: number }[]
  panels: Record<string, PanelState>
  phase: string
  final: string
  finalBy?: ProviderId
  status: 'running' | 'done' | 'error' | 'stopped'
  error?: string
  cost: number
}

export interface Thread {
  id: string
  title: string
  ts: number
  jobIds: string[]
}

export interface RunRequest {
  threadId?: string
  prompt: string
  mode: Mode
  max: boolean
  attachments: { name: string; content: string }[]
  /** set when sending a job back for another round */
  reviseJobId?: string
  note?: string
}

export interface Estimate {
  low: number
  high: number
  monthSpent: number
  cap: number
  overCap: boolean
  missingKeys: ProviderId[]
}

export type EngineEvent =
  | { type: 'job'; job: Job }
  | { type: 'panel'; jobId: string; key: string; panel: PanelState }
  | { type: 'delta'; jobId: string; key: string; text: string }
  | { type: 'phase'; jobId: string; phase: string }
  | { type: 'final-delta'; jobId: string; text: string }
  | { type: 'threads'; threads: Thread[] }

export interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'none' | 'error'
  version?: string
  progress?: number
  message?: string
}

export const PROVIDER_INFO: Record<ProviderId, { name: string; company: string; role: string; short: string }> = {
  claude: { name: 'Claude', company: 'Anthropic', role: 'Lead & builder', short: 'Plans, builds, and puts the final answer together.' },
  chatgpt: { name: 'ChatGPT', company: 'OpenAI', role: 'Creative', short: 'Fresh ideas and alternative approaches.' },
  gemini: { name: 'Gemini', company: 'Google', role: 'Deep detail', short: 'Long documents and thorough analysis.' },
  grok: { name: 'Grok', company: 'xAI', role: "Devil's advocate", short: 'Pushes back on the plan and finds weak spots.' },
  perplexity: { name: 'Perplexity', company: 'Perplexity', role: 'Fact-checker', short: 'Checks facts against the web, with sources.' }
}

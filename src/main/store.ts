import { app, safeStorage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import type { Job, ProviderConfig, ProviderId, Settings, Thread, UsageEntry } from '../shared/types'

const dir = () => app.getPath('userData')
const file = (name: string) => path.join(dir(), name)

function readJson<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file(name), 'utf8')) as T
  } catch {
    return fallback
  }
}

const pending = new Map<string, NodeJS.Timeout>()
function writeJson(name: string, data: unknown, immediate = false) {
  const doWrite = () => {
    fs.mkdirSync(dir(), { recursive: true })
    const tmp = file(name) + '.tmp'
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2))
    fs.renameSync(tmp, file(name))
  }
  clearTimeout(pending.get(name))
  if (immediate) return doWrite()
  pending.set(name, setTimeout(doWrite, 400))
}

export const DEFAULT_SETTINGS: Settings = {
  appName: 'LAW',
  monthlyCap: 100,
  leadProvider: 'claude',
  memory: '',
  providers: {
    claude: {
      enabled: true,
      normalModel: 'claude-sonnet-5-5',
      maxModel: 'claude-fable-5-2',
      fastModel: 'claude-haiku-5-5',
      prices: {
        'claude-haiku-5-5': { input: 0.1, output: 0.5 },
        'claude-sonnet-5-5': { input: 2, output: 10 },
        'claude-opus-5-5': { input: 4, output: 20 },
        'claude-fable-5-2': { input: 8, output: 40 }
      }
    },
    chatgpt: {
      enabled: true,
      normalModel: 'gpt-6.2-sol',
      maxModel: 'gpt-6.3-astra',
      prices: {
        'gpt-6.2-sol': { input: 2, output: 10 },
        'gpt-6.3-astra': { input: 8, output: 40 }
      }
    },
    gemini: {
      enabled: true,
      normalModel: 'gemini-3.8-flash',
      maxModel: 'gemini-4-carbon',
      prices: {
        // Google's price for 3.8 Flash from Jan 1, 2027 ($0.75 / $3.75 until then).
        'gemini-3.8-flash': { input: 1.5, output: 7.5 },
        'gemini-4-carbon': { input: 4, output: 20 }
      }
    },
    grok: {
      enabled: true,
      normalModel: 'grok-4.3',
      maxModel: 'grok-4.7',
      prices: {
        'grok-4.3': { input: 1.25, output: 2.5 },
        'grok-4.7': { input: 2, output: 6 }
      }
    },
    perplexity: {
      enabled: true,
      // Agent API effort levels (see providers.ts). Perplexity reports the real
      // cost of each answer, search fees included; these prices are for estimates.
      normalModel: 'low',
      maxModel: 'high',
      prices: {
        low: { input: 0.1, output: 0.5 },
        high: { input: 1, output: 5 }
      }
    }
  }
}

/** Published prices (USD per 1M tokens, Dec 2026). Filled in automatically so you
 *  don't have to type them; anything you set yourself in Settings wins. */
const KNOWN_PRICES: Record<ProviderId, Record<string, { input: number; output: number }>> = {
  claude: {
    'claude-haiku-5-5': { input: 0.1, output: 0.5 },
    'claude-sonnet-5-5': { input: 2, output: 10 },
    'claude-opus-5-5': { input: 4, output: 20 },
    'claude-fable-5-2': { input: 8, output: 40 }
  },
  chatgpt: {
    'gpt-6.2-sol': { input: 2, output: 10 },
    'gpt-6.2-astra': { input: 8, output: 40 },
    'gpt-6.3-astra': { input: 8, output: 40 }
  },
  gemini: {
    'gemini-3.8-flash': { input: 1.5, output: 7.5 },
    'gemini-4-carbon': { input: 4, output: 20 }
  },
  grok: {
    'grok-4.20': { input: 1.25, output: 2.5 },
    'grok-4.3': { input: 1.25, output: 2.5 },
    'grok-4.6': { input: 2, output: 6 },
    'grok-4.7': { input: 2, output: 6 }
  },
  perplexity: {
    low: { input: 0.1, output: 0.5 },
    high: { input: 1, output: 5 }
  }
}

/**
 * Defaults from earlier versions. A saved choice that is still one of these was
 * never picked by the user, so it moves to the current best default.
 */
const OLD_DEFAULTS: Record<ProviderId, string[]> = {
  claude: ['claude-opus-5-5'],
  chatgpt: ['gpt-6.2-astra-pro'],
  gemini: ['gemini-4-argon'],
  grok: ['grok-4.20', 'grok-4.6'],
  perplexity: ['sonar-pro', 'sonar-reasoning-pro']
}

/** Wrong prices that earlier versions filled in and saved; replaced with the published ones. */
const STALE_PRICES: Partial<Record<ProviderId, Record<string, { input: number; output: number }>>> = {
  claude: { 'claude-fable-5-2': { input: 10, output: 50 } }
}

function withCurrentDefaults(saved: Partial<Record<ProviderId, ProviderConfig>>): Record<ProviderId, ProviderConfig> {
  const out = { ...DEFAULT_SETTINGS.providers }
  for (const p of Object.keys(out) as ProviderId[]) {
    const d = DEFAULT_SETTINGS.providers[p]
    const s = saved[p]
    const savedPrices = { ...(s?.prices ?? {}) }
    for (const [model, stale] of Object.entries(STALE_PRICES[p] ?? {})) {
      const cur = savedPrices[model]
      if (cur && cur.input === stale.input && cur.output === stale.output) delete savedPrices[model]
    }
    const prices = { ...KNOWN_PRICES[p], ...d.prices, ...savedPrices }
    if (!s) {
      out[p] = { ...d, prices }
      continue
    }
    const pick = (v: string | undefined, def: string) => (!v || OLD_DEFAULTS[p].includes(v) ? def : v)
    out[p] = {
      ...d,
      ...s,
      normalModel: pick(s.normalModel, d.normalModel),
      maxModel: pick(s.maxModel, d.maxModel),
      prices
    }
  }
  return out
}

let settings: Settings | null = null
export function getSettings(): Settings {
  if (!settings) {
    const saved = readJson<Partial<Settings>>('settings.json', {})
    settings = {
      ...DEFAULT_SETTINGS,
      ...saved,
      providers: withCurrentDefaults(saved.providers ?? {})
    }
  }
  return settings
}
export function saveSettings(next: Settings) {
  settings = next
  writeJson('settings.json', next, true)
  return next
}

// ---- API keys: encrypted with the OS keychain (Windows DPAPI / macOS Keychain) ----
type KeyFile = Partial<Record<ProviderId, string>>
function readKeys(): KeyFile {
  return readJson<KeyFile>('keys.json', {})
}
export function getKey(p: ProviderId): string | null {
  const enc = readKeys()[p]
  if (!enc) return null
  try {
    return safeStorage.decryptString(Buffer.from(enc, 'base64'))
  } catch {
    return null
  }
}
export function setKey(p: ProviderId, key: string | null) {
  const keys = readKeys()
  if (!key) delete keys[p]
  else {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is not available on this computer.')
    keys[p] = safeStorage.encryptString(key.trim()).toString('base64')
  }
  writeJson('keys.json', keys, true)
}
export function keyStatus(): Record<ProviderId, boolean> {
  const k = readKeys()
  return {
    claude: !!k.claude,
    chatgpt: !!k.chatgpt,
    gemini: !!k.gemini,
    grok: !!k.grok,
    perplexity: !!k.perplexity
  }
}

// ---- usage / spend ----
let usage: UsageEntry[] | null = null
export function getUsage(): UsageEntry[] {
  if (!usage) usage = readJson<UsageEntry[]>('usage.json', [])
  return usage
}
export function addUsage(e: UsageEntry) {
  getUsage().push(e)
  writeJson('usage.json', usage)
}
export function monthSpend(now = new Date()): number {
  const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  return getUsage()
    .filter((u) => u.ts >= start)
    .reduce((s, u) => s + u.cost, 0)
}

// ---- threads & jobs ----
let threads: Thread[] | null = null
let jobs: Record<string, Job> | null = null
export function getThreads(): Thread[] {
  if (!threads) threads = readJson<Thread[]>('threads.json', [])
  return threads
}
export function getJobs(): Record<string, Job> {
  if (!jobs) jobs = readJson<Record<string, Job>>('jobs.json', {})
  return jobs
}
export function saveThreads() {
  writeJson('threads.json', threads)
}
export function saveJob(job: Job) {
  getJobs()[job.id] = job
  writeJson('jobs.json', jobs)
}
export function deleteThread(id: string) {
  const t = getThreads().find((x) => x.id === id)
  if (!t) return
  for (const j of t.jobIds) delete getJobs()[j]
  threads = getThreads().filter((x) => x.id !== id)
  writeJson('threads.json', threads, true)
  writeJson('jobs.json', jobs, true)
}

export function flushAll() {
  for (const [, t] of pending) clearTimeout(t)
  if (threads) writeJson('threads.json', threads, true)
  if (jobs) writeJson('jobs.json', jobs, true)
  if (usage) writeJson('usage.json', usage, true)
}

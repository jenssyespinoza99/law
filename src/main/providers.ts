import type { ProviderId } from '../shared/types'

export interface CallArgs {
  provider: ProviderId
  model: string
  apiKey: string
  system: string
  prompt: string
  maxTokens: number
  signal: AbortSignal
  onDelta: (text: string) => void
}

export interface CallResult {
  text: string
  inputTokens: number
  outputTokens: number
}

const OPENAI_COMPAT: Partial<Record<ProviderId, string>> = {
  chatgpt: 'https://api.openai.com/v1',
  grok: 'https://api.x.ai/v1',
  perplexity: 'https://api.perplexity.ai'
}

/** Reads a Server-Sent Events stream and yields each `data:` payload. */
async function* sse(res: Response): AsyncGenerator<string> {
  if (!res.body) return
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let idx: number
    while ((idx = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, idx).replace(/\r$/, '')
      buf = buf.slice(idx + 1)
      if (line.startsWith('data:')) {
        const data = line.slice(5).trim()
        if (data && data !== '[DONE]') yield data
      }
    }
  }
}

async function ensureOk(res: Response, provider: ProviderId) {
  if (res.ok) return
  let detail = ''
  try {
    const body = await res.text()
    const j = JSON.parse(body)
    detail = j?.error?.message || j?.message || j?.detail || body
  } catch {
    /* ignore */
  }
  const hint =
    res.status === 401 || res.status === 403
      ? ' — check the API key in Settings.'
      : res.status === 404
        ? ' — the model name may be wrong. Pick one from the list in Settings.'
        : res.status === 429
          ? ' — rate limit or out of credits on this account.'
          : ''
  throw new Error(`${provider} ${res.status}: ${String(detail).slice(0, 300)}${hint}`)
}

async function callOpenAICompat(a: CallArgs): Promise<CallResult> {
  const base = OPENAI_COMPAT[a.provider]!
  const body: Record<string, unknown> = {
    model: a.model,
    stream: true,
    messages: [
      { role: 'system', content: a.system },
      { role: 'user', content: a.prompt }
    ]
  }
  if (a.provider === 'chatgpt') {
    body.max_completion_tokens = a.maxTokens
    body.stream_options = { include_usage: true }
  } else {
    body.max_tokens = a.maxTokens
    if (a.provider === 'grok') body.stream_options = { include_usage: true }
  }
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    signal: a.signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${a.apiKey}` },
    body: JSON.stringify(body)
  })
  await ensureOk(res, a.provider)
  let text = ''
  let inputTokens = 0
  let outputTokens = 0
  let sources: string[] = []
  for await (const data of sse(res)) {
    let j: any
    try {
      j = JSON.parse(data)
    } catch {
      continue
    }
    const delta = j?.choices?.[0]?.delta?.content
    if (delta) {
      text += delta
      a.onDelta(delta)
    }
    if (j?.usage) {
      inputTokens = j.usage.prompt_tokens ?? inputTokens
      outputTokens = j.usage.completion_tokens ?? outputTokens
    }
    if (Array.isArray(j?.search_results) && j.search_results.length) {
      sources = j.search_results.map((s: any) => (s.title ? `[${s.title}](${s.url})` : s.url))
    } else if (Array.isArray(j?.citations) && j.citations.length) {
      sources = j.citations.map((c: any) => (typeof c === 'string' ? c : c.url))
    }
  }
  if (sources.length) {
    const block = `\n\n**Sources**\n${sources.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
    text += block
    a.onDelta(block)
  }
  return { text, inputTokens, outputTokens }
}

async function callAnthropic(a: CallArgs): Promise<CallResult> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: a.signal,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': a.apiKey,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: a.model,
      max_tokens: a.maxTokens,
      stream: true,
      system: a.system,
      messages: [{ role: 'user', content: a.prompt }]
    })
  })
  await ensureOk(res, a.provider)
  let text = ''
  let inputTokens = 0
  let outputTokens = 0
  for await (const data of sse(res)) {
    let j: any
    try {
      j = JSON.parse(data)
    } catch {
      continue
    }
    if (j.type === 'message_start') {
      const u = j.message?.usage ?? {}
      inputTokens = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)
      outputTokens = u.output_tokens ?? 0
    } else if (j.type === 'content_block_delta' && j.delta?.type === 'text_delta') {
      text += j.delta.text
      a.onDelta(j.delta.text)
    } else if (j.type === 'message_delta' && j.usage) {
      outputTokens = j.usage.output_tokens ?? outputTokens
    } else if (j.type === 'error') {
      throw new Error(`claude: ${j.error?.message ?? 'stream error'}`)
    }
  }
  return { text, inputTokens, outputTokens }
}

async function callGemini(a: CallArgs): Promise<CallResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(a.model)}:streamGenerateContent?alt=sse`
  const res = await fetch(url, {
    method: 'POST',
    signal: a.signal,
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': a.apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: a.system }] },
      contents: [{ role: 'user', parts: [{ text: a.prompt }] }],
      generationConfig: { maxOutputTokens: a.maxTokens }
    })
  })
  await ensureOk(res, a.provider)
  let text = ''
  let inputTokens = 0
  let outputTokens = 0
  for await (const data of sse(res)) {
    let j: any
    try {
      j = JSON.parse(data)
    } catch {
      continue
    }
    const parts = j?.candidates?.[0]?.content?.parts ?? []
    for (const p of parts) {
      if (p.text && !p.thought) {
        text += p.text
        a.onDelta(p.text)
      }
    }
    const u = j?.usageMetadata
    if (u) {
      inputTokens = u.promptTokenCount ?? inputTokens
      outputTokens = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) || outputTokens
    }
  }
  return { text, inputTokens, outputTokens }
}

export function callModel(a: CallArgs): Promise<CallResult> {
  if (a.provider === 'claude') return callAnthropic(a)
  if (a.provider === 'gemini') return callGemini(a)
  return callOpenAICompat(a)
}

const PERPLEXITY_MODELS = ['sonar', 'sonar-pro', 'sonar-reasoning', 'sonar-reasoning-pro', 'sonar-deep-research']

/** Checks a key and returns the models it can use. */
export async function listModels(provider: ProviderId, apiKey: string): Promise<string[]> {
  const signal = AbortSignal.timeout(20000)
  if (provider === 'perplexity') {
    // No public model list endpoint: verify the key with a tiny request.
    const res = await fetch('https://api.perplexity.ai/chat/completions', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: 'sonar', max_tokens: 1, messages: [{ role: 'user', content: 'hi' }] })
    })
    await ensureOk(res, provider)
    return PERPLEXITY_MODELS
  }
  if (provider === 'claude') {
    const res = await fetch('https://api.anthropic.com/v1/models?limit=100', {
      signal,
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }
    })
    await ensureOk(res, provider)
    const j: any = await res.json()
    return (j.data ?? []).map((m: any) => m.id)
  }
  if (provider === 'gemini') {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
      signal,
      headers: { 'x-goog-api-key': apiKey }
    })
    await ensureOk(res, provider)
    const j: any = await res.json()
    return (j.models ?? [])
      .filter((m: any) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
      .map((m: any) => String(m.name).replace(/^models\//, ''))
  }
  const res = await fetch(`${OPENAI_COMPAT[provider]}/models`, {
    signal,
    headers: { Authorization: `Bearer ${apiKey}` }
  })
  await ensureOk(res, provider)
  const j: any = await res.json()
  return (j.data ?? []).map((m: any) => m.id).sort()
}

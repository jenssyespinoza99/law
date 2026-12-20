import { randomUUID } from 'node:crypto'
import {
  PROVIDER_INFO,
  PROVIDERS,
  type EngineEvent,
  type Estimate,
  type Job,
  type ModelPrice,
  type PanelState,
  type ProviderId,
  type RunRequest,
  type Thread
} from '../shared/types'
import { callModel } from './providers'
import { addUsage, getJobs, getKey, getSettings, getThreads, monthSpend, saveJob, saveThreads } from './store'

const FALLBACK_PRICE: ModelPrice = { input: 5, output: 25 }
const MAX_ATTACH_CHARS = 150_000

class CapError extends Error {}

export class Engine {
  private controllers = new Map<string, AbortController>()
  private buffers = new Map<string, { jobId: string; key: string; text: string }>()
  private flushTimer: NodeJS.Timeout | null = null

  constructor(private emit: (e: EngineEvent) => void) {}

  // ---------- helpers ----------
  activeProviders(): ProviderId[] {
    const s = getSettings()
    return PROVIDERS.filter((p) => s.providers[p].enabled && !!getKey(p))
  }

  private lead(active: ProviderId[]): ProviderId {
    const s = getSettings()
    return active.includes(s.leadProvider) ? s.leadProvider : active[0]
  }

  private modelFor(p: ProviderId, max: boolean) {
    const c = getSettings().providers[p]
    return max ? c.maxModel : c.normalModel
  }

  private price(p: ProviderId, model: string): { price: ModelPrice; priced: boolean } {
    const found = getSettings().providers[p].prices[model]
    return found ? { price: found, priced: true } : { price: FALLBACK_PRICE, priced: false }
  }

  private system(p: ProviderId, extra = '') {
    const s = getSettings()
    const info = PROVIDER_INFO[p]
    const team = PROVIDERS.map((x) => `${PROVIDER_INFO[x].name} (${PROVIDER_INFO[x].role})`).join(', ')
    return [
      `You are ${info.name}, one of five AIs working as a team inside the user's app "${s.appName}". The team: ${team}.`,
      `Your role on the team: ${info.role}. ${info.short}`,
      `Be direct and practical. No sugarcoating, no filler. Use markdown when it helps readability.`,
      s.memory.trim() ? `Shared memory about the user and their work (all five AIs see this):\n${s.memory.trim()}` : '',
      extra
    ]
      .filter(Boolean)
      .join('\n\n')
  }

  private contextFor(req: RunRequest, threadId: string, excludeJobId: string) {
    const parts: string[] = []
    const t = getThreads().find((x) => x.id === threadId)
    if (t) {
      const prev = t.jobIds
        .filter((id) => id !== excludeJobId)
        .slice(-3)
        .map((id) => getJobs()[id])
        .filter((j) => j && j.final)
      if (prev.length) {
        parts.push(
          'Earlier in this conversation:\n' +
            prev.map((j) => `User: ${j.prompt}\nTeam answer: ${j.final.slice(0, 4000)}`).join('\n---\n')
        )
      }
    }
    for (const a of req.attachments) {
      parts.push(`Attached file "${a.name}":\n\`\`\`\n${a.content.slice(0, MAX_ATTACH_CHARS)}\n\`\`\``)
    }
    return parts.join('\n\n')
  }

  private queueDelta(jobId: string, key: string, text: string) {
    const id = `${jobId}|${key}`
    const b = this.buffers.get(id)
    if (b) b.text += text
    else this.buffers.set(id, { jobId, key, text })
    if (!this.flushTimer) {
      this.flushTimer = setTimeout(() => {
        this.flushTimer = null
        for (const v of this.buffers.values()) this.emit({ type: 'delta', ...v })
        this.buffers.clear()
      }, 60)
    }
  }

  private setPanel(job: Job, key: string, panel: PanelState) {
    job.panels[key] = panel
    this.emit({ type: 'panel', jobId: job.id, key, panel })
  }

  private setPhase(job: Job, phase: string) {
    job.phase = phase
    this.emit({ type: 'phase', jobId: job.id, phase })
  }

  /** Runs one AI call, streaming into a panel, and records cost. Returns text or null on failure. */
  private async agent(
    job: Job,
    key: string,
    p: ProviderId,
    step: string,
    prompt: string,
    opts: { maxTokens: number; model?: string; system?: string; silent?: boolean }
  ): Promise<string | null> {
    const s = getSettings()
    const model = opts.model ?? this.modelFor(p, job.max)
    const ctrl = this.controllers.get(job.id)!
    const panel: PanelState = { provider: p, step, model, status: 'thinking', text: '', cost: 0 }
    if (!opts.silent) this.setPanel(job, key, panel)

    if (monthSpend() >= s.monthlyCap) {
      throw new CapError(`Monthly cap of $${s.monthlyCap.toFixed(2)} reached. Raise it in Settings to keep going.`)
    }
    const apiKey = getKey(p)
    if (!apiKey) {
      panel.status = 'error'
      panel.error = 'No API key'
      if (!opts.silent) this.setPanel(job, key, { ...panel })
      return null
    }
    try {
      const r = await callModel({
        provider: p,
        model,
        apiKey,
        system: opts.system ?? this.system(p),
        prompt,
        maxTokens: opts.maxTokens,
        signal: ctrl.signal,
        onDelta: (t) => {
          panel.text += t
          if (!opts.silent) this.queueDelta(job.id, key, t)
        }
      })
      const inTok = r.inputTokens || Math.ceil(((opts.system ?? '').length + prompt.length) / 4)
      const outTok = r.outputTokens || Math.ceil(r.text.length / 4)
      const { price, priced: inTable } = this.price(p, model)
      const priced = inTable || r.cost !== undefined
      const cost = r.cost ?? (inTok * price.input + outTok * price.output) / 1_000_000
      addUsage({
        id: randomUUID(),
        ts: Date.now(),
        jobId: job.id,
        provider: p,
        model,
        step,
        inputTokens: inTok,
        outputTokens: outTok,
        cost,
        priced,
        ok: true
      })
      job.cost += cost
      panel.text = r.text
      panel.cost = cost
      panel.status = 'done'
      if (!opts.silent) this.setPanel(job, key, { ...panel })
      saveJob(job)
      return r.text
    } catch (e: any) {
      if (ctrl.signal.aborted) {
        panel.status = 'error'
        panel.error = 'Stopped'
        if (!opts.silent) this.setPanel(job, key, { ...panel })
        throw e
      }
      panel.status = 'error'
      panel.error = String(e?.message ?? e)
      if (!opts.silent) this.setPanel(job, key, { ...panel })
      addUsage({
        id: randomUUID(),
        ts: Date.now(),
        jobId: job.id,
        provider: p,
        model,
        step,
        inputTokens: 0,
        outputTokens: 0,
        cost: 0,
        priced: true,
        ok: false,
        error: panel.error
      })
      return null
    }
  }

  // ---------- estimate ----------
  estimate(req: RunRequest): Estimate {
    const s = getSettings()
    const active = this.activeProviders()
    const missingKeys = PROVIDERS.filter((p) => s.providers[p].enabled && !getKey(p))
    const chars =
      req.prompt.length + s.memory.length + req.attachments.reduce((n, a) => n + Math.min(a.content.length, MAX_ATTACH_CHARS), 0)
    const I = 600 + chars / 4
    const O = req.max ? 6000 : 1800
    const cost = (p: ProviderId, inp: number, out: number) => {
      const { price } = this.price(p, this.modelFor(p, req.max))
      return (inp * price.input + out * price.output) / 1_000_000
    }
    let est = 0
    if (active.length) {
      const lead = this.lead(active)
      if (req.mode === 'council') {
        for (const p of active) {
          est += cost(p, I, O)
          if (active.length > 1) est += cost(p, I + active.length * O, O)
        }
        if (active.length > 1) est += cost(lead, I + 2 * active.length * O, 1.5 * O)
      } else if (req.mode === 'router') {
        est = Math.max(...active.map((p) => cost(p, I, O)))
      } else {
        const steps = Math.min(4, Math.max(2, active.length))
        est += cost(lead, I, 800)
        for (let i = 0; i < steps; i++) est += Math.max(...active.map((p) => cost(p, I + i * O, O)))
      }
    }
    const spent = monthSpend()
    return {
      low: est * 0.6,
      high: est * 1.6,
      monthSpent: spent,
      cap: s.monthlyCap,
      overCap: spent + est * 0.6 > s.monthlyCap,
      missingKeys
    }
  }

  stop(jobId: string) {
    this.controllers.get(jobId)?.abort()
  }

  // ---------- run ----------
  async run(req: RunRequest): Promise<{ jobId: string; threadId: string }> {
    const active = this.activeProviders()
    if (!active.length) throw new Error('Add at least one API key in Settings first.')

    let threadId = req.threadId
    let thread = threadId ? getThreads().find((t) => t.id === threadId) : undefined
    if (!thread) {
      thread = { id: randomUUID(), title: req.prompt.replace(/\s+/g, ' ').slice(0, 60), ts: Date.now(), jobIds: [] }
      getThreads().unshift(thread)
      threadId = thread.id
    }

    const revise = req.reviseJobId ? getJobs()[req.reviseJobId] : undefined
    const job: Job = {
      id: randomUUID(),
      threadId: thread.id,
      ts: Date.now(),
      mode: req.mode,
      max: req.max,
      prompt: revise ? `Another round${req.note ? `: ${req.note}` : ''}` : req.prompt,
      attachments: req.attachments.map((a) => ({ name: a.name, chars: a.content.length })),
      panels: {},
      phase: 'Starting',
      final: '',
      status: 'running',
      cost: 0
    }
    thread.jobIds.push(job.id)
    thread.ts = Date.now()
    getThreads().sort((a, b) => b.ts - a.ts)
    saveThreads()
    saveJob(job)
    this.emit({ type: 'threads', threads: getThreads() })
    this.emit({ type: 'job', job })

    const ctx = this.contextFor(req, thread.id, job.id)
    let task = revise
      ? `Original request: ${revise.prompt}\n\nThe team's previous answer:\n${revise.final}\n\nThe user sent it back for another round.${req.note ? ` Their feedback: ${req.note}` : ''} Improve the answer accordingly.`
      : req.prompt
    if (ctx) task = `${ctx}\n\n---\nCurrent request:\n${task}`

    this.controllers.set(job.id, new AbortController())
    ;(async () => {
      try {
        if (req.mode === 'council') await this.council(job, task, active)
        else if (req.mode === 'router') await this.router(job, task, active)
        else await this.pipeline(job, task, active)
        job.status = 'done'
        this.setPhase(job, 'Done')
      } catch (e: any) {
        if (this.controllers.get(job.id)?.signal.aborted) {
          job.status = 'stopped'
          this.setPhase(job, 'Stopped')
        } else {
          job.status = 'error'
          job.error = String(e?.message ?? e)
          this.setPhase(job, e instanceof CapError ? 'Cap reached' : 'Error')
        }
      } finally {
        this.controllers.delete(job.id)
        saveJob(job)
        this.emit({ type: 'job', job })
      }
    })()
    return { jobId: job.id, threadId: thread.id }
  }

  private finish(job: Job, text: string, by: ProviderId) {
    job.final = text
    job.finalBy = by
  }

  private async council(job: Job, task: string, active: ProviderId[]) {
    const max = job.max
    const O = max ? 12000 : 4096

    this.setPhase(job, 'Think alone')
    const r1 = await Promise.all(active.map((p) => this.agent(job, `${p}:think`, p, 'Think alone', task, { maxTokens: O })))
    const first = active.map((p, i) => ({ p, text: r1[i] })).filter((x): x is { p: ProviderId; text: string } => !!x.text)
    if (!first.length) throw new Error('Every AI failed on the first round. Check your keys and model names in Settings.')
    if (first.length === 1) {
      this.setPanel(job, 'final', { ...job.panels[`${first[0].p}:think`], step: 'Final' })
      return this.finish(job, first[0].text, first[0].p)
    }

    this.setPhase(job, 'Review')
    const fmt = (arr: { p: ProviderId; text: string }[]) =>
      arr.map((x) => `### ${PROVIDER_INFO[x.p].name} (${PROVIDER_INFO[x.p].role})\n${x.text.slice(0, 12000)}`).join('\n\n')
    const r2 = await Promise.all(
      first.map(({ p, text }) => {
        const others = first.filter((x) => x.p !== p)
        const prompt = `${task}\n\n---\nYour first answer:\n${text.slice(0, 12000)}\n\n---\nThe other team members answered on their own:\n${fmt(others)}\n\n---\nNow review. 1) Call out specific mistakes, weak spots, or missing pieces in the other answers. 2) Say what they got right that you missed. 3) Give your improved answer. Stay in your role.`
        return this.agent(job, `${p}:review`, p, 'Review', prompt, { maxTokens: O })
      })
    )
    const reviews = first.map((x, i) => ({ p: x.p, text: r2[i] })).filter((x): x is { p: ProviderId; text: string } => !!x.text)

    this.setPhase(job, 'Combine')
    const lead = this.lead(first.map((x) => x.p))
    const prompt = `${task}\n\n---\nRound 1 — each AI answered alone:\n${fmt(first)}\n\n---\nRound 2 — each AI reviewed the others and improved its answer:\n${fmt(reviews)}\n\n---\nYou are the lead. Combine the best of the team into ONE final answer for the user. Format:\n\n## Answer\n(the complete, usable answer)\n\n## Where the team agreed\n(short bullets)\n\n## Where the team split\n(short bullets naming who said what, and which side you chose and why; write "None" if no real disagreement)\n\n## Confidence\nHigh / Medium / Low — one line on why.`
    const final = await this.agent(job, 'final', lead, 'Combine', prompt, {
      maxTokens: max ? 16000 : 8000,
      system: this.system(lead, 'Right now you are acting as the team lead, merging everyone\'s work.')
    })
    if (!final) throw new Error(`${PROVIDER_INFO[lead].name} failed while combining. The individual answers are above.`)
    this.finish(job, final, lead)
  }

  private async router(job: Job, task: string, active: ProviderId[]) {
    this.setPhase(job, 'Routing')
    const s = getSettings()
    let pick: ProviderId | null = null
    let reason = ''
    const routerP: ProviderId | null = active.includes('claude') ? 'claude' : null
    if (routerP && active.length > 1) {
      const options = active.map((p) => `- ${p}: ${PROVIDER_INFO[p].role}. ${PROVIDER_INFO[p].short}`).join('\n')
      const out = await this.agent(
        job,
        'route',
        routerP,
        'Route',
        `Pick the single best AI for this request.\nOptions:\n${options}\n\nRequest:\n${task.slice(-6000)}\n\nReply with JSON only: {"provider":"<id>","reason":"<max 12 words>"}`,
        {
          maxTokens: 200,
          model: s.providers.claude.fastModel || s.providers.claude.normalModel,
          system: 'You are a fast request router. Output JSON only.',
          silent: true
        }
      ).catch(() => null)
      try {
        const j = JSON.parse((out ?? '').match(/\{[\s\S]*\}/)?.[0] ?? '{}')
        if (active.includes(j.provider)) {
          pick = j.provider
          reason = j.reason ?? ''
        }
      } catch {
        /* fall back */
      }
    }
    if (!pick) {
      const t = task.toLowerCase()
      const want: ProviderId =
        /\b(source|latest|news|today|current|price|cost of|who is|statistic|research)\b/.test(t)
          ? 'perplexity'
          : /\b(x\.com|twitter|tweet|trending)\b/.test(t)
            ? 'grok'
            : task.length > 40000
              ? 'gemini'
              : /\b(idea|brainstorm|name|slogan|creative)\b/.test(t)
                ? 'chatgpt'
                : this.lead(active)
      pick = active.includes(want) ? want : this.lead(active)
      reason = reason || 'best fit for this kind of request'
    }
    this.setPhase(job, `Routed to ${PROVIDER_INFO[pick].name} — ${reason}`)
    const text = await this.agent(job, 'final', pick, 'Answer', task, { maxTokens: job.max ? 16000 : 8000 })
    if (!text) throw new Error(job.panels.final?.error ?? `${PROVIDER_INFO[pick].name} failed.`)
    this.finish(job, text, pick)
  }

  private async pipeline(job: Job, task: string, active: ProviderId[]) {
    this.setPhase(job, 'Planning')
    const lead = this.lead(active)
    const options = active.map((p) => `- ${p}: ${PROVIDER_INFO[p].role}. ${PROVIDER_INFO[p].short}`).join('\n')
    const planText = await this.agent(
      job,
      `${lead}:plan`,
      lead,
      'Plan',
      `Break this job into 2–5 steps done in order, each by the best AI for that step. Only use these AIs:\n${options}\n\nJob:\n${task}\n\nReply with JSON only: {"steps":[{"provider":"<id>","task":"<what this step must produce>"}]}`,
      { maxTokens: 1500, model: this.modelFor(lead, false), system: 'You plan multi-step work for a team of AIs. Output JSON only.' }
    )
    let steps: { provider: ProviderId; task: string }[] = []
    try {
      const j = JSON.parse((planText ?? '').match(/\{[\s\S]*\}/)?.[0] ?? '{}')
      steps = (j.steps ?? []).filter((s: any) => active.includes(s.provider) && s.task).slice(0, 5)
    } catch {
      /* ignore */
    }
    if (!steps.length) steps = [{ provider: lead, task: 'Complete the job fully.' }]
    if (job.panels[`${lead}:plan`]) {
      const plan = steps.map((s, i) => `${i + 1}. **${PROVIDER_INFO[s.provider].name}** — ${s.task}`).join('\n')
      this.setPanel(job, `${lead}:plan`, { ...job.panels[`${lead}:plan`], text: plan })
    }

    const outputs: { p: ProviderId; task: string; text: string }[] = []
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i]
      this.setPhase(job, `Step ${i + 1} of ${steps.length} — ${PROVIDER_INFO[st.provider].name}`)
      const prev = outputs
        .map((o, k) => `### Step ${k + 1} (${PROVIDER_INFO[o.p].name}): ${o.task}\n${k >= outputs.length - 2 ? o.text : o.text.slice(0, 3000)}`)
        .join('\n\n')
      const plan = steps.map((s, k) => `${k + 1}. ${PROVIDER_INFO[s.provider].name}: ${s.task}`).join('\n')
      const isLast = i === steps.length - 1
      const prompt = `Overall job:\n${task}\n\nTeam plan:\n${plan}\n\n${prev ? `Work done so far:\n${prev}\n\n` : ''}Your step (${i + 1} of ${steps.length}): ${st.task}${isLast ? '\n\nThis is the final step: deliver the complete, finished result for the user.' : ''}`
      const text = await this.agent(job, `${st.provider}:step${i + 1}`, st.provider, `Step ${i + 1}`, prompt, {
        maxTokens: job.max ? 12000 : 6000
      })
      if (!text) throw new Error(`Step ${i + 1} (${PROVIDER_INFO[st.provider].name}) failed. Earlier steps are above.`)
      outputs.push({ p: st.provider, task: st.task, text })
    }
    const last = outputs[outputs.length - 1]
    const lastPanel = job.panels[`${last.p}:step${outputs.length}`]
    this.setPanel(job, 'final', { ...lastPanel, step: 'Final' })
    this.finish(job, last.text, last.p)
  }
}

export type { Thread }

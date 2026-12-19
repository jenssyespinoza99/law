import { useEffect, useMemo, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ArrowUp, Check, Copy, Paperclip, RotateCcw, Square, X, Zap, AlertTriangle, KeyRound } from 'lucide-react'
import { PROVIDERS, PROVIDER_INFO, type Estimate, type Job, type Mode, type PanelState, type ProviderId, type RunRequest, type Settings, type Thread } from '../../shared/types'
import { api } from '../api'
import { Badge, Button, Dot, Modal, Segmented, Switch, Textarea, cn, money, moneySmart } from '../components/ui'

const MODES: { value: Mode; label: string; title: string }[] = [
  { value: 'router', label: 'Router', title: 'The best single AI for the job answers' },
  { value: 'council', label: 'Council', title: 'All five answer alone, review each other, then the lead combines' },
  { value: 'pipeline', label: 'Pipeline', title: 'The AIs work in order, each doing one step' }
]

function Md({ text, small }: { text: string; small?: boolean }) {
  return (
    <div className={cn('md', small && 'md-sm')}>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
    </div>
  )
}

function Initial({ p, size = 28 }: { p: ProviderId; size?: number }) {
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-neutral-200"
      style={{ width: size, height: size }}
    >
      {PROVIDER_INFO[p].name[0]}
      {p === 'chatgpt' ? 'G' : ''}
    </div>
  )
}

// ---------------- Panel ----------------
function ProviderPanel({ p, entries, active }: { p: ProviderId; entries: [string, PanelState][]; active: boolean }) {
  const [sel, setSel] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const current = entries.find(([k]) => k === sel) ?? entries[entries.length - 1]
  const panel = current?.[1]
  const status = panel?.status ?? (active ? 'idle' : 'skipped')
  const cost = entries.reduce((s, [, x]) => s + x.cost, 0)

  useEffect(() => {
    const el = ref.current
    if (el && panel?.status === 'thinking' && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight
  }, [panel?.text.length, panel?.status])

  return (
    <div className={cn('flex h-[340px] min-w-0 flex-col rounded-3xl bg-card', !active && 'opacity-45')}>
      <div className="flex items-center gap-2.5 px-4 pt-4">
        <Initial p={p} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm font-semibold">
            {PROVIDER_INFO[p].name}
            <Dot status={status} />
          </div>
          <div className="truncate text-xs text-muted-foreground">{PROVIDER_INFO[p].role}</div>
        </div>
        {cost > 0 && <span className="text-xs tabular-nums text-muted-foreground">{moneySmart(cost)}</span>}
      </div>
      {entries.length > 1 && (
        <div className="flex gap-1 px-4 pt-3">
          {entries.map(([k, e]) => (
            <button
              key={k}
              onClick={() => setSel(k)}
              className={cn(
                'h-6 cursor-default rounded-full px-2.5 text-[11px] font-medium',
                (current?.[0] ?? '') === k ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {e.step}
            </button>
          ))}
        </div>
      )}
      <div ref={ref} className="mt-3 min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {!panel && <div className="pt-6 text-center text-xs text-subtle">{active ? 'Waiting…' : 'Not on this job'}</div>}
        {panel?.status === 'thinking' && !panel.text && <div className="pt-6 text-center text-xs text-muted-foreground pulse-dot">Thinking…</div>}
        {panel?.status === 'error' && (
          <div className="rounded-2xl bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">{panel.error}</div>
        )}
        {panel?.text && (
          <div className={cn(panel.status === 'thinking' && 'caret')}>
            <Md text={panel.text} small />
          </div>
        )}
      </div>
      {panel && <div className="truncate border-t border-white/[0.05] px-4 py-2 font-mono text-[10.5px] text-subtle">{panel.model}</div>}
    </div>
  )
}

// ---------------- Stepper ----------------
function Stepper({ job }: { job: Job }) {
  if (job.mode !== 'council') {
    return (
      <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
        {job.status === 'running' && <Dot status="thinking" />}
        {job.phase}
      </div>
    )
  }
  const steps = ['Think alone', 'Review', 'Combine', 'You decide']
  let idx = steps.indexOf(job.phase)
  if (job.status === 'done') idx = 3
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {steps.map((s, i) => {
        const done = idx > i || (job.status === 'done' && i === 3)
        const now = idx === i && job.status === 'running'
        return (
          <div key={s} className="flex items-center gap-1.5">
            <span
              className={cn(
                'inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium',
                now ? 'bg-primary text-primary-foreground' : done ? 'bg-muted text-foreground' : 'text-subtle'
              )}
            >
              {done && i < 3 ? <Check size={12} /> : <span className="tabular-nums">{i + 1}</span>}
              {s}
            </span>
            {i < steps.length - 1 && <span className="h-px w-4 bg-white/10" />}
          </div>
        )
      })}
      {(job.status === 'error' || job.status === 'stopped') && <Badge tone="red">{job.phase}</Badge>}
    </div>
  )
}

// ---------------- Job ----------------
function JobView({
  job,
  isLast,
  onAnotherRound
}: {
  job: Job
  isLast: boolean
  onAnotherRound: (job: Job, note: string) => void
}) {
  const [showPanels, setShowPanels] = useState(isLast || job.status === 'running')
  const [copied, setCopied] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState('')
  useEffect(() => {
    if (job.status === 'running') setShowPanels(true)
  }, [job.status])

  const byProvider = useMemo(() => {
    const m: Record<string, [string, PanelState][]> = {}
    for (const [k, v] of Object.entries(job.panels)) {
      if (k === 'final' || k === 'route') continue
      ;(m[v.provider] ??= []).push([k, v])
    }
    return m
  }, [job.panels])
  const involved = PROVIDERS.filter((p) => byProvider[p])
  const shown = job.mode === 'council' ? PROVIDERS : involved
  const final = job.panels.final
  const finalText = job.final || final?.text || ''

  return (
    <section className="space-y-4">
      <div className="flex justify-end">
        <div className="max-w-[75%] rounded-3xl bg-muted px-5 py-3 text-sm leading-relaxed whitespace-pre-wrap">
          {job.prompt}
          {job.attachments.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {job.attachments.map((a) => (
                <Badge key={a.name} tone="outline">
                  <Paperclip size={11} /> {a.name}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge>{MODES.find((m) => m.value === job.mode)?.label}</Badge>
        {job.max && (
          <Badge tone="amber">
            <Zap size={11} /> Max
          </Badge>
        )}
        <div className="ml-1">
          <Stepper job={job} />
        </div>
        <div className="flex-1" />
        <span className="text-xs tabular-nums text-muted-foreground">{money(job.cost)}</span>
        {shown.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setShowPanels((v) => !v)}>
            {showPanels ? 'Hide team' : 'Show team'}
          </Button>
        )}
      </div>

      {showPanels && shown.length > 0 && (
        <div className={cn('grid gap-3', shown.length >= 5 ? 'grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5' : shown.length >= 3 ? 'grid-cols-2 xl:grid-cols-3' : 'grid-cols-1 md:grid-cols-2')}>
          {shown.map((p) => (
            <ProviderPanel key={p} p={p} entries={byProvider[p] ?? []} active={!!byProvider[p] || job.status === 'running'} />
          ))}
        </div>
      )}

      {(finalText || final?.status === 'thinking' || final?.status === 'error') && (
        <div className="rounded-3xl bg-card p-6">
          <div className="mb-4 flex items-center gap-2.5">
            {final && <Initial p={final.provider} />}
            <div>
              <div className="text-sm font-semibold">{job.mode === 'council' ? 'Team answer' : 'Answer'}</div>
              <div className="text-xs text-muted-foreground">
                {final ? `${job.mode === 'council' ? 'Combined by' : 'From'} ${PROVIDER_INFO[final.provider].name}` : ''}
              </div>
            </div>
          </div>
          {final?.status === 'error' ? (
            <div className="rounded-2xl bg-red-500/10 p-4 text-sm text-red-200">{final.error}</div>
          ) : (
            <div className={cn(final?.status === 'thinking' && 'caret')}>
              <Md text={finalText || '…'} />
            </div>
          )}
          {job.status !== 'running' && finalText && (
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-4">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  navigator.clipboard.writeText(finalText)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1500)
                }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />} {copied ? 'Copied' : 'Copy'}
              </Button>
              {isLast && (
                <Button size="sm" variant="ghost" onClick={() => setNoteOpen((v) => !v)}>
                  <RotateCcw size={14} /> Another round
                </Button>
              )}
            </div>
          )}
          {noteOpen && (
            <div className="mt-3 flex gap-2">
              <input
                autoFocus
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onAnotherRound(job, note)
                    setNoteOpen(false)
                    setNote('')
                  }
                }}
                placeholder="What should the team fix or push further? (optional)"
                className="h-9 flex-1 rounded-full bg-input px-4 text-sm outline-none placeholder:text-subtle"
              />
              <Button
                variant="primary"
                size="md"
                onClick={() => {
                  onAnotherRound(job, note)
                  setNoteOpen(false)
                  setNote('')
                }}
              >
                Send back
              </Button>
            </div>
          )}
        </div>
      )}

      {job.status === 'error' && job.error && !final?.error && (
        <div className="flex items-start gap-2 rounded-2xl bg-red-500/10 p-4 text-sm text-red-200">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /> {job.error}
        </div>
      )}
    </section>
  )
}

// ---------------- Workspace ----------------
export default function Workspace({
  thread,
  jobs,
  settings,
  keys,
  onThread,
  goSettings
}: {
  thread: Thread | null
  jobs: Record<string, Job>
  settings: Settings
  keys: Record<ProviderId, boolean>
  onThread: (id: string) => void
  goSettings: () => void
}) {
  const [text, setText] = useState('')
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem('law.mode') as Mode) || 'council')
  const [max, setMax] = useState(false)
  const [files, setFiles] = useState<{ name: string; content: string }[]>([])
  const [est, setEst] = useState<Estimate | null>(null)
  const [confirm, setConfirm] = useState<RunRequest | null>(null)
  const [err, setErr] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const threadJobs = (thread?.jobIds ?? []).map((id) => jobs[id]).filter(Boolean) as Job[]
  const running = threadJobs.find((j) => j.status === 'running')
  const activeCount = PROVIDERS.filter((p) => keys[p] && settings.providers[p].enabled).length

  useEffect(() => localStorage.setItem('law.mode', mode), [mode])

  const req = (): RunRequest => ({ threadId: thread?.id, prompt: text.trim(), mode, max, attachments: files })

  useEffect(() => {
    const t = setTimeout(() => api().estimate(req()).then(setEst).catch(() => null), 250)
    return () => clearTimeout(t)
  }, [text, mode, max, files, settings])

  // keep scrolled to bottom while streaming
  const totalLen = threadJobs.reduce((n, j) => n + Object.values(j.panels).reduce((m, p) => m + p.text.length, 0), 0)
  useEffect(() => {
    const el = scroller.current
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 240) el.scrollTop = el.scrollHeight
  }, [totalLen, threadJobs.length])
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [thread?.id])

  async function addFiles(list: FileList | File[]) {
    const out: { name: string; content: string }[] = []
    for (const f of Array.from(list)) {
      if (f.size > 3_000_000) {
        setErr(`${f.name} is too big (max 3 MB of text).`)
        continue
      }
      const content = await f.text()
      if (content.includes('\u0000')) {
        setErr(`${f.name} isn't a text file. For now LAW reads text, code, CSV, JSON and markdown files.`)
        continue
      }
      out.push({ name: f.name, content })
    }
    setFiles((prev) => [...prev, ...out])
  }

  async function launch(r: RunRequest) {
    setErr('')
    try {
      const { threadId } = await api().run(r)
      setText('')
      setFiles([])
      if (!thread) onThread(threadId)
    } catch (e: any) {
      setErr(String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    }
  }

  async function send(r = req()) {
    if (running) return
    if (!r.prompt && !r.reviseJobId) return
    if (activeCount === 0) return setErr('Add at least one API key in Settings first.')
    const e = await api().estimate(r)
    if (e.overCap) return setErr(`This could push you past your ${money(e.cap, 0)} monthly cap (${money(e.monthSpent)} spent). Raise the cap in Settings to run it.`)
    if (r.max) return setConfirm(r)
    launch(r)
  }

  const estText = est && est.high > 0 ? `≈ ${moneySmart(est.low)}–${moneySmart(est.high)}` : ''

  return (
    <div className="flex h-full flex-col">
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1500px] space-y-10 px-8 py-8">
          {threadJobs.length === 0 && (
            <div className="mx-auto max-w-2xl pt-[8vh] text-center">
              <h1 className="text-3xl font-semibold tracking-tight">What are we working on?</h1>
              <p className="mt-2 text-muted-foreground">Five minds, one answer. Pick a mode below and send it to the team.</p>
              <div className="mt-8 grid grid-cols-5 gap-2">
                {PROVIDERS.map((p) => {
                  const on = keys[p] && settings.providers[p].enabled
                  return (
                    <button
                      key={p}
                      onClick={on ? undefined : goSettings}
                      className={cn('cursor-default rounded-3xl bg-card p-4 text-left transition-colors', !on && 'hover:bg-[#1c1c1c]')}
                    >
                      <div className="flex items-center justify-between">
                        <Initial p={p} size={26} />
                        <Dot status={on ? 'ready' : 'off'} />
                      </div>
                      <div className="mt-3 text-sm font-semibold">{PROVIDER_INFO[p].name}</div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{on ? PROVIDER_INFO[p].role : 'Add key'}</div>
                    </button>
                  )
                })}
              </div>
              {activeCount === 0 && (
                <Button variant="primary" className="mt-6" onClick={goSettings}>
                  <KeyRound size={15} /> Add your API keys
                </Button>
              )}
            </div>
          )}
          {threadJobs.map((j, i) => (
            <JobView
              key={j.id}
              job={j}
              isLast={i === threadJobs.length - 1}
              onAnotherRound={(job, note) =>
                send({ threadId: job.threadId, prompt: job.prompt, mode: job.mode, max: job.max, attachments: [], reviseJobId: job.id, note })
              }
            />
          ))}
        </div>
      </div>

      {/* Composer */}
      <div className="shrink-0 px-8 pb-6">
        <div
          className={cn('mx-auto max-w-4xl rounded-3xl bg-card p-3 transition-colors', dragOver && 'ring-1 ring-white/30')}
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files)
          }}
        >
          {err && (
            <div className="mb-2 flex items-start gap-2 rounded-2xl bg-red-500/10 px-4 py-2.5 text-[13px] text-red-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span className="flex-1">{err}</span>
              <button onClick={() => setErr('')} className="text-red-300/70 hover:text-red-200">
                <X size={14} />
              </button>
            </div>
          )}
          {files.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5 px-1">
              {files.map((f, i) => (
                <Badge key={i} tone="outline">
                  <Paperclip size={11} /> {f.name}
                  <button onClick={() => setFiles(files.filter((_, k) => k !== i))} className="hover:text-foreground">
                    <X size={11} />
                  </button>
                </Badge>
              ))}
            </div>
          )}
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            rows={3}
            placeholder={thread ? 'Follow up with the team…' : 'Give the team a job…'}
            className="bg-transparent focus:bg-transparent"
          />
          <div className="flex flex-wrap items-center gap-2 px-1 pt-1">
            <input ref={fileInput} type="file" multiple hidden onChange={(e) => e.target.files && addFiles(e.target.files)} />
            <Button size="icon" variant="ghost" title="Attach text files" onClick={() => fileInput.current?.click()}>
              <Paperclip size={16} />
            </Button>
            <Segmented value={mode} options={MODES} onChange={setMode} />
            <label className="ml-1 flex h-8 items-center gap-2 rounded-full px-2 text-[13px] font-medium" title="Every AI switches to its top model">
              <Switch checked={max} onChange={setMax} />
              <span className={cn('flex items-center gap-1', max ? 'text-amber-300' : 'text-muted-foreground')}>
                <Zap size={13} /> Max
              </span>
            </label>
            <div className="flex-1" />
            {estText && <span className="text-xs tabular-nums text-muted-foreground">{estText}</span>}
            {running ? (
              <Button variant="secondary" size="icon" title="Stop" onClick={() => api().stop(running.id)}>
                <Square size={13} fill="currentColor" />
              </Button>
            ) : (
              <Button variant="primary" size="icon" title="Send (Enter)" disabled={!text.trim()} onClick={() => send()}>
                <ArrowUp size={16} />
              </Button>
            )}
          </div>
        </div>
      </div>

      <Modal open={!!confirm} onClose={() => setConfirm(null)}>
        {confirm && <MaxConfirm req={confirm} onCancel={() => setConfirm(null)} onRun={() => (launch(confirm), setConfirm(null))} />}
      </Modal>
    </div>
  )
}

function MaxConfirm({ req, onCancel, onRun }: { req: RunRequest; onCancel: () => void; onRun: () => void }) {
  const [e, setE] = useState<Estimate | null>(null)
  useEffect(() => {
    api().estimate(req).then(setE)
  }, [req])
  return (
    <div>
      <div className="flex items-center gap-2 text-amber-300">
        <Zap size={18} />
        <h3 className="text-[17px] font-semibold tracking-tight text-foreground">Run in Max Mode?</h3>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">Every AI switches to its top model. That's stronger but costs more per job.</p>
      <div className="mt-5 space-y-3 rounded-2xl bg-white/[0.03] p-4 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Estimated cost</span>
          <span className="font-semibold tabular-nums">{e ? `${money(e.low)} – ${money(e.high)}` : '…'}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Spent this month</span>
          <span className="tabular-nums">{e ? money(e.monthSpent) : '…'}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Monthly cap</span>
          <span className="tabular-nums">{e ? money(e.cap, 0) : '…'}</span>
        </div>
      </div>
      <div className="mt-6 flex flex-col gap-2">
        <Button variant="primary" onClick={onRun}>
          Run Max Mode
        </Button>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

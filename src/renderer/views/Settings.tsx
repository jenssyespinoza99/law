import { useEffect, useRef, useState } from 'react'
import { Check, Eye, EyeOff, Loader2, Trash2, X } from 'lucide-react'
import { PROVIDERS, PROVIDER_INFO, type ProviderConfig, type ProviderId, type Settings } from '../../shared/types'
import { api } from '../api'
import { getTheme, setTheme, type Theme } from '../theme'
import { Avatar, imageToAvatar } from '../components/Avatar'
import { Badge, Button, Card, CardTitle, Input, Label, Select, Switch } from '../components/ui'

const KEY_HELP: Record<ProviderId, string> = {
  claude: 'console.anthropic.com → API Keys',
  chatgpt: 'platform.openai.com → API keys',
  gemini: 'aistudio.google.com → Get API key',
  grok: 'console.x.ai → API Keys',
  perplexity: 'console.perplexity.ai → API Keys'
}

function PriceInput({ value, onChange }: { value: number | undefined; onChange: (v: number) => void }) {
  return (
    <Input
      type="number"
      step="0.01"
      min="0"
      value={value ?? ''}
      placeholder="—"
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
      className="h-8 w-[72px] px-3 text-right tabular-nums"
    />
  )
}

function ModelPicker({ value, models, onChange }: { value: string; models: string[]; onChange: (v: string) => void }) {
  const [custom, setCustom] = useState(false)
  if (!models.length || custom) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <Input value={value} onChange={(e) => onChange(e.target.value.trim())} placeholder="model name" className="h-8 px-3 font-mono text-[12.5px]" />
        {models.length > 0 && (
          <button onClick={() => setCustom(false)} className="shrink-0 px-1 text-[11px] text-muted-foreground hover:text-foreground">
            List
          </button>
        )}
      </div>
    )
  }
  const options = models.includes(value) || !value ? models : [value, ...models]
  return (
    <Select
      value={value}
      onChange={(v) => (v === '__custom__' ? setCustom(true) : onChange(v))}
      options={[
        ...options.map((m) => ({ value: m, label: models.includes(m) ? m : `${m} (not on your key's list)` })),
        { value: '__custom__', label: 'Type a name…' }
      ]}
      className="h-8 min-w-0 flex-1 px-3 font-mono text-[12.5px]"
    />
  )
}

function ProviderCard({
  p,
  cfg,
  hasKey,
  onCfg,
  onKeys,
  hasAvatar,
  onAvatar,
  savedModels,
  onModels
}: {
  p: ProviderId
  cfg: ProviderConfig
  hasKey: boolean
  hasAvatar: boolean
  onAvatar: (dataUrl: string | null) => void
  savedModels: string[]
  onModels: (list: string[]) => void
  onCfg: (c: ProviderConfig) => void
  onKeys: (k: Record<ProviderId, boolean>) => void
}) {
  const [key, setKey] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const models = savedModels

  // Load the model list by itself, so you pick from a dropdown instead of typing names.
  useEffect(() => {
    if (hasKey && savedModels.length === 0) test()
  }, [hasKey])

  async function saveKey() {
    if (!key.trim()) return
    setBusy(true)
    setMsg(null)
    try {
      onKeys(await api().setKey(p, key.trim()))
      setKey('')
      await test()
    } catch (e: any) {
      setMsg({ ok: false, text: clean(e) })
    } finally {
      setBusy(false)
    }
  }
  async function test() {
    setBusy(true)
    setMsg(null)
    try {
      const list = await api().testKey(p)
      onModels(list)
      setMsg({ ok: true, text: `Connected. ${list.length} models available.` })
    } catch (e: any) {
      setMsg({ ok: false, text: clean(e) })
    } finally {
      setBusy(false)
    }
  }

  const setPrice = (model: string, field: 'input' | 'output', v: number) =>
    onCfg({ ...cfg, prices: { ...cfg.prices, [model]: { ...{ input: 0, output: 0 }, ...cfg.prices[model], [field]: v } } })

  return (
    <Card>
      <div className="mb-5 flex items-start gap-4">
        <div className="group relative flex flex-col items-center gap-1.5">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (!f) return
              try {
                onAvatar(await imageToAvatar(f))
                setMsg({ ok: true, text: 'Picture updated.' })
              } catch (err: any) {
                setMsg({ ok: false, text: clean(err) })
              }
            }}
          />
          <button type="button" title="Pick a picture for this AI" onClick={() => fileRef.current?.click()} className="rounded-full">
            <Avatar p={p} size={48} className="ring-1 ring-white/10 transition-opacity group-hover:opacity-80" />
          </button>
          <button type="button" onClick={() => fileRef.current?.click()} className="text-[11px] text-muted-foreground hover:text-foreground">
            {hasAvatar ? 'Change' : 'Add photo'}
          </button>
          {hasAvatar && (
            <button
              type="button"
              title="Remove picture"
              onClick={() => onAvatar(null)}
              className="absolute -right-1 -top-1 hidden h-5 w-5 items-center justify-center rounded-full bg-neutral-700 text-neutral-200 group-hover:flex"
            >
              <X size={11} />
            </button>
          )}
        </div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-[17px] font-semibold tracking-tight">{PROVIDER_INFO[p].name}</h3>
            {hasKey ? <Badge tone="green">Key saved</Badge> : <Badge tone="outline">No key</Badge>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {PROVIDER_INFO[p].company} · {PROVIDER_INFO[p].role}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          On the team <Switch checked={cfg.enabled} onChange={(v) => onCfg({ ...cfg, enabled: v })} />
        </label>
      </div>

      <Label hint={KEY_HELP[p]}>API key</Label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input
            type={show ? 'text' : 'password'}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && saveKey()}
            placeholder={hasKey ? '•••••••••••• saved — paste a new one to replace' : 'Paste your key'}
            className="pr-10"
          />
          <button onClick={() => setShow((v) => !v)} className="absolute right-3 top-2 text-subtle hover:text-foreground">
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
        <Button variant="primary" onClick={saveKey} disabled={!key.trim() || busy}>
          Save
        </Button>
        {hasKey && (
          <>
            <Button variant="outline" onClick={test} disabled={busy}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : 'Test'}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              title="Remove key"
              onClick={async () => {
                if (confirm(`Remove the ${PROVIDER_INFO[p].name} key?`)) onKeys(await api().setKey(p, null))
              }}
            >
              <Trash2 size={15} />
            </Button>
          </>
        )}
      </div>
      {msg && (
        <p className={`mt-2 flex items-center gap-1.5 text-xs ${msg.ok ? 'text-emerald-300' : 'text-red-300'}`}>
          {msg.ok && <Check size={12} />} {msg.text}
        </p>
      )}


      <div className="mt-6 grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-3 text-sm">
        <span className="text-xs text-muted-foreground">Model</span>
        <span className="w-[72px] text-right text-xs text-muted-foreground">In $/1M</span>
        <span className="w-[72px] text-right text-xs text-muted-foreground">Out $/1M</span>
        {(['normalModel', 'maxModel'] as const).map((field) => (
          <div key={field} className="contents">
            <div className="flex min-w-0 items-center gap-2">
              <span className="w-11 shrink-0 text-xs font-medium text-muted-foreground">{field === 'normalModel' ? 'Normal' : 'Max'}</span>
              <ModelPicker value={cfg[field]} models={models} onChange={(v) => onCfg({ ...cfg, [field]: v })} />
            </div>
            <PriceInput value={cfg.prices[cfg[field]]?.input} onChange={(v) => setPrice(cfg[field], 'input', v)} />
            <PriceInput value={cfg.prices[cfg[field]]?.output} onChange={(v) => setPrice(cfg[field], 'output', v)} />
          </div>
        ))}
      </div>
      {models.length === 0 && hasKey && <p className="mt-3 text-xs text-subtle">Press Test to load the models your key can use, then pick them from the list.</p>}
      {(['normalModel', 'maxModel'] as const).some((f) => cfg[f] && !cfg.prices[cfg[f]]) && (
        <p className="mt-3 text-xs text-amber-300/90">Add the price for this model so spending is tracked exactly. Until then LAW estimates high ($5 in / $25 out).</p>
      )}
    </Card>
  )
}

const clean = (e: any) => String(e?.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export default function SettingsView({
  settings,
  keys,
  onSettings,
  onKeys
}: {
  settings: Settings
  keys: Record<ProviderId, boolean>
  onSettings: (s: Settings) => void
  onKeys: (k: Record<ProviderId, boolean>) => void
}) {
  const save = (s: Settings) => api().saveSettings(s).then(onSettings)
  const [checking, setChecking] = useState(false)
  const [theme, setThemeState] = useState<Theme>(getTheme())

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-5xl space-y-4 px-8 py-8">
        <Card>
          <CardTitle sub="Your keys are encrypted on this PC with Windows' secure storage. They never go into the code or leave this computer except to call each AI. Click an AI's picture to give it your own image.">General</CardTitle>
          <div className="grid grid-cols-4 gap-4">
            <div>
              <Label>Monthly cap ($)</Label>
              <Input
                type="number"
                min="1"
                step="5"
                value={settings.monthlyCap}
                onChange={(e) => save({ ...settings, monthlyCap: Math.max(1, parseFloat(e.target.value) || 1) })}
              />
            </div>
            <div>
              <Label>Team lead</Label>
              <Select
                value={settings.leadProvider}
                onChange={(v) => save({ ...settings, leadProvider: v as ProviderId })}
                options={PROVIDERS.map((p) => ({ value: p, label: PROVIDER_INFO[p].name }))}
              />
            </div>
            <div>
              <Label>Theme</Label>
              <Select
                value={theme}
                onChange={(v) => {
                  setTheme(v as Theme)
                  setThemeState(v as Theme)
                }}
                options={[
                  { value: 'dark', label: 'Dark' },
                  { value: 'light', label: 'Light' },
                  { value: 'system', label: 'Match Windows' }
                ]}
              />
            </div>
            <div>
              <Label>Updates</Label>
              <Button
                variant="outline"
                className="w-full"
                disabled={checking}
                onClick={async () => {
                  setChecking(true)
                  await api().checkUpdate()
                  setTimeout(() => setChecking(false), 1500)
                }}
              >
                {checking ? <Loader2 size={14} className="animate-spin" /> : null} Check for updates
              </Button>
              <button onClick={() => api().openLogs()} className="mt-2 w-full text-center text-xs text-muted-foreground hover:text-foreground">
                Open log folder
              </button>
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {PROVIDERS.map((p) => (
            <ProviderCard
              key={p}
              p={p}
              cfg={settings.providers[p]}
              hasKey={keys[p]}
              onKeys={onKeys}
              hasAvatar={!!settings.avatars?.[p]}
              savedModels={settings.modelLists?.[p] ?? []}
              onModels={(list) => save({ ...settings, modelLists: { ...(settings.modelLists ?? {}), [p]: list } })}
              onAvatar={(url) => {
                const avatars = { ...(settings.avatars ?? {}) }
                if (url) avatars[p] = url
                else delete avatars[p]
                save({ ...settings, avatars })
              }}
              onCfg={(c) => save({ ...settings, providers: { ...settings.providers, [p]: c } })}
            />
          ))}
        </div>
        <p className="px-2 pb-4 text-xs text-subtle">
          Prices are what LAW uses to track spending. They're preset from each company's published rates; if a company changes its pricing, update the number here. Perplexity also charges a small per-search fee that isn't counted in tokens.
        </p>
      </div>
    </div>
  )
}

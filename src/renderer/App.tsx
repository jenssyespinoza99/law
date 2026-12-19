import { useCallback, useEffect, useMemo, useState } from 'react'
import { Activity, Brain, LayoutGrid, Plus, Settings as SettingsIcon, Trash2, Wallet, Download } from 'lucide-react'
import type { EngineEvent, Job, ProviderId, Settings, Thread, UpdateStatus, UsageEntry } from '../shared/types'
import { api } from './api'
import { Wordmark } from './components/Logo'
import { AvatarContext } from './components/Avatar'
import { Button, Progress, cn, money } from './components/ui'
import Workspace from './views/Workspace'
import SettingsView from './views/Settings'
import SpendingView from './views/Spending'
import ActivityView from './views/Activity'
import MemoryView from './views/Memory'

export type View = 'workspace' | 'activity' | 'spending' | 'memory' | 'settings'

export default function App() {
  const [view, setView] = useState<View>('workspace')
  const [settings, setSettings] = useState<Settings | null>(null)
  const [keys, setKeys] = useState<Record<ProviderId, boolean> | null>(null)
  const [threads, setThreads] = useState<Thread[]>([])
  const [threadId, setThreadId] = useState<string | null>(null)
  const [jobs, setJobs] = useState<Record<string, Job>>({})
  const [usage, setUsage] = useState<UsageEntry[]>([])
  const [update, setUpdate] = useState<UpdateStatus>({ state: 'idle' })
  const [version, setVersion] = useState('')

  const refreshUsage = useCallback(() => api().getUsage().then(setUsage), [])

  useEffect(() => {
    const law = api()
    law.getSettings().then(setSettings)
    law.keyStatus().then(setKeys)
    law.getThreads().then(setThreads)
    law.version().then(setVersion)
    law.updateStatus().then(setUpdate)
    refreshUsage()
    const offU = law.onUpdate(setUpdate)
    const off = law.onEngine((e: EngineEvent) => {
      if (e.type === 'threads') return setThreads(e.threads)
      setJobs((prev) => {
        if (e.type === 'job') return { ...prev, [e.job.id]: e.job }
        const j = prev[e.jobId]
        if (!j) return prev
        if (e.type === 'phase') return { ...prev, [j.id]: { ...j, phase: e.phase } }
        if (e.type === 'panel') return { ...prev, [j.id]: { ...j, panels: { ...j.panels, [e.key]: e.panel } } }
        if (e.type === 'delta') {
          const p = j.panels[e.key]
          if (!p) return prev
          return { ...prev, [j.id]: { ...j, panels: { ...j.panels, [e.key]: { ...p, text: p.text + e.text } } } }
        }
        return prev
      })
      if (e.type === 'job' && e.job.status !== 'running') refreshUsage()
      if (e.type === 'panel' && e.panel.status === 'done') refreshUsage()
    })
    return () => {
      off()
      offU()
    }
  }, [refreshUsage])

  // load jobs for the opened thread
  const thread = threads.find((t) => t.id === threadId) ?? null
  useEffect(() => {
    if (!thread) return
    const missing = thread.jobIds.filter((id) => !jobs[id])
    if (missing.length) api().getJobs(missing).then((list) => setJobs((p) => ({ ...p, ...Object.fromEntries(list.map((j) => [j.id, j])) })))
  }, [thread?.id, thread?.jobIds.length])

  const monthSpent = useMemo(() => {
    const d = new Date()
    const start = new Date(d.getFullYear(), d.getMonth(), 1).getTime()
    return usage.filter((u) => u.ts >= start).reduce((s, u) => s + u.cost, 0)
  }, [usage])

  if (!settings || !keys) return <div className="h-full bg-background" />

  const nav: { id: View; label: string; icon: typeof Activity }[] = [
    { id: 'workspace', label: 'Workspace', icon: LayoutGrid },
    { id: 'activity', label: 'Activity', icon: Activity },
    { id: 'spending', label: 'Spending', icon: Wallet },
    { id: 'memory', label: 'Memory', icon: Brain },
    { id: 'settings', label: 'Settings', icon: SettingsIcon }
  ]
  const isMac = api().platform === 'darwin'

  return (
    <AvatarContext.Provider value={settings.avatars ?? {}}>
    <div className="flex h-full">
      {/* Sidebar */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-white/[0.06] bg-[#0c0c0c]">
        <div className={cn('drag flex h-11 shrink-0 items-center', isMac ? 'pl-20' : 'pl-5')}>{!isMac && <Wordmark />}</div>
        {isMac && (
          <div className="px-5 pb-2">
            <Wordmark />
          </div>
        )}
        <div className="px-3 pt-3">
          <Button
            variant="primary"
            className="w-full"
            onClick={() => {
              setThreadId(null)
              setView('workspace')
            }}
          >
            <Plus size={16} /> New job
          </Button>
        </div>
        <nav className="mt-4 space-y-0.5 px-3">
          {nav.map((n) => (
            <button
              key={n.id}
              onClick={() => setView(n.id)}
              className={cn(
                'flex h-9 w-full cursor-default items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors',
                view === n.id ? 'bg-muted text-foreground' : 'text-neutral-300 hover:bg-white/[0.04]'
              )}
            >
              <n.icon size={16} strokeWidth={1.8} className="text-neutral-400" />
              {n.label}
            </button>
          ))}
        </nav>

        <div className="mt-6 px-6 text-xs font-medium text-subtle">Recent</div>
        <div className="mt-2 min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
          {threads.length === 0 && <div className="px-3 py-2 text-[13px] text-subtle">No jobs yet</div>}
          {threads.map((t) => (
            <div
              key={t.id}
              onClick={() => {
                setThreadId(t.id)
                setView('workspace')
              }}
              className={cn(
                'group flex h-9 cursor-default items-center gap-2 rounded-xl px-3 text-[13px] transition-colors',
                t.id === threadId && view === 'workspace' ? 'bg-muted text-foreground' : 'text-neutral-400 hover:bg-white/[0.04] hover:text-neutral-200'
              )}
            >
              <span className="min-w-0 flex-1 truncate">{t.title || 'Untitled'}</span>
              <button
                title="Delete"
                onClick={(e) => {
                  e.stopPropagation()
                  if (confirm('Delete this conversation?')) {
                    api().deleteThread(t.id).then(setThreads)
                    if (threadId === t.id) setThreadId(null)
                  }
                }}
                className="hidden h-6 w-6 items-center justify-center rounded-md text-neutral-500 hover:text-red-300 group-hover:flex"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>

        <div className="space-y-2 p-3">
          {update.state === 'ready' && (
            <div className="rounded-2xl bg-card p-4">
              <div className="text-[13px] font-medium">Update ready</div>
              <div className="mt-0.5 text-xs text-muted-foreground">Version {update.version} is downloaded.</div>
              <Button variant="primary" size="sm" className="mt-3 w-full" onClick={() => api().installUpdate()}>
                <Download size={14} /> Restart to update
              </Button>
            </div>
          )}
          {update.state === 'downloading' && (
            <div className="rounded-2xl bg-card p-4 text-xs text-muted-foreground">
              Downloading update {update.version}… {Math.round(update.progress ?? 0)}%
              <Progress value={update.progress ?? 0} className="mt-2" />
            </div>
          )}
          {update.state === 'error' && (
            <div className="rounded-2xl bg-card p-4 text-xs text-muted-foreground">
              <div className="text-[13px] font-medium text-foreground">Update didn't finish</div>
              <div className="mt-0.5 line-clamp-2" title={update.message}>{update.message}</div>
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="secondary" className="flex-1" onClick={() => api().checkUpdate()}>
                  Try again
                </Button>
                <Button size="sm" variant="ghost" onClick={() => api().openLogs()}>
                  Logs
                </Button>
              </div>
            </div>
          )}
          <button onClick={() => setView('spending')} className="block w-full cursor-default rounded-2xl bg-card p-4 text-left transition-colors hover:bg-[#1c1c1c]">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>This month</span>
              <span>cap {money(settings.monthlyCap, 0)}</span>
            </div>
            <div className="mt-1 text-lg font-semibold tracking-tight">{money(monthSpent)}</div>
            <Progress value={(monthSpent / Math.max(1, settings.monthlyCap)) * 100} className="mt-2" />
          </button>
          <div className="px-1 text-[11px] text-subtle">LAW v{version}</div>
        </div>
      </aside>

      {/* Main */}
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="drag flex h-11 shrink-0 items-center border-b border-white/[0.06] px-6 pr-40 text-sm text-muted-foreground">
          <span className="truncate">
            {view === 'workspace' ? thread?.title ?? 'New job' : nav.find((n) => n.id === view)?.label}
          </span>
        </header>
        <div className="min-h-0 flex-1">
          {view === 'workspace' && (
            <Workspace
              key={threadId ?? 'new'}
              thread={thread}
              jobs={jobs}
              settings={settings}
              keys={keys}
              onThread={setThreadId}
              goSettings={() => setView('settings')}
            />
          )}
          {view === 'settings' && <SettingsView settings={settings} keys={keys} onSettings={setSettings} onKeys={setKeys} />}
          {view === 'spending' && <SpendingView usage={usage} settings={settings} />}
          {view === 'activity' && <ActivityView usage={usage} />}
          {view === 'memory' && <MemoryView settings={settings} onSettings={setSettings} />}
        </div>
      </main>
    </div>
    </AvatarContext.Provider>
  )
}

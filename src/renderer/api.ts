import type { EngineEvent, Estimate, Job, ProviderId, RunRequest, Settings, Thread, UpdateStatus, UsageEntry } from '../shared/types'

export interface LawApi {
  platform: string
  getSettings(): Promise<Settings>
  saveSettings(s: Settings): Promise<Settings>
  keyStatus(): Promise<Record<ProviderId, boolean>>
  setKey(p: ProviderId, key: string | null): Promise<Record<ProviderId, boolean>>
  testKey(p: ProviderId): Promise<string[]>
  getUsage(): Promise<UsageEntry[]>
  getThreads(): Promise<Thread[]>
  deleteThread(id: string): Promise<Thread[]>
  getJobs(ids: string[]): Promise<Job[]>
  estimate(req: RunRequest): Promise<Estimate>
  run(req: RunRequest): Promise<{ jobId: string; threadId: string }>
  stop(jobId: string): Promise<void>
  version(): Promise<string>
  openLogs(): Promise<string>
  setTheme(t: 'dark' | 'light'): Promise<void>
  updateStatus(): Promise<UpdateStatus>
  checkUpdate(): Promise<unknown>
  installUpdate(): Promise<void>
  onEngine(cb: (e: EngineEvent) => void): () => void
  onUpdate(cb: (u: UpdateStatus) => void): () => void
}

declare global {
  interface Window {
    law: LawApi
  }
}

export const api = () => window.law

import { contextBridge, ipcRenderer } from 'electron'

const invoke = (ch: string, ...args: unknown[]) => ipcRenderer.invoke(ch, ...args)
const on = (ch: string, cb: (payload: any) => void) => {
  const fn = (_e: unknown, payload: any) => cb(payload)
  ipcRenderer.on(ch, fn)
  return () => ipcRenderer.removeListener(ch, fn)
}

contextBridge.exposeInMainWorld('law', {
  platform: process.platform,
  getSettings: () => invoke('settings:get'),
  saveSettings: (s: unknown) => invoke('settings:save', s),
  keyStatus: () => invoke('keys:status'),
  setKey: (p: string, key: string | null) => invoke('keys:set', p, key),
  testKey: (p: string) => invoke('keys:test', p),
  getUsage: () => invoke('usage:get'),
  getThreads: () => invoke('threads:get'),
  deleteThread: (id: string) => invoke('threads:delete', id),
  getJobs: (ids: string[]) => invoke('jobs:get', ids),
  estimate: (req: unknown) => invoke('engine:estimate', req),
  run: (req: unknown) => invoke('engine:run', req),
  stop: (jobId: string) => invoke('engine:stop', jobId),
  version: () => invoke('app:version'),
  openLogs: () => invoke('app:openLogs'),
  setTheme: (t: string) => invoke('app:theme', t),
  updateStatus: () => invoke('update:status'),
  checkUpdate: () => invoke('update:check'),
  installUpdate: () => invoke('update:install'),
  onEngine: (cb: (e: any) => void) => on('engine', cb),
  onUpdate: (cb: (u: any) => void) => on('update', cb)
})

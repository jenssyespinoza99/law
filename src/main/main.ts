import { app, BrowserWindow, ipcMain, shell } from 'electron'
import path from 'node:path'
import { autoUpdater } from 'electron-updater'
import { Engine } from './engine'
import { listModels } from './providers'
import {
  deleteThread,
  flushAll,
  getJobs,
  getKey,
  getSettings,
  getThreads,
  getUsage,
  keyStatus,
  saveSettings,
  setKey
} from './store'
import type { EngineEvent, ProviderId, RunRequest, Settings, UpdateStatus } from '../shared/types'

app.setAppUserModelId('com.jenssy.law')
let win: BrowserWindow | null = null

const send = (channel: string, payload: unknown) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}
const engine = new Engine((e: EngineEvent) => send('engine', e))

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0a0a0a',
    title: 'LAW',
    icon: path.join(__dirname, '../build/icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform === 'darwin' ? true : { color: '#0a0a0a', symbolColor: '#a1a1a1', height: 44 },
    trafficLightPosition: { x: 16, y: 15 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.once('ready-to-show', () => win?.show())
  // Links open in the real browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) {
      e.preventDefault()
      if (/^https?:/.test(url)) shell.openExternal(url)
    }
  })
  win.loadFile(path.join(__dirname, 'renderer/index.html'))
}

// ---------- IPC ----------
ipcMain.handle('settings:get', () => getSettings())
ipcMain.handle('settings:save', (_e, s: Settings) => saveSettings(s))
ipcMain.handle('keys:status', () => keyStatus())
ipcMain.handle('keys:set', (_e, p: ProviderId, key: string | null) => {
  setKey(p, key)
  return keyStatus()
})
ipcMain.handle('keys:test', async (_e, p: ProviderId) => {
  const key = getKey(p)
  if (!key) throw new Error('No key saved yet.')
  return listModels(p, key)
})
ipcMain.handle('usage:get', () => getUsage())
ipcMain.handle('threads:get', () => getThreads())
ipcMain.handle('threads:delete', (_e, id: string) => {
  deleteThread(id)
  return getThreads()
})
ipcMain.handle('jobs:get', (_e, ids: string[]) => ids.map((id) => getJobs()[id]).filter(Boolean))
ipcMain.handle('engine:estimate', (_e, req: RunRequest) => engine.estimate(req))
ipcMain.handle('engine:run', (_e, req: RunRequest) => engine.run(req))
ipcMain.handle('engine:stop', (_e, jobId: string) => engine.stop(jobId))
ipcMain.handle('app:version', () => app.getVersion())

// ---------- auto-update (GitHub Releases) ----------
let updateStatus: UpdateStatus = { state: 'idle' }
const setUpdate = (u: UpdateStatus) => {
  updateStatus = u
  send('update', u)
}
ipcMain.handle('update:status', () => updateStatus)
ipcMain.handle('update:check', () => (app.isPackaged ? autoUpdater.checkForUpdates().catch(() => null) : null))
ipcMain.handle('update:install', () => {
  flushAll()
  autoUpdater.quitAndInstall()
})

function initUpdater() {
  if (!app.isPackaged) return
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => setUpdate({ state: 'checking' }))
  autoUpdater.on('update-available', (i) => setUpdate({ state: 'downloading', version: i.version, progress: 0 }))
  autoUpdater.on('update-not-available', () => setUpdate({ state: 'none' }))
  autoUpdater.on('download-progress', (p) => setUpdate({ ...updateStatus, state: 'downloading', progress: p.percent }))
  autoUpdater.on('update-downloaded', (i) => setUpdate({ state: 'ready', version: i.version }))
  autoUpdater.on('error', (e) => setUpdate({ state: 'error', message: String(e?.message ?? e) }))
  autoUpdater.checkForUpdates().catch(() => null)
  setInterval(() => autoUpdater.checkForUpdates().catch(() => null), 1000 * 60 * 60 * 3)
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()
else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  app.whenReady().then(() => {
    createWindow()
    initUpdater()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('before-quit', flushAll)
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

import { app, BrowserWindow, ipcMain, shell } from 'electron'
import path from 'node:path'
import { autoUpdater } from 'electron-updater'
import log from 'electron-log/main'
import { Engine } from './engine'
import { bubbleVisible, destroyBubble, hideBubble, initBubble, setBubbleState, showBubble } from './bubble'
import { listModels } from './providers'
import { destroyTray, floatingIconOn, initTray, setTrayStatus } from './tray'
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

// ---------- logging: everything goes to %APPDATA%/LAW/logs/main.log ----------
log.initialize()
log.transports.file.maxSize = 5 * 1024 * 1024
log.info(`LAW ${app.getVersion()} starting on ${process.platform} ${process.arch}`)
process.on('uncaughtException', (e) => log.error('uncaughtException', e))
process.on('unhandledRejection', (e) => log.error('unhandledRejection', e))
app.on('child-process-gone', (_e, d) => log.error('child-process-gone', d))
let win: BrowserWindow | null = null

const send = (channel: string, payload: unknown) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}
// Track running Councils so the tray and the floating icon can show progress and a "finished" state.
const running = new Set<string>()
const engine = new Engine((e: EngineEvent) => {
  send('engine', e)
  if (e.type !== 'job') return
  const wasRunning = running.size > 0
  if (e.job.status === 'running') running.add(e.job.id)
  else running.delete(e.job.id)
  const hidden = !win || win.isDestroyed() || !win.isVisible()
  if (running.size > 0) {
    setBubbleState('working')
    setTrayStatus('working', hidden)
  } else if (wasRunning) {
    setBubbleState(bubbleVisible() ? 'done' : 'idle')
    setTrayStatus(hidden ? 'done' : 'idle', hidden)
  }
})
const preloadPath = () => path.join(__dirname, 'preload.js')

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
    // LAW lives in the tray by the clock, not on the taskbar (see tray.ts).
    skipTaskbar: process.platform === 'win32',
    show: false,
    webPreferences: {
      preload: preloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.once('ready-to-show', () => win?.show())
  // Minimizing hides LAW to the tray, plus the floating icon if it's turned on (see bubble.ts).
  win.on('minimize', () => {
    if (!win || win.isDestroyed()) return
    win.hide()
    if (floatingIconOn()) showBubble(preloadPath())
  })
  win.on('show', () => {
    hideBubble()
    if (running.size === 0) setTrayStatus('idle', false)
  })
  win.on('closed', () => {
    win = null
    destroyBubble()
  })
  // If the window's page ever crashes, log it and bring it back instead of leaving a dead window.
  win.webContents.on('render-process-gone', (_e, d) => {
    log.error('render-process-gone', d)
    if (d.reason !== 'clean-exit' && win && !win.isDestroyed()) setTimeout(() => win?.reload(), 500)
  })
  win.on('unresponsive', () => log.warn('window unresponsive'))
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
ipcMain.handle('app:theme', (_e, t: 'dark' | 'light') => {
  if (!win || win.isDestroyed()) return
  const light = t === 'light'
  win.setBackgroundColor(light ? '#f4f4f4' : '#0a0a0a')
  if (process.platform !== 'darwin') {
    try {
      win.setTitleBarOverlay({ color: light ? '#f4f4f4' : '#0a0a0a', symbolColor: light ? '#525252' : '#a1a1a1', height: 44 })
    } catch {
      /* not supported on this platform */
    }
  }
})
ipcMain.handle('app:openLogs', () => shell.openPath(path.dirname(log.transports.file.getFile().path)))

// ---------- auto-update (GitHub Releases) ----------
let updateStatus: UpdateStatus = { state: 'idle' }
const setUpdate = (u: UpdateStatus) => {
  updateStatus = u
  send('update', u)
}
ipcMain.handle('update:status', () => updateStatus)
ipcMain.handle('update:check', () => {
  if (!app.isPackaged || updateStatus.state === 'downloading' || updateStatus.state === 'ready') return null
  return autoUpdater.checkForUpdates().then(() => null).catch((e) => {
    log.warn('manual update check failed', e)
    return null
  })
})
let installing = false
ipcMain.handle('update:install', () => {
  if (installing) return
  installing = true
  log.info('installing update')
  flushAll()
  // Close the window first so nothing holds files open, then install silently and reopen LAW.
  setImmediate(() => {
    app.removeAllListeners('window-all-closed')
    BrowserWindow.getAllWindows().forEach((w) => w.destroy())
    autoUpdater.quitAndInstall(true, true)
  })
})

function initUpdater() {
  if (!app.isPackaged) return
  autoUpdater.logger = log
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  // Full downloads are more reliable than patching the old installer piece by piece.
  autoUpdater.disableDifferentialDownload = true
  let lastSent = 0
  autoUpdater.on('checking-for-update', () => setUpdate({ state: 'checking' }))
  autoUpdater.on('update-available', (i) => setUpdate({ state: 'downloading', version: i.version, progress: 0 }))
  autoUpdater.on('update-not-available', () => setUpdate({ state: 'none' }))
  autoUpdater.on('download-progress', (p) => {
    const now = Date.now()
    if (now - lastSent < 500 && p.percent < 100) return
    lastSent = now
    setUpdate({ ...updateStatus, state: 'downloading', progress: p.percent })
  })
  autoUpdater.on('update-downloaded', (i) => setUpdate({ state: 'ready', version: i.version }))
  autoUpdater.on('error', (e) => {
    log.error('updater error', e)
    setUpdate({ state: 'error', message: String(e?.message ?? e) })
  })
  const check = () => {
    if (updateStatus.state === 'downloading' || updateStatus.state === 'ready') return
    autoUpdater.checkForUpdates().catch((e) => log.warn('update check failed', e))
  }
  setTimeout(check, 5000)
  setInterval(check, 1000 * 60 * 60 * 3)
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) app.quit()
else {
  let bubbleCtl: { showMain: () => void } | null = null
  app.on('second-instance', () => bubbleCtl?.showMain())
  app.whenReady().then(() => {
    createWindow()
    bubbleCtl = initBubble({ getMain: () => win, preload: preloadPath(), onQuit: () => app.quit() })
    initTray({
      open: () => bubbleCtl?.showMain(),
      toggle: () => {
        if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) win.hide()
        else bubbleCtl?.showMain()
      },
      quit: () => app.quit()
    })
    initUpdater()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
}

app.on('before-quit', () => {
  flushAll()
  destroyTray()
})
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

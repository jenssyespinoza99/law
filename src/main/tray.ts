import { Menu, Tray, app, nativeImage } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

// LAW lives in the system tray (by the clock) instead of the taskbar.
// Left-click the tray icon to show or hide LAW; right-click for the menu.

export type TrayStatus = 'idle' | 'working' | 'done'

let tray: Tray | null = null
let status: TrayStatus = 'idle'
let ctl: { toggle: () => void; open: () => void; quit: () => void } | null = null

// The floating icon (mini mode) is optional; it's off unless turned on from the tray menu.
const prefsFile = () => path.join(app.getPath('userData'), 'tray.json')
let floating: boolean | null = null
export function floatingIconOn(): boolean {
  if (floating === null) {
    try {
      floating = !!JSON.parse(fs.readFileSync(prefsFile(), 'utf8')).floatingIcon
    } catch {
      floating = false
    }
  }
  return floating
}
function setFloating(on: boolean) {
  floating = on
  try {
    fs.writeFileSync(prefsFile(), JSON.stringify({ floatingIcon: on }))
  } catch {
    /* not fatal: the choice just won't be remembered */
  }
}

const TOOLTIP: Record<TrayStatus, string> = {
  idle: 'LAW',
  working: 'LAW: the Council is working…',
  done: 'LAW: your answer is ready'
}

function buildMenu() {
  if (!tray || !ctl) return
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open LAW', click: ctl.open },
      { type: 'separator' },
      {
        label: 'Show floating icon when minimized',
        type: 'checkbox',
        checked: floatingIconOn(),
        click: (item) => setFloating(item.checked)
      },
      { type: 'separator' },
      { label: 'Quit LAW', click: ctl.quit }
    ])
  )
}

export function initTray(c: { toggle: () => void; open: () => void; quit: () => void }) {
  ctl = c
  const icon = nativeImage.createFromPath(path.join(__dirname, '../build/icon.png')).resize({ width: 32, height: 32 })
  tray = new Tray(icon)
  tray.setToolTip(TOOLTIP[status])
  tray.on('click', () => ctl?.toggle())
  tray.on('balloon-click', () => ctl?.open())
  buildMenu()
}

/** Update the tray tooltip. When a Council finishes while LAW is hidden, show a notification. */
export function setTrayStatus(s: TrayStatus, windowHidden: boolean) {
  const finished = status === 'working' && s === 'done'
  status = s
  tray?.setToolTip(TOOLTIP[s])
  if (finished && windowHidden && tray && process.platform === 'win32') {
    tray.displayBalloon({ title: 'LAW', content: 'Your answer is ready. Click to open.', iconType: 'info' })
  }
}

export function destroyTray() {
  tray?.destroy()
  tray = null
}

import { BrowserWindow, Menu, app, ipcMain, nativeImage, screen } from 'electron'
import path from 'node:path'

// Mini mode: when LAW is minimized it shrinks into a small floating LAW icon that stays
// on top of other windows. Drag it anywhere; click it to bring LAW back.
// While a Council is running the icon shows a spinning ring, and a green dot when it finishes.

const SIZE = 84 // window size; the icon itself is 64px with room for its shadow and ring

export type BubbleState = 'idle' | 'working' | 'done'

let bubble: BrowserWindow | null = null
let state: BubbleState = 'idle'
let position: { x: number; y: number } | null = null
let dragStart: { mx: number; my: number; wx: number; wy: number } | null = null

function page(iconUrl: string) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>
  html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden;user-select:none}
  .wrap{position:absolute;inset:10px;border-radius:50%;cursor:pointer}
  .icon{position:absolute;inset:0;border-radius:50%;background:#0a0a0a url(${iconUrl}) center/cover no-repeat;
    box-shadow:0 4px 14px rgba(0,0,0,.45),0 0 0 1px rgba(255,255,255,.12);transition:transform .12s ease}
  .wrap:hover .icon{transform:scale(1.06)}
  .wrap:active .icon{transform:scale(.96)}
  .ring{position:absolute;inset:-5px;border-radius:50%;border:2.5px solid transparent;display:none}
  body.working .ring{display:block;border-top-color:#a78bfa;border-right-color:#a78bfa;animation:spin 1s linear infinite}
  .dot{position:absolute;top:0;right:0;width:15px;height:15px;border-radius:50%;background:#22c55e;
    box-shadow:0 0 0 2.5px #0a0a0a;display:none}
  body.done .dot{display:block;animation:pop .35s ease}
  @keyframes spin{to{transform:rotate(360deg)}}
  @keyframes pop{0%{transform:scale(0)}70%{transform:scale(1.25)}100%{transform:scale(1)}}
</style></head><body>
<div class="wrap" id="w" title="LAW: click to open, drag to move, right-click for more"><div class="ring"></div><div class="icon"></div><div class="dot"></div></div>
<script>
  const b = window.law.bubble, w = document.getElementById('w');
  let down = null, moved = false;
  w.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    down = { x: e.screenX, y: e.screenY }; moved = false;
    w.setPointerCapture(e.pointerId); b.dragStart(e.screenX, e.screenY);
  });
  w.addEventListener('pointermove', (e) => {
    if (!down) return;
    if (Math.abs(e.screenX - down.x) + Math.abs(e.screenY - down.y) > 4) moved = true;
    if (moved) b.dragMove(e.screenX, e.screenY);
  });
  w.addEventListener('pointerup', () => { if (down && !moved) b.open(); down = null; b.dragEnd(); });
  w.addEventListener('contextmenu', (e) => { e.preventDefault(); b.menu(); });
  b.onState((s) => { document.body.className = s; });
</script></body></html>`
}

function defaultPosition() {
  const wa = screen.getPrimaryDisplay().workArea
  return { x: wa.x + wa.width - SIZE - 24, y: wa.y + wa.height - SIZE - 24 }
}

// Keep the icon on a screen if displays changed since it was placed.
function onScreen(p: { x: number; y: number }) {
  const wa = screen.getDisplayNearestPoint({ x: p.x + SIZE / 2, y: p.y + SIZE / 2 }).workArea
  return {
    x: Math.min(Math.max(p.x, wa.x), wa.x + wa.width - SIZE),
    y: Math.min(Math.max(p.y, wa.y), wa.y + wa.height - SIZE)
  }
}

function create(preload: string) {
  const icon = nativeImage.createFromPath(path.join(__dirname, '../build/icon.png')).resize({ width: 128, height: 128 })
  const p = onScreen(position ?? defaultPosition())
  bubble = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    x: p.x,
    y: p.y,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    show: false,
    title: 'LAW',
    webPreferences: { preload, contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  bubble.setAlwaysOnTop(true, 'floating')
  bubble.on('closed', () => (bubble = null))
  bubble.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  bubble.webContents.on('will-navigate', (e) => e.preventDefault())
  bubble.webContents.once('did-finish-load', () => bubble?.webContents.send('bubble:state', state))
  bubble.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page(icon.toDataURL())))
}

export function initBubble(opts: { getMain: () => BrowserWindow | null; preload: string; onQuit: () => void }) {
  const showMain = () => {
    hideBubble()
    const w = opts.getMain()
    if (!w || w.isDestroyed()) return
    if (w.isMinimized()) w.restore()
    w.show()
    w.focus()
  }

  ipcMain.on('bubble:open', showMain)
  ipcMain.on('bubble:dragStart', (_e, mx: number, my: number) => {
    if (!bubble) return
    const [wx, wy] = bubble.getPosition()
    dragStart = { mx, my, wx, wy }
  })
  ipcMain.on('bubble:dragMove', (_e, mx: number, my: number) => {
    if (!bubble || !dragStart) return
    const x = Math.round(dragStart.wx + mx - dragStart.mx)
    const y = Math.round(dragStart.wy + my - dragStart.my)
    bubble.setBounds({ x, y, width: SIZE, height: SIZE })
  })
  ipcMain.on('bubble:dragEnd', () => {
    dragStart = null
    if (!bubble) return
    const [x, y] = bubble.getPosition()
    position = onScreen({ x, y })
    bubble.setBounds({ ...position, width: SIZE, height: SIZE })
  })
  ipcMain.on('bubble:menu', () => {
    if (!bubble) return
    Menu.buildFromTemplate([
      { label: 'Open LAW', click: showMain },
      { type: 'separator' },
      { label: 'Quit LAW', click: opts.onQuit }
    ]).popup({ window: bubble })
  })

  return { showMain }
}

export function showBubble(preload: string) {
  if (!bubble || bubble.isDestroyed()) create(preload)
  bubble?.showInactive()
}

export function hideBubble() {
  bubble?.hide()
  // Opening LAW counts as seeing the finished answer.
  if (state === 'done') setBubbleState('idle')
}

export function setBubbleState(s: BubbleState) {
  state = s
  if (bubble && !bubble.isDestroyed()) bubble.webContents.send('bubble:state', s)
}

export function bubbleVisible() {
  return !!bubble && !bubble.isDestroyed() && bubble.isVisible()
}

export function destroyBubble() {
  if (bubble && !bubble.isDestroyed()) bubble.destroy()
  bubble = null
}

app.on('before-quit', destroyBubble)

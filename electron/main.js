const { app, BrowserWindow, ipcMain, dialog, protocol, net, shell, nativeImage } = require('electron')
const path = require('path')
const fs = require('fs/promises')
const { pathToFileURL } = require('url')

protocol.registerSchemesAsPrivileged([
  { scheme: 'sfx', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: true } }
])

const EXT = new Set(['.mp3', '.wav', '.ogg', '.flac', '.m4a', '.aac', '.opus'])
const libFile = () => path.join(app.getPath('userData'), 'library.json')
let root = ''

async function walk(dir, out) {
  let ents
  try { ents = await fs.readdir(dir, { withFileTypes: true }) } catch { return }
  for (const e of ents) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) await walk(p, out)
    else if (EXT.has(path.extname(e.name).toLowerCase())) {
      const st = await fs.stat(p).catch(() => null)
      const rel = path.relative(root, p).split(path.sep)
      out.push({
        path: p,
        name: path.basename(e.name, path.extname(e.name)),
        folder: rel.length > 1 ? rel[0] : '',
        ext: path.extname(e.name).slice(1).toLowerCase(),
        size: st ? st.size : 0,
        mtime: st ? st.mtimeMs : 0
      })
    }
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1240, height: 800, minWidth: 900, minHeight: 600,
    backgroundColor: '#11121a', icon: path.join(__dirname, '../build/icon.png'), autoHideMenuBar: true, title: 'SFX Shelf',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true }
  })
  if (app.isPackaged) win.loadFile(path.join(__dirname, '../dist/index.html'))
  else win.loadURL('http://localhost:5173')
}

app.whenReady().then(() => {
  // Serves local audio files to the UI, but only from the chosen library folder.
  protocol.handle('sfx', async (req) => {
    const p = new URL(req.url).searchParams.get('p')
    if (!p || !root || !path.resolve(p).startsWith(root)) return new Response('', { status: 403 })
    const r = await net.fetch(pathToFileURL(p).toString(), { headers: req.headers })
    const h = new Headers(r.headers)
    h.set('access-control-allow-origin', '*')
    return new Response(r.body, { status: r.status, headers: h })
  })

  ipcMain.handle('pick', async () => {
    const r = await dialog.showOpenDialog({ properties: ['openDirectory'] })
    return r.canceled ? null : r.filePaths[0]
  })
  ipcMain.handle('scan', async (_e, folder) => {
    root = path.resolve(folder)
    const out = []
    await walk(root, out)
    return out
  })
  ipcMain.handle('load', async () => {
    try {
      const lib = JSON.parse(await fs.readFile(libFile(), 'utf8'))
      if (lib.folder) root = path.resolve(lib.folder)
      return lib
    } catch { return { folder: '', meta: {} } }
  })
  ipcMain.handle('save', (_e, lib) => fs.writeFile(libFile(), JSON.stringify(lib)))
  ipcMain.on('reveal', (_e, p) => shell.showItemInFolder(p))
  ipcMain.on('drag', (e, p) => {
    const icon = nativeImage.createFromDataURL('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGElEQVQ4jWNgGAWjYBSMglEwCkbBKBgFAAAEEAAB0a3jTwAAAABJRU5ErkJggg==')
    e.sender.startDrag({ file: p, icon })
  })

  createWindow()
})
app.on('window-all-closed', () => app.quit())

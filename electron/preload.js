const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('sfx', {
  pick: () => ipcRenderer.invoke('pick'),
  scan: (f) => ipcRenderer.invoke('scan', f),
  load: () => ipcRenderer.invoke('load'),
  save: (lib) => ipcRenderer.invoke('save', lib),
  reveal: (p) => ipcRenderer.send('reveal', p),
  drag: (p) => ipcRenderer.send('drag', p)
})

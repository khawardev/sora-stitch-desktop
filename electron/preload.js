const { contextBridge, ipcRenderer } = require('electron');

// Tells the page it runs in the desktop app (app/globals.css: drag regions, room for the traffic lights).
window.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.desktop = process.platform; });

// The little the page may ask of the app (electron/main.js checks every call comes from the app's own page).
contextBridge.exposeInMainWorld('sora', {
  platform: process.platform,
  updates: {
    get: () => ipcRenderer.invoke('update:get'),
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onChange(cb) { const f = (_, u) => cb(u); ipcRenderer.on('update', f); return () => ipcRenderer.removeListener('update', f); },
  },
  // Where downloads are saved (Settings → Downloads).
  downloads: {
    get: () => ipcRenderer.invoke('downloads:get'),
    choose: () => ipcRenderer.invoke('downloads:choose'),
    open: () => ipcRenderer.invoke('downloads:open'),
    saveFolder: (name, files) => ipcRenderer.invoke('downloads:saveFolder', name, files),
  },
  // Native menus, dialogs and the window background follow the app's light/dark/system choice.
  setTheme: mode => ipcRenderer.send('theme', mode),
});

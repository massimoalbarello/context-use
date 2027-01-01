const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('contextDesktop', {
  pending: ipcRenderer.sendSync('desktop:pending'),
  deploy: () => ipcRenderer.invoke('desktop:deploy'),
  isEmpty: () => ipcRenderer.invoke('desktop:empty'),
  connect: (origin) => ipcRenderer.invoke('desktop:connect', origin),
  confirm: (input) => ipcRenderer.invoke('desktop:confirm', input),
});

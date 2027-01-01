const { contextBridge, ipcRenderer } = require('electron');
const config = ipcRenderer.sendSync('desktop:window');
if (config?.local) {
  contextBridge.exposeInMainWorld('contextDesktop', {
    pending: config.local.pending,
    deploy: () => ipcRenderer.invoke('desktop:deploy'),
    isEmpty: () => ipcRenderer.invoke('desktop:empty'),
    connect: (origin) => ipcRenderer.invoke('desktop:connect', origin),
    confirm: (input) => ipcRenderer.invoke('desktop:confirm', input),
  });
}

if (config?.linked) {
  contextBridge.exposeInMainWorld('contextLinkedDesktop', true);
}

if (typeof config?.glass === 'boolean') {
  const apply = () => document.documentElement.toggleAttribute('data-liquid-glass', config.glass);
  window.addEventListener('DOMContentLoaded', apply, { once: true });
  contextBridge.exposeInMainWorld('contextAppearance', {
    setTheme: (theme) => ipcRenderer.send('desktop:theme', theme),
    isLiquidGlass: () => config.glass,
    setLiquidGlass: async (enabled) => {
      await ipcRenderer.invoke('desktop:glass', enabled);
      config.glass = enabled;
      apply();
    },
  });
}

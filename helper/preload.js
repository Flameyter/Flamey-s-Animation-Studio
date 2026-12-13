const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("fhApp", {
  open: (url) => ipcRenderer.send("fh-open", String(url)),
  shake: () => ipcRenderer.send("fh-shake"),
});

/* Flamey Helper: a chat buddy for Flamey's Animation Studio, as its own little app.
   Everything it says is written in helper.js (no AI, no server). It keeps the one chat on this computer only and
   never reads, changes or sends your files or passwords. Links open in the normal browser. */
const { app, BrowserWindow, shell, Menu, ipcMain } = require("electron");
const path = require("path");

if (process.platform === "linux") {
  const im = String(process.env.GTK_IM_MODULE || "").toLowerCase();
  if (im && im !== "ibus" && im !== "fcitx" && im !== "fcitx5") delete process.env.GTK_IM_MODULE;
  if (/cros/.test(String(process.env.XMODIFIERS || ""))) delete process.env.XMODIFIERS;
}

let win = null;
function make() {
  win = new BrowserWindow({
    width: 460,
    height: 720,
    minWidth: 320,
    minHeight: 420,
    backgroundColor: "#1d1838",
    title: "Flamey Helper",
    icon: path.join(__dirname, "icon.png"),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, "preload.js") },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    e.preventDefault();
    if (/^https:/i.test(url)) shell.openExternal(url);
  });
  win.webContents.on("context-menu", (e, p) => {
    const f = p.editFlags || {},
      t = [];
    if (p.isEditable) t.push({ label: "Cut", role: "cut", enabled: !!f.canCut });
    if (p.isEditable || p.selectionText) t.push({ label: "Copy", role: "copy", enabled: !!f.canCopy });
    if (p.isEditable) t.push({ label: "Paste", role: "paste", enabled: !!f.canPaste });
    if (p.isEditable || p.selectionText) t.push({ type: "separator" }, { label: "Select all", role: "selectAll" });
    if (t.length) Menu.buildFromTemplate(t).popup({ window: win });
  });
  win.loadFile(path.join(__dirname, "index.html"));
}

/* the only things the page can ask for: open a https link, and shake its own window (the "flame attack") */
ipcMain.on("fh-open", (e, url) => {
  if (typeof url === "string" && /^https:\/\//i.test(url)) shell.openExternal(url);
});
ipcMain.on("fh-shake", () => {
  if (!win || win.isMaximized() || win.isFullScreen()) return;
  const [x, y] = win.getPosition();
  let n = 0;
  const t = setInterval(() => {
    n++;
    if (n > 24 || win.isDestroyed()) {
      clearInterval(t);
      if (!win.isDestroyed()) win.setPosition(x, y);
      return;
    }
    win.setPosition(x + Math.round((Math.random() - 0.5) * 22), y + Math.round((Math.random() - 0.5) * 14));
  }, 40);
});

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  make();
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) make();
  });
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

/* Flamey's Animation Studio as a desktop app (Windows, Mac, Linux). It opens the studio's website, so it always has
   the newest version and the same saved work as the website in the app; the studio's own app files (sw.js) keep a
   copy so it opens without internet too. If it has never been opened with internet, the copy that came with the app
   (offline/index.html) opens instead. Links (GitHub, YouTube…) open in the normal browser. */
const { app, BrowserWindow, shell, Menu } = require("electron");
const path = require("path");
const SITE = "https://flameyter.github.io/Flamey-s-Animation-Studio/";

function make() {
  const w = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 360,
    minHeight: 480,
    backgroundColor: "#1d1838",
    title: "Flamey's Animation Studio",
    icon: path.join(__dirname, "icon.png"),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  let fell = false;
  w.webContents.on("did-fail-load", (e, code, desc, url, isMain) => {
    if (isMain && !fell && code !== -3) {
      fell = true;
      w.loadFile(path.join(__dirname, "offline", "index.html"));
    }
  });
  /* there is no menu bar, so Ctrl+R / F5 reload by hand (fresh from the website) */
  w.webContents.on("before-input-event", (e, i) => {
    if (i.type !== "keyDown") return;
    if (i.key === "F5" || ((i.control || i.meta) && i.key.toLowerCase() === "r")) {
      e.preventDefault();
      w.webContents.reloadIgnoringCache();
    }
  });
  w.loadURL(SITE);
}

app.whenReady().then(() => {
  /* the Mac keeps its menu for copy and paste; elsewhere there is no menu bar */
  if (process.platform !== "darwin") Menu.setApplicationMenu(null);
  make();
  app.on("activate", () => BrowserWindow.getAllWindows().length || make());
});
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

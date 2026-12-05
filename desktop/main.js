// In Brass para escritorio: abre la app publicada (siempre la última versión) en una ventana propia.
const { app, BrowserWindow, session, shell, Menu } = require('electron');
const path = require('path');
const URL_APP = 'https://zumodepato.github.io/IN-BRASS/';

function create() {
  const w = new BrowserWindow({
    width: 1280, height: 840, minWidth: 1000, minHeight: 640,
    backgroundColor: '#0d0d0f', title: 'In Brass', icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true }
  });
  Menu.setApplicationMenu(null);
  w.loadURL(URL_APP);
  w.webContents.on('did-fail-load', (_e, code, _d, url, isMain) => {
    if (isMain && code !== -3) w.loadFile(path.join(__dirname, 'offline.html'));
  });
  // los enlaces externos se abren en el navegador
  w.webContents.setWindowOpenHandler(({ url }) => { if (!url.startsWith(URL_APP)) shell.openExternal(url); return { action: url.startsWith(URL_APP) ? 'allow' : 'deny' }; });
}

app.whenReady().then(() => {
  // micrófono para afinador y exámenes (solo para la app de In Brass)
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'audioCapture', 'notifications', 'fullscreen'].includes(perm) && wc.getURL().startsWith(URL_APP)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => ['media', 'audioCapture'].includes(perm));
  create();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });

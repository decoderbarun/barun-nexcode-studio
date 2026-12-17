import fs from 'node:fs';
import path from 'node:path';
import { app, BrowserWindow, Menu, nativeImage, session, shell } from 'electron';
import { registerIpcHandlers } from './ipc/register-handlers';
import { killAllTerminals } from './services/pty-service';

let mainWindow: BrowserWindow | null = null;

function resolveInitialWorkspaceFromArgs(): string | null {
  const candidates = process.argv.slice(1).filter((arg) => !arg.startsWith('-') && arg !== '.');
  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        return resolved;
      }
    } catch {
      // Ignore unreadable CLI candidates.
    }
  }
  return null;
}

function getDevServerUrl(): string | null {
  const url = process.env.VITE_DEV_SERVER_URL;
  return url && url.trim().length > 0 ? url.trim() : null;
}

function configureSecurityHeaders(devServerUrl: string | null): void {
  const cspDirectives = devServerUrl
    ? [
        "default-src 'self'",
        `script-src 'self' 'unsafe-inline' ${devServerUrl}`,
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: https://open-vsx.org https://openvsx.eclipsecontent.org",
        "font-src 'self' data:",
        "worker-src 'self' blob:",
        `connect-src 'self' ${devServerUrl} ${devServerUrl.replace(/^http/, 'ws')}`,
        "object-src 'none'",
        "base-uri 'self'",
      ]
    : [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: https://open-vsx.org https://openvsx.eclipsecontent.org",
        "font-src 'self' data:",
        "worker-src 'self' blob:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
      ];

  const cspHeader = cspDirectives.join('; ');

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = {
      ...details.responseHeaders,
      'Content-Security-Policy': [cspHeader],
    };
    callback({ responseHeaders });
  });
}

function attachNavigationGuards(win: BrowserWindow, devServerUrl: string | null): void {
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  win.webContents.on('will-navigate', (event, targetUrl) => {
    const isAllowedDev = devServerUrl !== null && targetUrl.startsWith(devServerUrl);
    const isAllowedFile = devServerUrl === null && targetUrl.startsWith('file://');
    if (!isAllowedDev && !isAllowedFile) {
      event.preventDefault();
    }
  });
}

function resolveWindowIcon(): string | Electron.NativeImage | undefined {
  const platformFile = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const buildCandidate = path.join(__dirname, '../build', platformFile);
  if (fs.existsSync(buildCandidate)) {
    return buildCandidate;
  }

  const distPngCandidate = path.join(__dirname, '../dist/icon.png');
  if (fs.existsSync(distPngCandidate)) {
    const image = nativeImage.createFromPath(distPngCandidate);
    if (!image.isEmpty()) {
      return image;
    }
  }

  return undefined;
}

async function createMainWindow(): Promise<void> {
  const devServerUrl = getDevServerUrl();
  const windowIcon = resolveWindowIcon();

  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: 'Barun NexCode Studio',
    icon: windowIcon,
    backgroundColor: '#0d1117',
    frame: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  attachNavigationGuards(mainWindow, devServerUrl);

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error(`[main] Renderer failed to load (${errorCode}): ${errorDescription}`);
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error(`[main] Renderer process exited: ${details.reason}`);
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (devServerUrl) {
    await mainWindow.loadURL(devServerUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(async () => {
  const devServerUrl = getDevServerUrl();
  const initialWorkspace = resolveInitialWorkspaceFromArgs();
  Menu.setApplicationMenu(null);
  configureSecurityHeaders(devServerUrl);
  registerIpcHandlers(() => mainWindow, initialWorkspace);
  await createMainWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('before-quit', () => {
  killAllTerminals();
});

app.on('window-all-closed', () => {
  killAllTerminals();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

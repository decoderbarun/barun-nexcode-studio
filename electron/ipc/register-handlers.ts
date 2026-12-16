import { app, BrowserWindow, ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import { registerFsHandlers } from './fs-handlers';
import { registerTerminalHandlers } from './terminal-handlers';
import { registerSettingsHandlers } from './settings-handlers';
import { registerAiHandlers } from './ai-handlers';
import { registerWindowHandlers } from './window-handlers';
import { registerExtensionsHandlers } from './extensions-handlers';

export function registerIpcHandlers(
  getMainWindow: () => BrowserWindow | null,
  initialWorkspacePath: string | null,
): void {
  ipcMain.handle(IPC_CHANNELS.APP_PING, async () => ({
    ok: true,
    version: app.getVersion(),
  }));

  registerWindowHandlers(getMainWindow);
  registerFsHandlers(getMainWindow, initialWorkspacePath);
  registerTerminalHandlers(getMainWindow);
  registerSettingsHandlers();
  registerAiHandlers(getMainWindow);
  registerExtensionsHandlers();
}

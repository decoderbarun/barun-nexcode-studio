import { BrowserWindow, ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type { TerminalCreateOptions } from '@shared/types';
import {
  createTerminalSession,
  killTerminal,
  resizeTerminal,
  writeToTerminal,
} from '../services/pty-service';

export function registerTerminalHandlers(
  getMainWindow: () => BrowserWindow | null,
): void {
  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_CREATE,
    async (_event, options?: unknown) => {
      const safeOptions: TerminalCreateOptions | undefined =
        options && typeof options === 'object'
          ? {
              cols: typeof (options as TerminalCreateOptions).cols === 'number'
                ? (options as TerminalCreateOptions).cols
                : undefined,
              rows: typeof (options as TerminalCreateOptions).rows === 'number'
                ? (options as TerminalCreateOptions).rows
                : undefined,
              cwd: typeof (options as TerminalCreateOptions).cwd === 'string'
                ? (options as TerminalCreateOptions).cwd
                : undefined,
            }
          : undefined;

      return createTerminalSession(getMainWindow, safeOptions);
    },
  );

  ipcMain.on(IPC_CHANNELS.TERMINAL_WRITE, (_event, id: unknown, data: unknown) => {
    if (typeof id !== 'string' || typeof data !== 'string') return;
    writeToTerminal(id, data);
  });

  ipcMain.handle(
    IPC_CHANNELS.TERMINAL_RESIZE,
    async (_event, id: unknown, cols: unknown, rows: unknown) => {
      if (
        typeof id !== 'string' ||
        typeof cols !== 'number' ||
        typeof rows !== 'number'
      ) {
        throw new Error('Invalid terminal resize arguments.');
      }
      resizeTerminal(id, cols, rows);
    },
  );

  ipcMain.handle(IPC_CHANNELS.TERMINAL_KILL, async (_event, id: unknown) => {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new Error('Invalid terminal id.');
    }
    killTerminal(id);
  });
}

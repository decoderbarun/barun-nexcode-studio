import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowserWindow } from 'electron';
import * as pty from 'node-pty';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type { TerminalCreateOptions, TerminalSessionInfo } from '@shared/types';
import { assertWithinWorkspace, getWorkspaceRoot } from './path-guard';

const sessions = new Map<string, pty.IPty>();

function resolveShell(): { file: string; args: string[] } {
  if (process.platform === 'win32') {
    return { file: 'powershell.exe', args: ['-NoLogo'] };
  }
  return { file: process.env.SHELL || '/bin/bash', args: [] };
}

function resolveTerminalCwd(requestedCwd?: string): string {
  const workspaceRoot = getWorkspaceRoot();

  if (workspaceRoot) {
    if (requestedCwd && requestedCwd.trim().length > 0) {
      const safePath = assertWithinWorkspace(requestedCwd);
      if (fs.existsSync(safePath) && fs.statSync(safePath).isDirectory()) {
        return safePath;
      }
    }
    return workspaceRoot;
  }

  return os.homedir();
}

function sanitizeDimension(value: unknown, fallback: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const intVal = Math.floor(value);
  return Math.max(2, Math.min(max, intVal));
}

export function createTerminalSession(
  getMainWindow: () => BrowserWindow | null,
  options?: TerminalCreateOptions,
): TerminalSessionInfo {
  const id = crypto.randomUUID();
  const cwd = resolveTerminalCwd(options?.cwd);
  const cols = sanitizeDimension(options?.cols, 80, 500);
  const rows = sanitizeDimension(options?.rows, 24, 200);
  const { file, args } = resolveShell();

  const cleanEnv: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') {
      cleanEnv[key] = value;
    }
  }
  cleanEnv.TERM = 'xterm-256color';
  cleanEnv.COLORTERM = 'truecolor';

  const ptyProcess = pty.spawn(file, args, {
    name: 'xterm-256color',
    cols,
    rows,
    cwd,
    env: cleanEnv,
  });

  sessions.set(id, ptyProcess);

  ptyProcess.onData((data) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.TERMINAL_DATA, { id, data });
    }
  });

  ptyProcess.onExit(({ exitCode, signal }) => {
    sessions.delete(id);
    const win = getMainWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.TERMINAL_EXIT, { id, exitCode, signal });
    }
  });

  return {
    id,
    cwd,
    shell: path.basename(file),
  };
}

export function writeToTerminal(id: string, data: string): void {
  const ptyProcess = sessions.get(id);
  if (!ptyProcess) return;
  ptyProcess.write(data);
}

export function resizeTerminal(id: string, cols: number, rows: number): void {
  const ptyProcess = sessions.get(id);
  if (!ptyProcess) return;
  ptyProcess.resize(
    sanitizeDimension(cols, 80, 500),
    sanitizeDimension(rows, 24, 200),
  );
}

export function killTerminal(id: string): void {
  const ptyProcess = sessions.get(id);
  if (!ptyProcess) return;
  sessions.delete(id);
  try {
    ptyProcess.kill();
  } catch {
    // Process may have already exited.
  }
}

export function killAllTerminals(): void {
  for (const id of Array.from(sessions.keys())) {
    killTerminal(id);
  }
}

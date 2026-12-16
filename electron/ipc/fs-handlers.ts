import fs from 'node:fs';
import path from 'node:path';
import { BrowserWindow, dialog, ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type { SearchOptions } from '@shared/types';
import { authorizeStandaloneFile, setWorkspaceRoot } from '../services/path-guard';
import {
  createWorkspaceFile,
  createWorkspaceFolder,
  deleteWorkspacePath,
  inferLanguage,
  readDirectoryTree,
  readWorkspaceFile,
  renameWorkspacePath,
  writeWorkspaceFile,
} from '../services/fs-service';
import { searchWorkspace } from '../services/search-service';
import { addRecentWorkspace, getRecentWorkspaces } from '../services/secret-store';

async function openWorkspaceDirectory(dirPath: string) {
  const rootPath = setWorkspaceRoot(dirPath);
  addRecentWorkspace(rootPath);
  const tree = await readDirectoryTree(rootPath, 0);
  return {
    name: path.basename(rootPath) || rootPath,
    rootPath,
    tree,
  };
}

export function registerFsHandlers(
  getMainWindow: () => BrowserWindow | null,
  initialWorkspacePath: string | null,
): void {
  ipcMain.handle(IPC_CHANNELS.FS_GET_INITIAL_WORKSPACE, async () => {
    if (!initialWorkspacePath || !fs.existsSync(initialWorkspacePath)) {
      return null;
    }
    const stat = fs.statSync(initialWorkspacePath);
    if (!stat.isDirectory()) {
      return null;
    }
    return openWorkspaceDirectory(initialWorkspacePath);
  });

  ipcMain.handle(IPC_CHANNELS.FS_OPEN_FOLDER, async () => {
    const win = getMainWindow();
    const dialogOptions: Electron.OpenDialogOptions = {
      title: 'Open Workspace Folder',
      properties: ['openDirectory'],
    };

    const result = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    return openWorkspaceDirectory(result.filePaths[0]);
  });

  ipcMain.handle(IPC_CHANNELS.FS_OPEN_RECENT, async (_event, dirPath: unknown) => {
    if (typeof dirPath !== 'string' || dirPath.trim().length === 0) {
      throw new Error('Expected a valid recent folder path.');
    }
    if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
      throw new Error(`Folder no longer exists: ${dirPath}`);
    }
    return openWorkspaceDirectory(dirPath);
  });

  ipcMain.handle(IPC_CHANNELS.FS_GET_RECENTS, async () => {
    return getRecentWorkspaces();
  });

  ipcMain.handle(IPC_CHANNELS.FS_OPEN_FILE_DIALOG, async () => {
    const win = getMainWindow();
    const dialogOptions: Electron.OpenDialogOptions = {
      title: 'Open File',
      properties: ['openFile'],
    };
    const result = win
      ? await dialog.showOpenDialog(win, dialogOptions)
      : await dialog.showOpenDialog(dialogOptions);

    if (result.canceled || result.filePaths.length === 0) {
      return null;
    }

    const authorizedPath = authorizeStandaloneFile(result.filePaths[0]);
    return readWorkspaceFile(authorizedPath);
  });

  ipcMain.handle(
    IPC_CHANNELS.FS_SAVE_FILE_AS,
    async (_event, content: unknown, defaultPath?: unknown) => {
      if (typeof content !== 'string') {
        throw new Error('Expected string file content.');
      }
      const win = getMainWindow();
      const dialogOptions: Electron.SaveDialogOptions = {
        title: 'Save File As',
        defaultPath: typeof defaultPath === 'string' ? defaultPath : undefined,
      };
      const result = win
        ? await dialog.showSaveDialog(win, dialogOptions)
        : await dialog.showSaveDialog(dialogOptions);

      if (result.canceled || !result.filePath) {
        return null;
      }

      const authorizedPath = authorizeStandaloneFile(result.filePath);
      const writeRes = await writeWorkspaceFile(authorizedPath, content);
      return {
        path: authorizedPath,
        relativePath: path.basename(authorizedPath),
        name: path.basename(authorizedPath),
        language: inferLanguage(authorizedPath),
        content,
        savedAt: writeRes.savedAt,
      };
    },
  );

  ipcMain.handle(IPC_CHANNELS.FS_READ_TREE, async (_event, dirPath: unknown) => {
    if (typeof dirPath !== 'string' || dirPath.trim().length === 0) {
      throw new Error('Expected a valid directory path.');
    }
    return readDirectoryTree(dirPath, 0, 2);
  });

  ipcMain.handle(IPC_CHANNELS.FS_READ_FILE, async (_event, filePath: unknown) => {
    if (typeof filePath !== 'string' || filePath.trim().length === 0) {
      throw new Error('Expected a valid file path.');
    }
    return readWorkspaceFile(filePath);
  });

  ipcMain.handle(
    IPC_CHANNELS.FS_WRITE_FILE,
    async (_event, filePath: unknown, content: unknown) => {
      if (typeof filePath !== 'string' || filePath.trim().length === 0) {
        throw new Error('Expected a valid file path.');
      }
      if (typeof content !== 'string') {
        throw new Error('Expected string file content.');
      }
      return writeWorkspaceFile(filePath, content);
    },
  );

  ipcMain.handle(IPC_CHANNELS.FS_CREATE_FILE, async (_event, filePath: unknown) => {
    if (typeof filePath !== 'string' || filePath.trim().length === 0) {
      throw new Error('Expected a valid file path.');
    }
    return createWorkspaceFile(filePath);
  });

  ipcMain.handle(IPC_CHANNELS.FS_CREATE_FOLDER, async (_event, dirPath: unknown) => {
    if (typeof dirPath !== 'string' || dirPath.trim().length === 0) {
      throw new Error('Expected a valid folder path.');
    }
    return createWorkspaceFolder(dirPath);
  });

  ipcMain.handle(
    IPC_CHANNELS.FS_RENAME_PATH,
    async (_event, oldPath: unknown, newPath: unknown) => {
      if (typeof oldPath !== 'string' || typeof newPath !== 'string') {
        throw new Error('Expected valid source and destination paths.');
      }
      return renameWorkspacePath(oldPath, newPath);
    },
  );

  ipcMain.handle(IPC_CHANNELS.FS_DELETE_PATH, async (_event, targetPath: unknown) => {
    if (typeof targetPath !== 'string' || targetPath.trim().length === 0) {
      throw new Error('Expected a valid path to delete.');
    }
    await deleteWorkspacePath(targetPath);
  });

  ipcMain.handle(IPC_CHANNELS.FS_SEARCH, async (_event, rawOptions: unknown) => {
    if (!rawOptions || typeof rawOptions !== 'object') {
      throw new Error('Invalid search options.');
    }
    const opts = rawOptions as Partial<SearchOptions>;
    if (typeof opts.query !== 'string') {
      throw new Error('Search query must be a string.');
    }
    return searchWorkspace({
      query: opts.query,
      isRegex: opts.isRegex === true,
      matchCase: opts.matchCase === true,
    });
  });
}

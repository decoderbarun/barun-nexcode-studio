import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc-channels';
import type {
  AiChatRequest,
  AiInlineEditRequest,
  AiProvider,
  AiStreamEvent,
  SaveAiSettingsInput,
} from '@shared/ai-types';
import type {
  IdeBridge,
  OpenVsxExtension,
  SearchOptions,
  TerminalCreateOptions,
  TerminalDataEvent,
  TerminalExitEvent,
} from '@shared/types';

const ideBridge: IdeBridge = {
  ping: () => ipcRenderer.invoke(IPC_CHANNELS.APP_PING),
  window: {
    minimize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
    toggleMaximize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE),
    isMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_IS_MAXIMIZED),
    close: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE),
  },
  fs: {
    getInitialWorkspace: () => ipcRenderer.invoke(IPC_CHANNELS.FS_GET_INITIAL_WORKSPACE),
    openFolder: () => ipcRenderer.invoke(IPC_CHANNELS.FS_OPEN_FOLDER),
    openRecent: (dirPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FS_OPEN_RECENT, dirPath),
    getRecents: () => ipcRenderer.invoke(IPC_CHANNELS.FS_GET_RECENTS),
    openFileDialog: () => ipcRenderer.invoke(IPC_CHANNELS.FS_OPEN_FILE_DIALOG),
    saveFileAs: (content: string, defaultPath?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FS_SAVE_FILE_AS, content, defaultPath),
    readTree: (dirPath: string) => ipcRenderer.invoke(IPC_CHANNELS.FS_READ_TREE, dirPath),
    readFile: (filePath: string) => ipcRenderer.invoke(IPC_CHANNELS.FS_READ_FILE, filePath),
    writeFile: (filePath: string, content: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FS_WRITE_FILE, filePath, content),
    createFile: (filePath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FS_CREATE_FILE, filePath),
    createFolder: (dirPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FS_CREATE_FOLDER, dirPath),
    renamePath: (oldPath: string, newPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FS_RENAME_PATH, oldPath, newPath),
    deletePath: (targetPath: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.FS_DELETE_PATH, targetPath),
    search: (options: SearchOptions) => ipcRenderer.invoke(IPC_CHANNELS.FS_SEARCH, options),
  },
  terminal: {
    create: (options?: TerminalCreateOptions) =>
      ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_CREATE, options),
    write: (id: string, data: string) =>
      ipcRenderer.send(IPC_CHANNELS.TERMINAL_WRITE, id, data),
    resize: (id: string, cols: number, rows: number) =>
      ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_RESIZE, id, cols, rows),
    kill: (id: string) => ipcRenderer.invoke(IPC_CHANNELS.TERMINAL_KILL, id),
    onData: (callback: (event: TerminalDataEvent) => void) => {
      const listener = (_ipcEvent: IpcRendererEvent, payload: TerminalDataEvent) => {
        callback(payload);
      };
      ipcRenderer.on(IPC_CHANNELS.TERMINAL_DATA, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_DATA, listener);
      };
    },
    onExit: (callback: (event: TerminalExitEvent) => void) => {
      const listener = (_ipcEvent: IpcRendererEvent, payload: TerminalExitEvent) => {
        callback(payload);
      };
      ipcRenderer.on(IPC_CHANNELS.TERMINAL_EXIT, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.TERMINAL_EXIT, listener);
      };
    },
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
    save: (input: SaveAiSettingsInput) =>
      ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_SAVE, input),
  },
  ai: {
    startChat: (request: AiChatRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_START_CHAT, request),
    cancelStream: (requestId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_CANCEL_STREAM, requestId),
    onStreamEvent: (callback: (event: AiStreamEvent) => void) => {
      const listener = (_ipcEvent: IpcRendererEvent, payload: AiStreamEvent) => {
        callback(payload);
      };
      ipcRenderer.on(IPC_CHANNELS.AI_STREAM_EVENT, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.AI_STREAM_EVENT, listener);
      };
    },
    inlineEdit: (request: AiInlineEditRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_INLINE_EDIT, request),
    fetchModels: (provider: AiProvider, apiKey?: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.AI_FETCH_MODELS, provider, apiKey),
  },
  extensions: {
    search: (query: string) => ipcRenderer.invoke(IPC_CHANNELS.EXT_SEARCH, query),
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.EXT_LIST_INSTALLED),
    install: (extension: OpenVsxExtension) =>
      ipcRenderer.invoke(IPC_CHANNELS.EXT_INSTALL, extension),
    uninstall: (extensionId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.EXT_UNINSTALL, extensionId),
    setActiveTheme: (themeId: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.EXT_SET_ACTIVE_THEME, themeId),
  },
};

contextBridge.exposeInMainWorld('ideBridge', ideBridge);

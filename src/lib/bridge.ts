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

function getBridge(): IdeBridge {
  if (!window.ideBridge) {
    throw new Error(
      'Electron IPC bridge (window.ideBridge) is unavailable. Run the app inside Electron.',
    );
  }
  return window.ideBridge;
}

export const bridge: IdeBridge = {
  ping: () => getBridge().ping(),
  window: {
    minimize: () => getBridge().window.minimize(),
    toggleMaximize: () => getBridge().window.toggleMaximize(),
    isMaximized: () => getBridge().window.isMaximized(),
    close: () => getBridge().window.close(),
  },
  fs: {
    getInitialWorkspace: () => getBridge().fs.getInitialWorkspace(),
    openFolder: () => getBridge().fs.openFolder(),
    openRecent: (dirPath: string) => getBridge().fs.openRecent(dirPath),
    getRecents: () => getBridge().fs.getRecents(),
    openFileDialog: () => getBridge().fs.openFileDialog(),
    saveFileAs: (content: string, defaultPath?: string) =>
      getBridge().fs.saveFileAs(content, defaultPath),
    readTree: (dirPath: string) => getBridge().fs.readTree(dirPath),
    readFile: (filePath: string) => getBridge().fs.readFile(filePath),
    writeFile: (filePath: string, content: string) =>
      getBridge().fs.writeFile(filePath, content),
    createFile: (filePath: string) => getBridge().fs.createFile(filePath),
    createFolder: (dirPath: string) => getBridge().fs.createFolder(dirPath),
    renamePath: (oldPath: string, newPath: string) =>
      getBridge().fs.renamePath(oldPath, newPath),
    deletePath: (targetPath: string) => getBridge().fs.deletePath(targetPath),
    search: (options: SearchOptions) => getBridge().fs.search(options),
  },
  terminal: {
    create: (options?: TerminalCreateOptions) => getBridge().terminal.create(options),
    write: (id: string, data: string) => getBridge().terminal.write(id, data),
    resize: (id: string, cols: number, rows: number) =>
      getBridge().terminal.resize(id, cols, rows),
    kill: (id: string) => getBridge().terminal.kill(id),
    onData: (callback: (event: TerminalDataEvent) => void) =>
      getBridge().terminal.onData(callback),
    onExit: (callback: (event: TerminalExitEvent) => void) =>
      getBridge().terminal.onExit(callback),
  },
  settings: {
    get: () => getBridge().settings.get(),
    save: (input: SaveAiSettingsInput) => getBridge().settings.save(input),
  },
  ai: {
    startChat: (request: AiChatRequest) => getBridge().ai.startChat(request),
    cancelStream: (requestId: string) => getBridge().ai.cancelStream(requestId),
    onStreamEvent: (callback: (event: AiStreamEvent) => void) =>
      getBridge().ai.onStreamEvent(callback),
    inlineEdit: (request: AiInlineEditRequest) => getBridge().ai.inlineEdit(request),
    fetchModels: (provider: AiProvider, apiKey?: string) =>
      getBridge().ai.fetchModels(provider, apiKey),
  },
  extensions: {
    search: (query: string) => getBridge().extensions.search(query),
    getState: () => getBridge().extensions.getState(),
    install: (extension: OpenVsxExtension) => getBridge().extensions.install(extension),
    uninstall: (extensionId: string) => getBridge().extensions.uninstall(extensionId),
    setActiveTheme: (themeId: string) => getBridge().extensions.setActiveTheme(themeId),
  },
};

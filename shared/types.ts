import type {
  AiChatRequest,
  AiInlineEditRequest,
  AiInlineEditResponse,
  AiProvider,
  AiSettingsView,
  AiStreamEvent,
  ProviderModelPreset,
  SaveAiSettingsInput,
} from './ai-types';

export interface FileNode {
  name: string;
  path: string;
  relativePath: string;
  isDirectory: boolean;
  children?: FileNode[];
  /** True when a directory's children have not been loaded recursively yet. */
  needsLoad?: boolean;
}

export interface WorkspaceData {
  name: string;
  rootPath: string;
  tree: FileNode[];
}

export interface ReadFileResult {
  path: string;
  relativePath: string;
  name: string;
  content: string;
  language: string;
}

export interface WriteFileResult {
  path: string;
  savedAt: number;
}

export interface SaveAsResult extends ReadFileResult {
  savedAt: number;
}

export interface EditorTab {
  path: string;
  relativePath: string;
  name: string;
  language: string;
  content: string;
  savedContent: string;
  isDirty: boolean;
  isUntitled?: boolean;
}

export interface SearchOptions {
  query: string;
  isRegex?: boolean;
  matchCase?: boolean;
}

export interface SearchMatchLine {
  line: number;
  column: number;
  lineText: string;
  matchLength: number;
}

export interface SearchFileResult {
  path: string;
  relativePath: string;
  name: string;
  matches: SearchMatchLine[];
}

export interface MonacoThemeRule {
  token: string;
  foreground?: string;
  background?: string;
  fontStyle?: string;
}

export interface ExtensionThemeDefinition {
  id: string;
  label: string;
  base: 'vs' | 'vs-dark' | 'hc-black';
  rules: MonacoThemeRule[];
  colors: Record<string, string>;
}

export interface ExtensionSnippetDefinition {
  language: string;
  prefix: string;
  body: string;
  description?: string;
}

export interface OpenVsxExtension {
  id: string; // "<namespace>.<name>"
  namespace: string;
  name: string;
  displayName: string;
  version: string;
  description: string;
  downloadCount: number;
  iconUrl?: string;
  downloadUrl?: string;
}

export interface InstalledExtension extends OpenVsxExtension {
  installedAt: number;
  themes: ExtensionThemeDefinition[];
  snippets: ExtensionSnippetDefinition[];
}

export interface ExtensionsStateView {
  installed: InstalledExtension[];
  activeThemeId: string;
}

export interface TerminalCreateOptions {
  cols?: number;
  rows?: number;
  cwd?: string;
}

export interface TerminalSessionInfo {
  id: string;
  cwd: string;
  shell: string;
}

export interface TerminalDataEvent {
  id: string;
  data: string;
}

export interface TerminalExitEvent {
  id: string;
  exitCode: number;
  signal?: number;
}

export interface IdeBridge {
  ping: () => Promise<{ ok: boolean; version: string }>;
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<boolean>;
    isMaximized: () => Promise<boolean>;
    close: () => Promise<void>;
  };
  fs: {
    getInitialWorkspace: () => Promise<WorkspaceData | null>;
    openFolder: () => Promise<WorkspaceData | null>;
    openRecent: (dirPath: string) => Promise<WorkspaceData>;
    getRecents: () => Promise<string[]>;
    openFileDialog: () => Promise<ReadFileResult | null>;
    saveFileAs: (content: string, defaultPath?: string) => Promise<SaveAsResult | null>;
    readTree: (dirPath: string) => Promise<FileNode[]>;
    readFile: (filePath: string) => Promise<ReadFileResult>;
    writeFile: (filePath: string, content: string) => Promise<WriteFileResult>;
    createFile: (filePath: string) => Promise<{ path: string }>;
    createFolder: (dirPath: string) => Promise<{ path: string }>;
    renamePath: (oldPath: string, newPath: string) => Promise<{ path: string }>;
    deletePath: (targetPath: string) => Promise<void>;
    search: (options: SearchOptions) => Promise<SearchFileResult[]>;
  };
  terminal: {
    create: (options?: TerminalCreateOptions) => Promise<TerminalSessionInfo>;
    write: (id: string, data: string) => void;
    resize: (id: string, cols: number, rows: number) => Promise<void>;
    kill: (id: string) => Promise<void>;
    onData: (callback: (event: TerminalDataEvent) => void) => () => void;
    onExit: (callback: (event: TerminalExitEvent) => void) => () => void;
  };
  settings: {
    get: () => Promise<AiSettingsView>;
    save: (input: SaveAiSettingsInput) => Promise<AiSettingsView>;
  };
  ai: {
    startChat: (request: AiChatRequest) => Promise<{ requestId: string }>;
    cancelStream: (requestId: string) => Promise<void>;
    onStreamEvent: (callback: (event: AiStreamEvent) => void) => () => void;
    inlineEdit: (request: AiInlineEditRequest) => Promise<AiInlineEditResponse>;
    fetchModels: (provider: AiProvider, apiKey?: string) => Promise<ProviderModelPreset[]>;
  };
  extensions: {
    search: (query: string) => Promise<OpenVsxExtension[]>;
    getState: () => Promise<ExtensionsStateView>;
    install: (extension: OpenVsxExtension) => Promise<ExtensionsStateView>;
    uninstall: (extensionId: string) => Promise<ExtensionsStateView>;
    setActiveTheme: (themeId: string) => Promise<ExtensionsStateView>;
  };
}

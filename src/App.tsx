import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as monaco from 'monaco-editor';
import {
  FilePlus2,
  FolderOpen,
  FolderPlus,
  RefreshCw,
} from 'lucide-react';
import type { AiSettingsView, EditorContextPayload } from '@shared/ai-types';
import type {
  EditorTab,
  ExtensionsStateView,
  FileNode,
  WorkspaceData,
} from '@shared/types';
import { bridge } from './lib/bridge';
import { collectMonacoProblems, type IdeProblem } from './lib/diagnostics';
import { applyExtensionThemesAndSnippets } from './workers/monaco-workers';
import { TitleBar, type TopMenuDefinition } from './components/workbench/TitleBar';
import { ActivityBar, type ActivityView } from './components/workbench/ActivityBar';
import {
  CommandPalette,
  type PaletteCommand,
  type PaletteMode,
} from './components/workbench/CommandPalette';
import { WelcomeTab } from './components/workbench/WelcomeTab';
import { FileTree } from './components/explorer/FileTree';
import { SearchPanel } from './components/search/SearchPanel';
import { ExtensionsPanel } from './components/extensions/ExtensionsPanel';
import { EditorTabs } from './components/editor/EditorTabs';
import { Breadcrumbs } from './components/editor/Breadcrumbs';
import {
  MonacoWrapper,
  type EditorActionName,
  type MonacoWrapperHandle,
  type PendingInlineFix,
} from './components/editor/MonacoWrapper';
import {
  TerminalPanel,
  type BottomPanelTab,
  type OutputLogEntry,
  type TerminalPanelHandle,
} from './components/terminal/TerminalPanel';
import { AiSidebar, type QueuedAiPrompt } from './components/ai/AiSidebar';
import { SettingsModal } from './components/settings/SettingsModal';
import { StatusBar } from './components/workbench/StatusBar';

function updateNodeChildren(
  nodes: FileNode[],
  targetPath: string,
  children: FileNode[],
): FileNode[] {
  return nodes.map((node) => {
    if (node.path === targetPath) {
      return { ...node, children, needsLoad: false };
    }
    if (node.isDirectory && node.children && node.children.length > 0) {
      return {
        ...node,
        children: updateNodeChildren(node.children, targetPath, children),
      };
    }
    return node;
  });
}

function getParentDir(targetPath: string): string {
  const sepIdx = Math.max(targetPath.lastIndexOf('\\'), targetPath.lastIndexOf('/'));
  return sepIdx > 0 ? targetPath.slice(0, sepIdx) : targetPath;
}

function joinPath(dir: string, name: string): string {
  const sep = dir.includes('\\') ? '\\' : '/';
  return dir.endsWith(sep) ? `${dir}${name}` : `${dir}${sep}${name}`;
}

function buildRunCommand(filePath: string, language: string): string | null {
  const quoted = `"${filePath}"`;
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.py') || language === 'python') return `python ${quoted}`;
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) {
    return `node ${quoted}`;
  }
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return `npx tsx ${quoted}`;
  if (lower.endsWith('.ps1') || language === 'powershell') return `& ${quoted}`;
  if (lower.endsWith('.sh') || language === 'shell') return `bash ${quoted}`;
  if (lower.endsWith('.go') || language === 'go') return `go run ${quoted}`;
  return null;
}

export function App() {
  const [ipcReady, setIpcReady] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [recentWorkspaces, setRecentWorkspaces] = useState<string[]>([]);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set());
  const [loadingPaths, setLoadingPaths] = useState<Set<string>>(() => new Set());
  const [selectedTreeNode, setSelectedTreeNode] = useState<FileNode | null>(null);
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [creatingKind, setCreatingKind] = useState<'file' | 'folder' | null>(null);
  const [creatingName, setCreatingName] = useState('');

  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [selectionText, setSelectionText] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ActivityView>('explorer');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isTerminalOpen, setIsTerminalOpen] = useState(true);
  const [activeBottomTab, setActiveBottomTab] = useState<BottomPanelTab>('terminal');
  const [terminalHeight, setTerminalHeight] = useState(260);
  const [isAiOpen, setIsAiOpen] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [aiSettings, setAiSettings] = useState<AiSettingsView | null>(null);

  const [extensionsState, setExtensionsState] = useState<ExtensionsStateView>({
    installed: [],
    activeThemeId: 'ide-dark',
  });
  const [activeThemeId, setActiveThemeId] = useState('ide-dark');

  const [problems, setProblems] = useState<IdeProblem[]>([]);
  const [errorCount, setErrorCount] = useState(0);
  const [warningCount, setWarningCount] = useState(0);
  const [outputLogs, setOutputLogs] = useState<OutputLogEntry[]>([]);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteMode, setPaletteMode] = useState<PaletteMode>('commands');
  const [pendingInlineFix, setPendingInlineFix] = useState<PendingInlineFix | null>(null);
  const [queuedAiPrompt, setQueuedAiPrompt] = useState<QueuedAiPrompt | null>(null);

  const monacoRef = useRef<MonacoWrapperHandle | null>(null);
  const terminalRef = useRef<TerminalPanelHandle | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const untitledCounterRef = useRef(1);
  const tabsRef = useRef<EditorTab[]>(tabs);
  tabsRef.current = tabs;

  const appendOutputLog = useCallback((message: string) => {
    const now = new Date();
    const timestamp = now.toTimeString().slice(0, 8);
    setOutputLogs((prev) => [
      ...prev.slice(-199),
      { id: `${Date.now()}-${Math.random()}`, timestamp, message },
    ]);
  }, []);

  const showTransientStatus = useCallback((message: string) => {
    setStatusMessage(message);
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
      statusTimerRef.current = null;
    }, 2500);
  }, []);

  const syncExtensionsToMonaco = useCallback((state: ExtensionsStateView) => {
    setExtensionsState(state);
    const appliedTheme = applyExtensionThemesAndSnippets(
      state.installed,
      state.activeThemeId,
    );
    setActiveThemeId(appliedTheme);
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      bridge.ping(),
      bridge.fs.getInitialWorkspace(),
      bridge.fs.getRecents(),
      bridge.settings.get(),
      bridge.window.isMaximized(),
      bridge.extensions.getState(),
    ])
      .then(
        ([
          pingRes,
          initialWorkspace,
          recents,
          loadedSettings,
          maximized,
          extState,
        ]) => {
          if (!mounted) return;
          if (pingRes.ok) setIpcReady(true);
          if (initialWorkspace) {
            setWorkspace(initialWorkspace);
            appendOutputLog(`Opened workspace: ${initialWorkspace.rootPath}`);
          }
          setRecentWorkspaces(recents);
          setAiSettings(loadedSettings);
          setIsMaximized(maximized);
          syncExtensionsToMonaco(extState);
          appendOutputLog('Barun NexCode Studio initialized.');
        },
      )
      .catch((err: unknown) => {
        if (mounted) {
          setErrorBanner(
            err instanceof Error ? err.message : 'Failed to connect to Electron IPC.',
          );
        }
      });

    return () => {
      mounted = false;
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, [appendOutputLog, syncExtensionsToMonaco]);

  // Live Monaco diagnostic markers listener for Problems panel & StatusBar badge
  useEffect(() => {
    const refreshProblems = () => {
      const result = collectMonacoProblems(tabsRef.current);
      setProblems(result.problems);
      setErrorCount(result.errorCount);
      setWarningCount(result.warningCount);
    };

    refreshProblems();
    const disposable = monaco.editor.onDidChangeMarkers(() => {
      refreshProblems();
    });
    return () => disposable.dispose();
  }, [tabs]);

  const refreshRecents = useCallback(async () => {
    try {
      setRecentWorkspaces(await bridge.fs.getRecents());
    } catch {
      // Ignore recent-refresh errors.
    }
  }, []);

  const applyOpenedWorkspace = useCallback(
    (result: WorkspaceData) => {
      setWorkspace(result);
      setExpandedPaths(new Set());
      setLoadingPaths(new Set());
      setSelectedTreeNode(null);
      setTabs([]);
      setActiveTabPath(null);
      setSelectionText('');
      void refreshRecents();
      showTransientStatus(`Opened ${result.name}`);
      appendOutputLog(`Opened workspace: ${result.rootPath}`);
    },
    [appendOutputLog, refreshRecents, showTransientStatus],
  );

  const handleOpenFolder = useCallback(async () => {
    try {
      setErrorBanner(null);
      const result = await bridge.fs.openFolder();
      if (!result) return;
      applyOpenedWorkspace(result);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to open folder.');
    }
  }, [applyOpenedWorkspace]);

  const handleOpenRecent = useCallback(
    async (dirPath: string) => {
      try {
        setErrorBanner(null);
        const result = await bridge.fs.openRecent(dirPath);
        applyOpenedWorkspace(result);
      } catch (err: unknown) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to open recent folder.');
      }
    },
    [applyOpenedWorkspace],
  );

  const handleRefreshTree = useCallback(async () => {
    if (!workspace) return;
    try {
      setErrorBanner(null);
      const tree = await bridge.fs.readTree(workspace.rootPath);
      setWorkspace((prev) => (prev ? { ...prev, tree } : null));
      showTransientStatus('Refreshed explorer');
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to refresh folder.');
    }
  }, [workspace, showTransientStatus]);

  const openFilePathInEditor = useCallback(
    async (filePath: string, reveal?: { line: number; column: number }) => {
      const existing = tabs.find((t) => t.path === filePath);
      if (existing) {
        setActiveTabPath(existing.path);
        if (reveal) {
          window.requestAnimationFrame(() => {
            monacoRef.current?.revealLine(reveal.line, reveal.column);
          });
        }
        return;
      }

      try {
        setErrorBanner(null);
        const file = await bridge.fs.readFile(filePath);
        const newTab: EditorTab = {
          path: file.path,
          relativePath: file.relativePath,
          name: file.name,
          language: file.language,
          content: file.content,
          savedContent: file.content,
          isDirty: false,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabPath(newTab.path);
        if (reveal) {
          window.setTimeout(() => {
            monacoRef.current?.revealLine(reveal.line, reveal.column);
          }, 80);
        }
      } catch (err: unknown) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to open file.');
      }
    },
    [tabs],
  );

  const handleOpenFileDialog = useCallback(async () => {
    try {
      setErrorBanner(null);
      const file = await bridge.fs.openFileDialog();
      if (!file) return;
      const existing = tabs.find((t) => t.path === file.path);
      if (existing) {
        setActiveTabPath(existing.path);
        return;
      }
      const newTab: EditorTab = {
        path: file.path,
        relativePath: file.relativePath,
        name: file.name,
        language: file.language,
        content: file.content,
        savedContent: file.content,
        isDirty: false,
      };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabPath(newTab.path);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to open file.');
    }
  }, [tabs]);

  const handleNewUntitledFile = useCallback(() => {
    const num = untitledCounterRef.current;
    untitledCounterRef.current += 1;
    const name = `Untitled-${num}`;
    const virtualPath = `untitled:${name}`;
    const newTab: EditorTab = {
      path: virtualPath,
      relativePath: name,
      name,
      language: 'plaintext',
      content: '',
      savedContent: '',
      isDirty: true,
      isUntitled: true,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabPath(virtualPath);
  }, []);

  const handleToggleDir = useCallback(
    async (node: FileNode) => {
      const isCurrentlyExpanded = expandedPaths.has(node.path);

      if (isCurrentlyExpanded) {
        setExpandedPaths((prev) => {
          const next = new Set(prev);
          next.delete(node.path);
          return next;
        });
        return;
      }

      setExpandedPaths((prev) => new Set(prev).add(node.path));

      if (node.needsLoad) {
        setLoadingPaths((prev) => new Set(prev).add(node.path));
        try {
          const children = await bridge.fs.readTree(node.path);
          setWorkspace((prev) =>
            prev ? { ...prev, tree: updateNodeChildren(prev.tree, node.path, children) } : null,
          );
        } catch (err: unknown) {
          setErrorBanner(err instanceof Error ? err.message : 'Failed to load directory.');
        } finally {
          setLoadingPaths((prev) => {
            const next = new Set(prev);
            next.delete(node.path);
            return next;
          });
        }
      }
    },
    [expandedPaths],
  );

  const handleSelectFile = useCallback(
    (node: FileNode) => {
      void openFilePathInEditor(node.path);
    },
    [openFilePathInEditor],
  );

  const handleChangeContent = useCallback((path: string, value: string) => {
    setTabs((prev) =>
      prev.map((tab) =>
        tab.path === path
          ? {
              ...tab,
              content: value,
              isDirty: tab.isUntitled ? true : value !== tab.savedContent,
            }
          : tab,
      ),
    );
  }, []);

  const activeTab = tabs.find((t) => t.path === activeTabPath) ?? null;
  const activeTabRef = useRef<EditorTab | null>(activeTab);
  activeTabRef.current = activeTab;

  const handleSaveAs = useCallback(async () => {
    const current = activeTabRef.current;
    if (!current) return;

    try {
      setErrorBanner(null);
      const defaultPath = current.isUntitled
        ? workspace
          ? joinPath(workspace.rootPath, `${current.name}.txt`)
          : `${current.name}.txt`
        : current.path;
      const saved = await bridge.fs.saveFileAs(current.content, defaultPath);
      if (!saved) return;

      setTabs((prev) =>
        prev.map((tab) =>
          tab.path === current.path
            ? {
                path: saved.path,
                relativePath: saved.relativePath,
                name: saved.name,
                language: saved.language,
                content: saved.content,
                savedContent: saved.content,
                isDirty: false,
                isUntitled: false,
              }
            : tab,
        ),
      );
      setActiveTabPath(saved.path);
      if (workspace) {
        void handleRefreshTree();
      }
      showTransientStatus(`Saved as ${saved.name}`);
      appendOutputLog(`Saved file: ${saved.path}`);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save file.');
    }
  }, [appendOutputLog, workspace, handleRefreshTree, showTransientStatus]);

  const handleSaveActive = useCallback(async () => {
    const current = activeTabRef.current;
    if (!current) return;

    if (current.isUntitled) {
      await handleSaveAs();
      return;
    }
    if (!current.isDirty) return;

    try {
      setErrorBanner(null);
      await bridge.fs.writeFile(current.path, current.content);
      setTabs((prev) =>
        prev.map((tab) =>
          tab.path === current.path
            ? {
                ...tab,
                savedContent: current.content,
                isDirty: tab.content !== current.content,
              }
            : tab,
        ),
      );
      showTransientStatus(`Saved ${current.name}`);
      appendOutputLog(`Saved ${current.relativePath}`);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save file.');
    }
  }, [appendOutputLog, handleSaveAs, showTransientStatus]);

  const handleCloseTab = useCallback(
    (path: string) => {
      const target = tabs.find((t) => t.path === path);
      if (target?.isDirty) {
        const shouldClose = window.confirm(
          `"${target.name}" has unsaved changes. Close without saving?`,
        );
        if (!shouldClose) return;
      }

      setTabs((prev) => {
        const index = prev.findIndex((t) => t.path === path);
        const next = prev.filter((t) => t.path !== path);
        if (activeTabPath === path) {
          const fallback = next[index] ?? next[index - 1] ?? null;
          setActiveTabPath(fallback ? fallback.path : null);
        }
        return next;
      });
    },
    [tabs, activeTabPath],
  );

  // Explorer CRUD handlers
  const getTargetCreationDir = useCallback((): string | null => {
    if (!workspace) return null;
    if (selectedTreeNode) {
      return selectedTreeNode.isDirectory
        ? selectedTreeNode.path
        : getParentDir(selectedTreeNode.path);
    }
    return workspace.rootPath;
  }, [workspace, selectedTreeNode]);

  const handleConfirmCreate = useCallback(async () => {
    const trimmed = creatingName.trim();
    const targetDir = getTargetCreationDir();
    setCreatingKind(null);
    setCreatingName('');
    if (!trimmed || !targetDir || !creatingKind) return;

    const fullPath = joinPath(targetDir, trimmed);
    try {
      setErrorBanner(null);
      if (creatingKind === 'file') {
        const created = await bridge.fs.createFile(fullPath);
        await handleRefreshTree();
        setExpandedPaths((prev) => new Set(prev).add(targetDir));
        await openFilePathInEditor(created.path);
        showTransientStatus(`Created ${trimmed}`);
        appendOutputLog(`Created file: ${trimmed}`);
      } else {
        await bridge.fs.createFolder(fullPath);
        await handleRefreshTree();
        setExpandedPaths((prev) => new Set(prev).add(targetDir).add(fullPath));
        showTransientStatus(`Created folder ${trimmed}`);
        appendOutputLog(`Created folder: ${trimmed}`);
      }
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Creation failed.');
    }
  }, [
    appendOutputLog,
    creatingKind,
    creatingName,
    getTargetCreationDir,
    handleRefreshTree,
    openFilePathInEditor,
    showTransientStatus,
  ]);

  const handleConfirmRename = useCallback(
    async (node: FileNode, newName: string) => {
      setRenamingPath(null);
      const trimmed = newName.trim();
      if (!trimmed || trimmed === node.name) return;

      const parentDir = getParentDir(node.path);
      const nextPath = joinPath(parentDir, trimmed);

      try {
        setErrorBanner(null);
        const renamed = await bridge.fs.renamePath(node.path, nextPath);
        await handleRefreshTree();
        setTabs((prev) =>
          prev.map((tab) =>
            tab.path === node.path
              ? {
                  ...tab,
                  path: renamed.path,
                  name: trimmed,
                  relativePath: workspace
                    ? renamed.path
                        .slice(workspace.rootPath.length)
                        .replace(/^[\\/]+/, '')
                        .replace(/\\/g, '/')
                    : trimmed,
                }
              : tab,
          ),
        );
        if (activeTabPath === node.path) {
          setActiveTabPath(renamed.path);
        }
        showTransientStatus(`Renamed to ${trimmed}`);
        appendOutputLog(`Renamed ${node.name} -> ${trimmed}`);
      } catch (err: unknown) {
        setErrorBanner(err instanceof Error ? err.message : 'Rename failed.');
      }
    },
    [activeTabPath, appendOutputLog, handleRefreshTree, showTransientStatus, workspace],
  );

  const handleDeleteNode = useCallback(
    async (node: FileNode) => {
      const confirmed = window.confirm(
        `Delete ${node.isDirectory ? 'folder' : 'file'} "${node.name}"?`,
      );
      if (!confirmed) return;

      try {
        setErrorBanner(null);
        await bridge.fs.deletePath(node.path);
        await handleRefreshTree();
        setTabs((prev) => {
          const next = prev.filter(
            (tab) => tab.path !== node.path && !tab.path.startsWith(`${node.path}\\`),
          );
          if (activeTabPath && !next.some((t) => t.path === activeTabPath)) {
            setActiveTabPath(next[0]?.path ?? null);
          }
          return next;
        });
        if (selectedTreeNode?.path === node.path) {
          setSelectedTreeNode(null);
        }
        showTransientStatus(`Deleted ${node.name}`);
        appendOutputLog(`Deleted ${node.name}`);
      } catch (err: unknown) {
        setErrorBanner(err instanceof Error ? err.message : 'Delete failed.');
      }
    },
    [activeTabPath, appendOutputLog, handleRefreshTree, selectedTreeNode, showTransientStatus],
  );

  const handleSelectActivity = useCallback(
    (view: ActivityView) => {
      if (isSidebarOpen && activeView === view) {
        setIsSidebarOpen(false);
      } else {
        setActiveView(view);
        setIsSidebarOpen(true);
      }
    },
    [activeView, isSidebarOpen],
  );

  const handleRunActiveFile = useCallback(async () => {
    const current = activeTabRef.current;
    if (!current) {
      showTransientStatus('Open a file first to run');
      return;
    }
    if (current.isUntitled) {
      showTransientStatus('Save the file before running');
      return;
    }
    if (current.isDirty) {
      await handleSaveActive();
    }
    const cmd = buildRunCommand(current.path, current.language);
    if (!cmd) {
      showTransientStatus(`No runner configured for ${current.name}`);
      return;
    }
    setIsTerminalOpen(true);
    setActiveBottomTab('terminal');
    appendOutputLog(`Running: ${cmd}`);
    window.requestAnimationFrame(() => {
      terminalRef.current?.runCommand(cmd);
    });
  }, [appendOutputLog, handleSaveActive, showTransientStatus]);

  const triggerEditorAction = useCallback((action: EditorActionName) => {
    void monacoRef.current?.triggerAction(action);
  }, []);

  const openPalette = useCallback((mode: PaletteMode) => {
    setPaletteMode(mode);
    setPaletteOpen(true);
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && event.shiftKey && key === 'p') {
        event.preventDefault();
        openPalette('commands');
      } else if (mod && event.shiftKey && key === 's') {
        event.preventDefault();
        void handleSaveAs();
      } else if (mod && !event.shiftKey && key === 'p') {
        event.preventDefault();
        openPalette('files');
      } else if (mod && key === 'g') {
        event.preventDefault();
        openPalette('line');
      } else if (mod && key === 'n') {
        event.preventDefault();
        handleNewUntitledFile();
      } else if (mod && event.shiftKey && key === 'o') {
        event.preventDefault();
        void handleOpenFolder();
      } else if (mod && !event.shiftKey && key === 'o') {
        event.preventDefault();
        void handleOpenFileDialog();
      } else if (mod && key === 's') {
        event.preventDefault();
        void handleSaveActive();
      } else if (mod && key === 'w') {
        if (activeTabRef.current) {
          event.preventDefault();
          handleCloseTab(activeTabRef.current.path);
        }
      } else if (mod && key === 'b') {
        event.preventDefault();
        setIsSidebarOpen((prev) => !prev);
      } else if (mod && (key === 'j' || event.code === 'Backquote')) {
        event.preventDefault();
        setIsTerminalOpen((prev) => !prev);
      } else if (mod && key === 'l') {
        event.preventDefault();
        setIsAiOpen((prev) => !prev);
      } else if (event.key === 'F5') {
        event.preventDefault();
        void handleRunActiveFile();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleCloseTab,
    handleNewUntitledFile,
    handleOpenFileDialog,
    handleOpenFolder,
    handleRunActiveFile,
    handleSaveActive,
    handleSaveAs,
    openPalette,
  ]);

  const topMenus: TopMenuDefinition[] = useMemo(
    () => [
      {
        id: 'file',
        label: 'File',
        items: [
          {
            id: 'new-file',
            label: 'New File',
            shortcut: 'Ctrl+N',
            onSelect: handleNewUntitledFile,
          },
          {
            id: 'open-file',
            label: 'Open File...',
            shortcut: 'Ctrl+O',
            onSelect: () => void handleOpenFileDialog(),
          },
          {
            id: 'open-folder',
            label: 'Open Folder...',
            shortcut: 'Ctrl+Shift+O',
            onSelect: () => void handleOpenFolder(),
          },
          {
            id: 'open-recent',
            label: 'Open Recent',
            submenu:
              recentWorkspaces.length > 0
                ? recentWorkspaces.map((dir) => ({
                    id: `recent-${dir}`,
                    label: dir,
                    onSelect: () => void handleOpenRecent(dir),
                  }))
                : [
                    {
                      id: 'recent-empty',
                      label: 'No Recent Folders',
                      disabled: true,
                    },
                  ],
          },
          { type: 'separator' },
          {
            id: 'save',
            label: 'Save',
            shortcut: 'Ctrl+S',
            disabled: !activeTab,
            onSelect: () => void handleSaveActive(),
          },
          {
            id: 'save-as',
            label: 'Save As...',
            shortcut: 'Ctrl+Shift+S',
            disabled: !activeTab,
            onSelect: () => void handleSaveAs(),
          },
          { type: 'separator' },
          {
            id: 'close-editor',
            label: 'Close Editor',
            shortcut: 'Ctrl+W',
            disabled: !activeTab,
            onSelect: () => activeTab && handleCloseTab(activeTab.path),
          },
          {
            id: 'exit',
            label: 'Exit',
            onSelect: () => void bridge.window.close(),
          },
        ],
      },
      {
        id: 'edit',
        label: 'Edit',
        items: [
          {
            id: 'undo',
            label: 'Undo',
            shortcut: 'Ctrl+Z',
            disabled: !activeTab,
            onSelect: () => triggerEditorAction('undo'),
          },
          {
            id: 'redo',
            label: 'Redo',
            shortcut: 'Ctrl+Y',
            disabled: !activeTab,
            onSelect: () => triggerEditorAction('redo'),
          },
          { type: 'separator' },
          {
            id: 'cut',
            label: 'Cut',
            shortcut: 'Ctrl+X',
            disabled: !activeTab,
            onSelect: () => triggerEditorAction('cut'),
          },
          {
            id: 'copy',
            label: 'Copy',
            shortcut: 'Ctrl+C',
            disabled: !activeTab,
            onSelect: () => triggerEditorAction('copy'),
          },
          {
            id: 'paste',
            label: 'Paste',
            shortcut: 'Ctrl+V',
            disabled: !activeTab,
            onSelect: () => triggerEditorAction('paste'),
          },
          { type: 'separator' },
          {
            id: 'find',
            label: 'Find',
            shortcut: 'Ctrl+F',
            disabled: !activeTab,
            onSelect: () => triggerEditorAction('find'),
          },
          {
            id: 'replace',
            label: 'Replace',
            shortcut: 'Ctrl+H',
            disabled: !activeTab,
            onSelect: () => triggerEditorAction('replace'),
          },
        ],
      },
      {
        id: 'selection',
        label: 'Selection',
        items: [
          {
            id: 'select-all',
            label: 'Select All',
            shortcut: 'Ctrl+A',
            disabled: !activeTab,
            onSelect: () => triggerEditorAction('selectAll'),
          },
          {
            id: 'expand-selection',
            label: 'Expand Selection',
            shortcut: 'Shift+Alt+Right',
            disabled: !activeTab,
            onSelect: () => triggerEditorAction('expandSelection'),
          },
        ],
      },
      {
        id: 'view',
        label: 'View',
        items: [
          {
            id: 'command-palette',
            label: 'Command Palette...',
            shortcut: 'Ctrl+Shift+P',
            onSelect: () => openPalette('commands'),
          },
          { type: 'separator' },
          {
            id: 'view-explorer',
            label: 'Explorer',
            onSelect: () => {
              setActiveView('explorer');
              setIsSidebarOpen(true);
            },
          },
          {
            id: 'view-search',
            label: 'Search',
            onSelect: () => {
              setActiveView('search');
              setIsSidebarOpen(true);
            },
          },
          {
            id: 'view-extensions',
            label: 'Extensions',
            onSelect: () => {
              setActiveView('extensions');
              setIsSidebarOpen(true);
            },
          },
          {
            id: 'view-problems',
            label: 'Problems',
            onSelect: () => {
              setActiveBottomTab('problems');
              setIsTerminalOpen(true);
            },
          },
          {
            id: 'view-ai',
            label: 'AI Assistant',
            shortcut: 'Ctrl+L',
            onSelect: () => setIsAiOpen((prev) => !prev),
          },
          { type: 'separator' },
          {
            id: 'toggle-terminal',
            label: 'Toggle Terminal',
            shortcut: 'Ctrl+J',
            onSelect: () => setIsTerminalOpen((prev) => !prev),
          },
          {
            id: 'toggle-sidebar',
            label: 'Toggle Sidebar',
            shortcut: 'Ctrl+B',
            onSelect: () => setIsSidebarOpen((prev) => !prev),
          },
        ],
      },
      {
        id: 'go',
        label: 'Go',
        items: [
          {
            id: 'go-file',
            label: 'Go to File...',
            shortcut: 'Ctrl+P',
            onSelect: () => openPalette('files'),
          },
          {
            id: 'go-line',
            label: 'Go to Line...',
            shortcut: 'Ctrl+G',
            disabled: !activeTab,
            onSelect: () => openPalette('line'),
          },
        ],
      },
      {
        id: 'run',
        label: 'Run',
        items: [
          {
            id: 'run-active',
            label: 'Run Active File',
            shortcut: 'F5',
            disabled: !activeTab,
            onSelect: () => void handleRunActiveFile(),
          },
        ],
      },
      {
        id: 'terminal',
        label: 'Terminal',
        items: [
          {
            id: 'new-terminal',
            label: 'New Terminal',
            onSelect: () => {
              setIsTerminalOpen(true);
              setActiveBottomTab('terminal');
              window.requestAnimationFrame(() => terminalRef.current?.newTerminal());
            },
          },
          {
            id: 'split-terminal',
            label: 'Split Terminal',
            onSelect: () => {
              setIsTerminalOpen(true);
              setActiveBottomTab('terminal');
              window.requestAnimationFrame(() => terminalRef.current?.splitTerminal());
            },
          },
          {
            id: 'clear-terminal',
            label: 'Clear Terminal',
            onSelect: () => {
              setIsTerminalOpen(true);
              setActiveBottomTab('terminal');
              window.requestAnimationFrame(() => terminalRef.current?.clearActiveTerminal());
            },
          },
        ],
      },
    ],
    [
      activeTab,
      handleCloseTab,
      handleNewUntitledFile,
      handleOpenFileDialog,
      handleOpenFolder,
      handleOpenRecent,
      handleRunActiveFile,
      handleSaveActive,
      handleSaveAs,
      openPalette,
      recentWorkspaces,
      triggerEditorAction,
    ],
  );

  const paletteCommands: PaletteCommand[] = useMemo(
    () => [
      { id: 'cmd-new-file', category: 'File', label: 'New File', shortcut: 'Ctrl+N', run: handleNewUntitledFile },
      { id: 'cmd-open-file', category: 'File', label: 'Open File', shortcut: 'Ctrl+O', run: () => void handleOpenFileDialog() },
      { id: 'cmd-open-folder', category: 'File', label: 'Open Folder', shortcut: 'Ctrl+Shift+O', run: () => void handleOpenFolder() },
      { id: 'cmd-save', category: 'File', label: 'Save', shortcut: 'Ctrl+S', run: () => void handleSaveActive() },
      { id: 'cmd-save-as', category: 'File', label: 'Save As', shortcut: 'Ctrl+Shift+S', run: () => void handleSaveAs() },
      { id: 'cmd-explorer', category: 'View', label: 'Show Explorer', run: () => { setActiveView('explorer'); setIsSidebarOpen(true); } },
      { id: 'cmd-search', category: 'View', label: 'Show Global Search', run: () => { setActiveView('search'); setIsSidebarOpen(true); } },
      { id: 'cmd-extensions', category: 'View', label: 'Show Extensions', run: () => { setActiveView('extensions'); setIsSidebarOpen(true); } },
      { id: 'cmd-problems', category: 'View', label: 'Show Problems', run: () => { setActiveBottomTab('problems'); setIsTerminalOpen(true); } },
      { id: 'cmd-output', category: 'View', label: 'Show Output', run: () => { setActiveBottomTab('output'); setIsTerminalOpen(true); } },
      { id: 'cmd-sidebar', category: 'View', label: 'Toggle Sidebar', shortcut: 'Ctrl+B', run: () => setIsSidebarOpen((p) => !p) },
      { id: 'cmd-terminal', category: 'View', label: 'Toggle Terminal', shortcut: 'Ctrl+J', run: () => setIsTerminalOpen((p) => !p) },
      { id: 'cmd-ai', category: 'View', label: 'Toggle AI Assistant', shortcut: 'Ctrl+L', run: () => setIsAiOpen((p) => !p) },
      { id: 'cmd-run', category: 'Run', label: 'Run Active File', shortcut: 'F5', run: () => void handleRunActiveFile() },
      { id: 'cmd-term-new', category: 'Terminal', label: 'New Terminal', run: () => { setIsTerminalOpen(true); setActiveBottomTab('terminal'); terminalRef.current?.newTerminal(); } },
      { id: 'cmd-term-split', category: 'Terminal', label: 'Split Terminal', run: () => { setIsTerminalOpen(true); setActiveBottomTab('terminal'); terminalRef.current?.splitTerminal(); } },
      { id: 'cmd-term-clear', category: 'Terminal', label: 'Clear Terminal', run: () => terminalRef.current?.clearActiveTerminal() },
      { id: 'cmd-settings', category: 'Preferences', label: 'Open AI Settings', run: () => setIsSettingsOpen(true) },
    ],
    [
      handleNewUntitledFile,
      handleOpenFileDialog,
      handleOpenFolder,
      handleRunActiveFile,
      handleSaveActive,
      handleSaveAs,
    ],
  );

  const dirtyPaths = useMemo(
    () => new Set(tabs.filter((t) => t.isDirty).map((t) => t.path)),
    [tabs],
  );

  const activeAiContext: EditorContextPayload | null = useMemo(() => {
    if (!activeTab) return null;
    return {
      filePath: activeTab.path,
      relativePath: activeTab.relativePath,
      language: activeTab.language,
      content: activeTab.content,
      cursorLine: cursor.line,
      selection: selectionText || undefined,
    };
  }, [activeTab, cursor.line, selectionText]);

  const handleConsumePendingInlineFix = useCallback(() => {
    setPendingInlineFix(null);
  }, []);

  const handleConsumeQueuedPrompt = useCallback(() => {
    setQueuedAiPrompt(null);
  }, []);

  const handleFixProblemWithAi = useCallback(
    (problem: IdeProblem) => {
      const instruction = `Fix this ${problem.severity} at line ${problem.line}, column ${problem.column}: ${problem.message}`;
      setPendingInlineFix({
        id: Date.now(),
        filePath: problem.filePath,
        line: problem.line,
        column: problem.column,
        instruction,
      });
      void openFilePathInEditor(problem.filePath, {
        line: problem.line,
        column: problem.column,
      });
    },
    [openFilePathInEditor],
  );

  const handleFixTerminalErrorWithAi = useCallback(
    (errorLog: string) => {
      const promptParts = [
        'Analyze the following terminal error, explain the root cause concisely, and provide a fix as a code block that I can apply using Apply Code:',
        '',
        '```text',
        errorLog,
        '```',
      ];
      if (activeTab) {
        promptParts.push(
          '',
          `Active file: ${activeTab.relativePath} (cursor at line ${cursor.line})`,
        );
      }
      setIsAiOpen(true);
      setQueuedAiPrompt({
        id: `term-err-${Date.now()}`,
        prompt: promptParts.join('\n'),
        forceAttachContext: true,
      });
    },
    [activeTab, cursor.line],
  );

  return (
    <div className="flex h-screen w-screen flex-col bg-ide-bg text-ide-text">
      <TitleBar
        workspaceName={workspace?.name ?? null}
        menus={topMenus}
        isSidebarOpen={isSidebarOpen}
        isTerminalOpen={isTerminalOpen}
        isAiOpen={isAiOpen}
        onOpenCommandPalette={() => openPalette('files')}
        onToggleSidebar={() => setIsSidebarOpen((p) => !p)}
        onToggleTerminal={() => setIsTerminalOpen((p) => !p)}
        onToggleAi={() => setIsAiOpen((p) => !p)}
        onMinimize={() => void bridge.window.minimize()}
        onToggleMaximize={async () => {
          const next = await bridge.window.toggleMaximize();
          setIsMaximized(next);
        }}
        onCloseWindow={() => void bridge.window.close()}
        isMaximized={isMaximized}
      />

      <div className="flex min-h-0 flex-1">
        {/* Far-Left Activity Bar */}
        <ActivityBar
          activeView={activeView}
          isSidebarOpen={isSidebarOpen}
          onSelectView={handleSelectActivity}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />

        {/* Primary Sidebar (Explorer / Global Search / Extensions) */}
        {isSidebarOpen && (
          <aside
            aria-label="Primary Sidebar"
            className="flex w-64 shrink-0 flex-col border-r border-ide-border bg-ide-surface"
          >
            {activeView === 'explorer' && (
              <>
                <div className="flex h-9 shrink-0 items-center justify-between border-b border-ide-border px-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ide-muted">
                    Explorer
                  </span>
                  <div className="flex items-center gap-0.5">
                    {workspace && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setCreatingKind('file');
                            setCreatingName('');
                          }}
                          aria-label="New file in explorer"
                          title="New File"
                          className="rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                        >
                          <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCreatingKind('folder');
                            setCreatingName('');
                          }}
                          aria-label="New folder in explorer"
                          title="New Folder"
                          className="rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                        >
                          <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRefreshTree()}
                          aria-label="Refresh explorer"
                          title="Refresh"
                          className="rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleOpenFolder()}
                      aria-label="Open folder"
                      title="Open Folder"
                      className="rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-ide-accent" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {workspace && (
                  <div className="flex h-7 shrink-0 items-center border-b border-ide-border/60 bg-ide-elevated/60 px-3">
                    <span className="truncate text-xs font-semibold uppercase tracking-wide text-ide-text">
                      {workspace.name}
                    </span>
                  </div>
                )}

                {creatingKind && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleConfirmCreate();
                    }}
                    className="border-b border-ide-border bg-ide-elevated px-2.5 py-1.5"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={creatingName}
                      onChange={(e) => setCreatingName(e.target.value)}
                      onBlur={() => setCreatingKind(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setCreatingKind(null);
                        }
                      }}
                      placeholder={
                        creatingKind === 'file' ? 'New file name...' : 'New folder name...'
                      }
                      aria-label={
                        creatingKind === 'file' ? 'New file name' : 'New folder name'
                      }
                      className="w-full rounded border border-ide-accent bg-ide-bg px-2 py-1 text-xs text-ide-text focus:outline-none"
                    />
                  </form>
                )}

                <div className="ide-scroller min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
                  {workspace ? (
                    <FileTree
                      nodes={workspace.tree}
                      expandedPaths={expandedPaths}
                      loadingPaths={loadingPaths}
                      dirtyPaths={dirtyPaths}
                      activeFilePath={activeTabPath}
                      selectedPath={selectedTreeNode?.path ?? null}
                      renamingPath={renamingPath}
                      onToggleDir={(node) => void handleToggleDir(node)}
                      onSelectFile={handleSelectFile}
                      onSelectNode={setSelectedTreeNode}
                      onStartRename={(node) => setRenamingPath(node.path)}
                      onConfirmRename={(node, nextName) => void handleConfirmRename(node, nextName)}
                      onCancelRename={() => setRenamingPath(null)}
                      onDeleteNode={(node) => void handleDeleteNode(node)}
                    />
                  ) : (
                    <div className="flex flex-col items-start gap-3 p-4 text-xs text-ide-muted">
                      <p className="leading-relaxed">
                        No folder opened yet. Open a local project folder to browse files and edit code.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleOpenFolder()}
                        className="inline-flex items-center gap-1.5 rounded bg-ide-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-ide-accent-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                      >
                        <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Open Folder</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            {activeView === 'search' && (
              <SearchPanel
                workspaceRoot={workspace?.rootPath ?? null}
                onOpenMatch={(filePath, line, column) => {
                  void openFilePathInEditor(filePath, { line, column });
                }}
              />
            )}

            {activeView === 'extensions' && (
              <ExtensionsPanel
                extensionsState={extensionsState}
                onStateChange={(nextState, logMsg) => {
                  syncExtensionsToMonaco(nextState);
                  showTransientStatus(logMsg);
                  appendOutputLog(logMsg);
                }}
              />
            )}
          </aside>
        )}

        {/* Center Area: Tabs + Breadcrumbs + Monaco / Welcome + Resizable Bottom Panel */}
        <div className="flex min-w-0 flex-1 flex-col bg-ide-bg">
          <main className="flex min-h-0 min-w-0 flex-1 flex-col bg-ide-bg">
            {errorBanner && (
              <div
                role="alert"
                className="flex shrink-0 items-center justify-between border-b border-ide-danger/40 bg-ide-danger/10 px-3 py-1.5 text-xs text-red-300"
              >
                <span className="truncate">{errorBanner}</span>
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="ml-3 shrink-0 rounded px-1.5 py-0.5 text-[11px] hover:bg-ide-danger/20"
                >
                  Dismiss
                </button>
              </div>
            )}

            <EditorTabs
              tabs={tabs}
              activeTabPath={activeTabPath}
              onSelectTab={setActiveTabPath}
              onCloseTab={handleCloseTab}
              onSaveActive={() => void handleSaveActive()}
            />

            {activeTab && (
              <Breadcrumbs
                workspaceName={workspace?.name ?? null}
                workspaceRoot={workspace?.rootPath ?? null}
                relativePath={activeTab.relativePath}
                onSelectFolder={(folderPath) => {
                  setActiveView('explorer');
                  setIsSidebarOpen(true);
                  setExpandedPaths((prev) => new Set(prev).add(folderPath));
                }}
                onSelectFile={() => monacoRef.current?.focus()}
              />
            )}

            <div className="min-h-0 flex-1">
              {activeTab ? (
                <MonacoWrapper
                  ref={monacoRef}
                  tab={activeTab}
                  themeId={activeThemeId}
                  pendingInlineFix={pendingInlineFix}
                  onConsumePendingInlineFix={handleConsumePendingInlineFix}
                  onChangeContent={handleChangeContent}
                  onSaveFile={() => void handleSaveActive()}
                  onCursorChange={(line, column) => setCursor({ line, column })}
                  onSelectionChange={setSelectionText}
                  onNotify={showTransientStatus}
                  onOpenSettings={() => setIsSettingsOpen(true)}
                />
              ) : (
                <WelcomeTab
                  recentWorkspaces={recentWorkspaces}
                  onNewFile={handleNewUntitledFile}
                  onOpenFolder={() => void handleOpenFolder()}
                  onOpenCommandPalette={() => openPalette('commands')}
                  onOpenAiSettings={() => setIsSettingsOpen(true)}
                  onOpenRecent={(dir) => void handleOpenRecent(dir)}
                />
              )}
            </div>
          </main>

          <TerminalPanel
            ref={terminalRef}
            workspaceRoot={workspace?.rootPath ?? null}
            isOpen={isTerminalOpen}
            activePanelTab={activeBottomTab}
            onChangePanelTab={setActiveBottomTab}
            height={terminalHeight}
            onResizeHeight={setTerminalHeight}
            onClose={() => setIsTerminalOpen(false)}
            onError={(msg) => setErrorBanner(msg)}
            problems={problems}
            onSelectProblem={(problem) => {
              void openFilePathInEditor(problem.filePath, {
                line: problem.line,
                column: problem.column,
              });
            }}
            onFixProblemWithAi={handleFixProblemWithAi}
            onFixTerminalErrorWithAi={handleFixTerminalErrorWithAi}
            outputLogs={outputLogs}
            onClearOutput={() => setOutputLogs([])}
          />
        </div>

        {/* Right Sidebar: AI Assistant */}
        <AiSidebar
          isOpen={isAiOpen}
          settings={aiSettings}
          activeContext={activeAiContext}
          queuedPrompt={queuedAiPrompt}
          onConsumeQueuedPrompt={handleConsumeQueuedPrompt}
          onClose={() => setIsAiOpen(false)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          onApplyCode={(code) => monacoRef.current?.applyCode(code)}
        />
      </div>

      <StatusBar
        workspaceName={workspace?.name ?? null}
        activeTab={activeTab}
        cursor={cursor}
        statusMessage={statusMessage}
        ipcReady={ipcReady}
        errorCount={errorCount}
        warningCount={warningCount}
        isTerminalOpen={isTerminalOpen}
        isAiOpen={isAiOpen}
        onOpenProblems={() => {
          setActiveBottomTab('problems');
          setIsTerminalOpen(true);
        }}
        onToggleTerminal={() => setIsTerminalOpen((prev) => !prev)}
        onToggleAi={() => setIsAiOpen((prev) => !prev)}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <CommandPalette
        isOpen={paletteOpen}
        mode={paletteMode}
        commands={paletteCommands}
        files={workspace?.tree ?? []}
        hasActiveFile={Boolean(activeTab)}
        onClose={() => setPaletteOpen(false)}
        onSelectFile={(node) => void openFilePathInEditor(node.path)}
        onGoToLine={(line) => monacoRef.current?.revealLine(line, 1)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        currentSettings={aiSettings}
        onClose={() => setIsSettingsOpen(false)}
        onSaved={(updated) => {
          setAiSettings(updated);
          showTransientStatus(`Saved ${updated.provider} (${updated.model})`);
          appendOutputLog(`Updated AI settings: ${updated.provider} (${updated.model})`);
        }}
      />
    </div>
  );
}

export default App;

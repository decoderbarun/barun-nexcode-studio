import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Columns2,
  Eraser,
  Info,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { TerminalSessionInfo } from '@shared/types';
import type { IdeProblem } from '../../lib/diagnostics';
import { DEFAULT_TERMINAL_ERROR_LINES } from '../../lib/terminal-errors';
import { TerminalInstance, type TerminalInstanceHandle } from './TerminalInstance';

export type BottomPanelTab = 'terminal' | 'problems' | 'output';

export interface OutputLogEntry {
  id: string;
  timestamp: string;
  message: string;
}

export interface TerminalPanelHandle {
  newTerminal: () => void;
  splitTerminal: () => void;
  clearActiveTerminal: () => void;
  runCommand: (command: string) => void;
}

interface TerminalPane {
  paneId: string;
  cwd?: string;
  resolvedCwd?: string;
  shell?: string;
  exited?: boolean;
}

interface TerminalTab {
  tabId: string;
  label: string;
  panes: TerminalPane[];
}

interface TerminalPanelProps {
  workspaceRoot: string | null;
  isOpen: boolean;
  activePanelTab: BottomPanelTab;
  onChangePanelTab: (tab: BottomPanelTab) => void;
  height: number;
  onResizeHeight: (nextHeight: number) => void;
  onClose: () => void;
  onError: (message: string) => void;
  problems: IdeProblem[];
  onSelectProblem: (problem: IdeProblem) => void;
  onFixProblemWithAi: (problem: IdeProblem) => void;
  onFixTerminalErrorWithAi: (errorLog: string) => void;
  outputLogs: OutputLogEntry[];
  onClearOutput: () => void;
}

const MIN_HEIGHT = 120;
const DEFAULT_HEIGHT = 260;

export const TerminalPanel = forwardRef<TerminalPanelHandle, TerminalPanelProps>(
  function TerminalPanel(
    {
      workspaceRoot,
      isOpen,
      activePanelTab,
      onChangePanelTab,
      height,
      onResizeHeight,
      onClose,
      onError,
      problems,
      onSelectProblem,
      onFixProblemWithAi,
      onFixTerminalErrorWithAi,
      outputLogs,
      onClearOutput,
    },
    ref,
  ) {
    const nextIndexRef = useRef(1);
    const lastWorkspaceRef = useRef<string | null>(null);
    const paneRefs = useRef<Map<string, TerminalInstanceHandle>>(new Map());
    const outputScrollRef = useRef<HTMLDivElement | null>(null);
    const [paneErrors, setPaneErrors] = useState<
      Record<string, { hasError: boolean; dismissed: boolean }>
    >({});

    const createPaneDescriptor = useCallback((cwd?: string): TerminalPane => {
      const num = nextIndexRef.current;
      nextIndexRef.current += 1;
      return {
        paneId: `pane-${num}-${Date.now()}`,
        cwd,
      };
    }, []);

    const createTabDescriptor = useCallback(
      (cwd?: string): TerminalTab => {
        const pane = createPaneDescriptor(cwd);
        return {
          tabId: `term-${pane.paneId}`,
          label: 'Terminal',
          panes: [pane],
        };
      },
      [createPaneDescriptor],
    );

    const [tabs, setTabs] = useState<TerminalTab[]>(() => [
      createTabDescriptor(workspaceRoot ?? undefined),
    ]);
    const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0]?.tabId ?? '');
    const [activePaneId, setActivePaneId] = useState<string>(() => tabs[0]?.panes[0]?.paneId ?? '');
    const [isDragging, setIsDragging] = useState(false);

    useEffect(() => {
      if (outputScrollRef.current && activePanelTab === 'output') {
        outputScrollRef.current.scrollTop = outputScrollRef.current.scrollHeight;
      }
    }, [outputLogs, activePanelTab]);

    useEffect(() => {
      if (!workspaceRoot || lastWorkspaceRef.current === workspaceRoot) {
        return;
      }
      const previousWorkspace = lastWorkspaceRef.current;
      lastWorkspaceRef.current = workspaceRoot;

      const newTab = createTabDescriptor(workspaceRoot);
      setTabs((prev) => {
        if (
          previousWorkspace === null &&
          prev.length === 1 &&
          prev[0].panes.length === 1 &&
          !prev[0].panes[0].cwd
        ) {
          return [newTab];
        }
        return [...prev, newTab];
      });
      setActiveTabId(newTab.tabId);
      setActivePaneId(newTab.panes[0].paneId);
    }, [workspaceRoot, createTabDescriptor]);

    const handleNewTerminal = useCallback(() => {
      onChangePanelTab('terminal');
      const newTab = createTabDescriptor(workspaceRoot ?? undefined);
      setTabs((prev) => [...prev, newTab]);
      setActiveTabId(newTab.tabId);
      setActivePaneId(newTab.panes[0].paneId);
    }, [workspaceRoot, createTabDescriptor, onChangePanelTab]);

    const handleSplitTerminal = useCallback(() => {
      onChangePanelTab('terminal');
      const newPane = createPaneDescriptor(workspaceRoot ?? undefined);
      setTabs((prev) =>
        prev.map((tab) =>
          tab.tabId === activeTabId
            ? { ...tab, panes: [...tab.panes, newPane] }
            : tab,
        ),
      );
      setActivePaneId(newPane.paneId);
    }, [activeTabId, createPaneDescriptor, onChangePanelTab, workspaceRoot]);

    const handleClearActive = useCallback(() => {
      const targetId = activePaneId || tabs.find((t) => t.tabId === activeTabId)?.panes[0]?.paneId;
      if (targetId) {
        paneRefs.current.get(targetId)?.clear();
        setPaneErrors((prev) => {
          if (!prev[targetId]) return prev;
          const next = { ...prev };
          delete next[targetId];
          return next;
        });
      }
    }, [activePaneId, activeTabId, tabs]);

    useImperativeHandle(
      ref,
      () => ({
        newTerminal: handleNewTerminal,
        splitTerminal: handleSplitTerminal,
        clearActiveTerminal: handleClearActive,
        runCommand(command: string) {
          onChangePanelTab('terminal');
          const currentTab = tabs.find((t) => t.tabId === activeTabId) ?? tabs[0];
          const targetId =
            (activePaneId && currentTab?.panes.some((p) => p.paneId === activePaneId)
              ? activePaneId
              : currentTab?.panes[0]?.paneId) ?? '';
          if (targetId) {
            paneRefs.current.get(targetId)?.sendCommand(command);
          }
        },
      }),
      [
        activePaneId,
        activeTabId,
        handleClearActive,
        handleNewTerminal,
        handleSplitTerminal,
        onChangePanelTab,
        tabs,
      ],
    );

    const handleCloseTab = useCallback(
      (tabId: string) => {
        setTabs((prev) => {
          const index = prev.findIndex((t) => t.tabId === tabId);
          const next = prev.filter((t) => t.tabId !== tabId);
          if (next.length === 0) {
            onClose();
            const replacement = createTabDescriptor(workspaceRoot ?? undefined);
            setActiveTabId(replacement.tabId);
            setActivePaneId(replacement.panes[0].paneId);
            return [replacement];
          }
          if (activeTabId === tabId) {
            const fallback = next[index] ?? next[index - 1] ?? next[0];
            setActiveTabId(fallback.tabId);
            setActivePaneId(fallback.panes[0].paneId);
          }
          return next;
        });
      },
      [activeTabId, createTabDescriptor, onClose, workspaceRoot],
    );

    const handleSessionReady = useCallback((paneId: string, info: TerminalSessionInfo) => {
      setTabs((prev) =>
        prev.map((tab) => {
          if (!tab.panes.some((p) => p.paneId === paneId)) return tab;
          return {
            ...tab,
            label: info.shell,
            panes: tab.panes.map((p) =>
              p.paneId === paneId ? { ...p, resolvedCwd: info.cwd, shell: info.shell } : p,
            ),
          };
        }),
      );
    }, []);

    const handleSessionExit = useCallback((paneId: string) => {
      setTabs((prev) =>
        prev.map((tab) => ({
          ...tab,
          panes: tab.panes.map((p) => (p.paneId === paneId ? { ...p, exited: true } : p)),
        })),
      );
    }, []);

    const handleTerminalErrorDetected = useCallback((paneId: string) => {
      setPaneErrors((prev) => {
        const current = prev[paneId];
        if (current?.hasError && !current.dismissed) {
          return prev;
        }
        return {
          ...prev,
          [paneId]: { hasError: true, dismissed: false },
        };
      });
    }, []);

    const handlePointerDownResize = useCallback(
      (event: React.PointerEvent<HTMLDivElement>) => {
        event.preventDefault();
        const startY = event.clientY;
        const startHeight = height;
        const maxHeight = Math.max(MIN_HEIGHT, Math.floor(window.innerHeight * 0.75));
        setIsDragging(true);

        const onPointerMove = (moveEvent: PointerEvent) => {
          const delta = startY - moveEvent.clientY;
          const clamped = Math.max(MIN_HEIGHT, Math.min(maxHeight, startHeight + delta));
          onResizeHeight(clamped);
        };

        const onPointerUp = () => {
          setIsDragging(false);
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', onPointerUp);
        };

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
      },
      [height, onResizeHeight],
    );

    const handleKeyDownResize = useCallback(
      (event: React.KeyboardEvent<HTMLDivElement>) => {
        const step = event.shiftKey ? 50 : 20;
        const maxHeight = Math.max(MIN_HEIGHT, Math.floor(window.innerHeight * 0.75));
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          onResizeHeight(Math.min(maxHeight, height + step));
        } else if (event.key === 'ArrowDown') {
          event.preventDefault();
          onResizeHeight(Math.max(MIN_HEIGHT, height - step));
        }
      },
      [height, onResizeHeight],
    );

    const activeTab = tabs.find((t) => t.tabId === activeTabId) ?? tabs[0];
    const activePane =
      activeTab?.panes.find((p) => p.paneId === activePaneId) ?? activeTab?.panes[0];
    const activePaneError = activePane ? paneErrors[activePane.paneId] : undefined;
    const showTerminalErrorPill = Boolean(
      activePaneError?.hasError && !activePaneError.dismissed,
    );

    const handleDismissTerminalError = useCallback(() => {
      if (!activePane) return;
      setPaneErrors((prev) => ({
        ...prev,
        [activePane.paneId]: { hasError: true, dismissed: true },
      }));
    }, [activePane]);

    const handleFixActiveTerminalError = useCallback(() => {
      if (!activePane) return;
      const recentOutput =
        paneRefs.current.get(activePane.paneId)?.getRecentOutput(DEFAULT_TERMINAL_ERROR_LINES) ??
        '';
      if (!recentOutput.trim()) return;
      onFixTerminalErrorWithAi(recentOutput);
    }, [activePane, onFixTerminalErrorWithAi]);

    return (
      <section
        aria-label="Bottom Workbench Panel"
        style={{ height: isOpen ? `${height}px` : '0px' }}
        className={`flex shrink-0 flex-col bg-ide-bg ${
          isOpen ? 'border-t border-ide-border' : 'hidden overflow-hidden'
        }`}
      >
        {/* Top Drag Resize Handle */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize bottom panel"
          aria-valuemin={MIN_HEIGHT}
          aria-valuemax={600}
          aria-valuenow={height}
          tabIndex={0}
          onPointerDown={handlePointerDownResize}
          onDoubleClick={() => onResizeHeight(DEFAULT_HEIGHT)}
          onKeyDown={handleKeyDownResize}
          className={`h-1 w-full shrink-0 cursor-row-resize transition-colors focus:outline-none focus-visible:bg-ide-accent ${
            isDragging ? 'bg-ide-accent' : 'bg-transparent hover:bg-ide-accent/70'
          }`}
        />

        {/* Bottom Panel Tabs Header (Terminal / Problems / Output) */}
        <div className="flex h-8 shrink-0 items-center justify-between gap-2 overflow-hidden border-b border-ide-border bg-ide-surface px-2">
          <div className="scrollbar-none flex min-w-0 flex-1 items-center gap-3 overflow-x-auto overflow-y-hidden">
            <div role="tablist" aria-label="Bottom panel views" className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                role="tab"
                aria-selected={activePanelTab === 'terminal'}
                onClick={() => onChangePanelTab('terminal')}
                className={`flex items-center gap-1.5 border-b-2 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors focus:outline-none ${
                  activePanelTab === 'terminal'
                    ? 'border-ide-accent text-ide-text'
                    : 'border-transparent text-ide-muted hover:text-ide-text'
                }`}
              >
                <span>Terminal</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activePanelTab === 'problems'}
                onClick={() => onChangePanelTab('problems')}
                className={`flex items-center gap-1.5 border-b-2 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors focus:outline-none ${
                  activePanelTab === 'problems'
                    ? 'border-ide-accent text-ide-text'
                    : 'border-transparent text-ide-muted hover:text-ide-text'
                }`}
              >
                <span>Problems</span>
                <span
                  className={`rounded-full px-1.5 py-0 text-[10px] font-mono ${
                    problems.length > 0
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-ide-elevated text-ide-subtle'
                  }`}
                >
                  {problems.length}
                </span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={activePanelTab === 'output'}
                onClick={() => onChangePanelTab('output')}
                className={`flex items-center gap-1.5 border-b-2 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider transition-colors focus:outline-none ${
                  activePanelTab === 'output'
                    ? 'border-ide-accent text-ide-text'
                    : 'border-transparent text-ide-muted hover:text-ide-text'
                }`}
              >
                <span>Output</span>
              </button>
            </div>

            {activePanelTab === 'terminal' && (
              <div
                role="tablist"
                aria-label="Terminal sessions"
                className="scrollbar-none flex min-w-0 items-center gap-1 overflow-x-auto overflow-y-hidden border-l border-ide-border pl-2"
              >
                {tabs.map((tab) => {
                  const isActive = tab.tabId === activeTab?.tabId;
                  const allExited = tab.panes.every((p) => p.exited);
                  return (
                    <div
                      key={tab.tabId}
                      className={`flex shrink-0 items-center rounded text-xs ${
                        isActive
                          ? 'bg-ide-active text-ide-text'
                          : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text'
                      }`}
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => {
                          setActiveTabId(tab.tabId);
                          setActivePaneId(tab.panes[0]?.paneId ?? '');
                        }}
                        className="px-2 py-0.5 text-[11px] font-medium focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                      >
                        {tab.label}
                        {tab.panes.length > 1 ? ` (${tab.panes.length})` : ''}
                        {allExited ? ' (exited)' : ''}
                      </button>
                      <button
                        type="button"
                        aria-label={`Kill ${tab.label}`}
                        onClick={() => handleCloseTab(tab.tabId)}
                        className="mr-1 rounded p-0.5 text-ide-muted hover:bg-ide-elevated hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex min-w-0 shrink items-center gap-1 overflow-hidden">
            {activePanelTab === 'terminal' && (
              <>
                {showTerminalErrorPill && (
                  <div
                    role="group"
                    aria-label="Terminal error quick fix"
                    className="inline-flex min-w-0 shrink items-center overflow-hidden rounded-full border border-rose-500/40 bg-rose-500/15 text-[11px] font-medium text-rose-200"
                  >
                    <button
                      type="button"
                      onClick={handleFixActiveTerminalError}
                      title="Send last 25 lines of terminal error output to AI Assistant"
                      className="inline-flex min-w-0 items-center gap-1 px-2 py-0.5 transition-colors hover:bg-rose-500/25 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                    >
                      <span className="truncate">Fix Terminal Error ✨</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDismissTerminalError}
                      aria-label="Dismiss terminal error pill"
                      title="Dismiss"
                      className="shrink-0 border-l border-rose-500/30 px-1.5 py-0.5 text-rose-300/80 transition-colors hover:bg-rose-500/25 hover:text-rose-100 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                )}
                {activePane?.resolvedCwd && (
                  <span className="hidden min-w-0 max-w-[180px] truncate rounded bg-ide-elevated px-2 py-0.5 font-mono text-[11px] text-ide-muted md:inline-block">
                    {activePane.resolvedCwd}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleNewTerminal}
                  aria-label="New shell tab"
                  title="New Shell Tab"
                  className="shrink-0 rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleSplitTerminal}
                  aria-label="Split terminal"
                  title="Split Terminal"
                  className="shrink-0 rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                >
                  <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleClearActive}
                  aria-label="Clear terminal"
                  title="Clear Terminal"
                  className="shrink-0 rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                >
                  <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </>
            )}

            {activePanelTab === 'output' && (
              <button
                type="button"
                onClick={onClearOutput}
                aria-label="Clear output"
                title="Clear Output"
                className="shrink-0 rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Hide bottom panel"
              title="Hide Panel"
              className="shrink-0 rounded p-1 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Panel Body */}
        <div className="min-h-0 flex-1 bg-ide-bg">
          {/* Terminal View (kept mounted so PTY sessions stay alive when viewing Problems/Output) */}
          <div className={`h-full w-full ${activePanelTab === 'terminal' ? 'block' : 'hidden'}`}>
            {tabs.map((tab) => {
              const isTabActive = tab.tabId === activeTab?.tabId;
              return (
                <div
                  key={tab.tabId}
                  className={`h-full w-full divide-x divide-ide-border ${
                    isTabActive ? 'flex' : 'hidden'
                  }`}
                >
                  {tab.panes.map((pane) => (
                    <div
                      key={pane.paneId}
                      onMouseDown={() => setActivePaneId(pane.paneId)}
                      className="h-full min-w-0 flex-1"
                    >
                      <TerminalInstance
                        ref={(instance) => {
                          if (instance) {
                            paneRefs.current.set(pane.paneId, instance);
                          } else {
                            paneRefs.current.delete(pane.paneId);
                          }
                        }}
                        paneId={pane.paneId}
                        cwd={pane.cwd}
                        isActive={
                          activePanelTab === 'terminal' &&
                          isTabActive &&
                          pane.paneId === activePane?.paneId
                        }
                        isPanelOpen={isOpen}
                        onSessionReady={handleSessionReady}
                        onSessionExit={handleSessionExit}
                        onError={onError}
                        onErrorDetected={handleTerminalErrorDetected}
                      />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          {/* Problems View */}
          {activePanelTab === 'problems' && (
            <div
              role="region"
              aria-label="Problems list"
              className="ide-scroller h-full overflow-y-auto p-1"
            >
              {problems.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-ide-subtle">
                  No problems have been detected in the open editors.
                </div>
              ) : (
                <ul className="divide-y divide-ide-border/40">
                  {problems.map((problem) => (
                    <li
                      key={problem.id}
                      className="flex w-full items-center gap-2 px-3 py-1.5 hover:bg-ide-hover"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectProblem(problem)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                      >
                        {problem.severity === 'error' ? (
                          <AlertCircle
                            className="h-3.5 w-3.5 shrink-0 text-ide-danger"
                            aria-hidden="true"
                          />
                        ) : problem.severity === 'warning' ? (
                          <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0 text-ide-warning"
                            aria-hidden="true"
                          />
                        ) : (
                          <Info
                            className="h-3.5 w-3.5 shrink-0 text-sky-400"
                            aria-hidden="true"
                          />
                        )}
                        <span className="min-w-0 flex-1 truncate text-ide-text">
                          {problem.message}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-ide-muted">
                          {problem.fileName} [{problem.line}, {problem.column}]
                        </span>
                      </button>
                      {(problem.severity === 'error' || problem.severity === 'warning') && (
                        <button
                          type="button"
                          onClick={() => onFixProblemWithAi(problem)}
                          className="inline-flex shrink-0 items-center gap-1 rounded border border-ide-accent/40 bg-ide-accent/15 px-2 py-0.5 text-[11px] font-medium text-ide-accent transition-colors hover:bg-ide-accent/25 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                        >
                          <span>Fix with AI ✨</span>
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Output View */}
          {activePanelTab === 'output' && (
            <div
              ref={outputScrollRef}
              role="region"
              aria-label="IDE Output Logs"
              className="ide-scroller h-full overflow-y-auto px-3 py-2 font-mono text-xs text-ide-muted space-y-1"
            >
              {outputLogs.length === 0 ? (
                <div className="text-ide-subtle">No output logs yet.</div>
              ) : (
                outputLogs.map((entry) => (
                  <div key={entry.id} className="flex gap-2">
                    <span className="shrink-0 text-ide-subtle">[{entry.timestamp}]</span>
                    <span className="text-ide-text/90">{entry.message}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </section>
    );
  },
);

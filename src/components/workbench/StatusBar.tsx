import {
  AlertCircle,
  AlertTriangle,
  Settings,
  Sparkles,
  TerminalSquare,
} from 'lucide-react';
import type { EditorTab } from '@shared/types';

interface StatusBarProps {
  workspaceName: string | null;
  activeTab: EditorTab | null;
  cursor: { line: number; column: number };
  statusMessage: string | null;
  ipcReady: boolean;
  errorCount: number;
  warningCount: number;
  isTerminalOpen: boolean;
  isAiOpen: boolean;
  onOpenProblems: () => void;
  onToggleTerminal: () => void;
  onToggleAi: () => void;
  onOpenSettings: () => void;
}

export function StatusBar({
  workspaceName,
  activeTab,
  cursor,
  statusMessage,
  ipcReady,
  errorCount,
  warningCount,
  isTerminalOpen,
  isAiOpen,
  onOpenProblems,
  onToggleTerminal,
  onToggleAi,
  onOpenSettings,
}: StatusBarProps) {
  return (
    <footer className="flex h-6 shrink-0 items-center justify-between border-t border-ide-border bg-ide-surface px-3 text-[11px] text-ide-muted">
      <div className="flex items-center gap-3 min-w-0">
        <span className="inline-flex items-center gap-1.5 shrink-0">
          <span
            className={`h-2 w-2 rounded-full ${ipcReady ? 'bg-ide-success' : 'bg-ide-warning'}`}
            aria-hidden="true"
          />
          <span>{workspaceName ? workspaceName : 'No Workspace'}</span>
        </span>

        <button
          type="button"
          onClick={onOpenProblems}
          aria-label={`Problems: ${errorCount} errors, ${warningCount} warnings`}
          className="inline-flex items-center gap-2 rounded px-1.5 py-0.5 transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
        >
          <span className="inline-flex items-center gap-1">
            <AlertCircle
              className={`h-3 w-3 ${errorCount > 0 ? 'text-ide-danger' : 'text-ide-subtle'}`}
              aria-hidden="true"
            />
            <span>{errorCount}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <AlertTriangle
              className={`h-3 w-3 ${warningCount > 0 ? 'text-ide-warning' : 'text-ide-subtle'}`}
              aria-hidden="true"
            />
            <span>{warningCount}</span>
          </span>
        </button>

        {activeTab && (
          <span className="truncate text-ide-subtle">{activeTab.relativePath}</span>
        )}
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <span aria-live="polite" className="text-ide-text/90">
          {statusMessage ?? ''}
        </span>
        {activeTab && (
          <>
            <span>
              Ln {cursor.line}, Col {cursor.column}
            </span>
            <span className="uppercase text-ide-subtle">{activeTab.language}</span>
          </>
        )}
        <button
          type="button"
          onClick={onToggleTerminal}
          aria-pressed={isTerminalOpen}
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent ${
            isTerminalOpen
              ? 'bg-ide-accent-muted text-ide-text'
              : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text'
          }`}
        >
          <TerminalSquare className="h-3 w-3" aria-hidden="true" />
          <span>Terminal</span>
        </button>
        <button
          type="button"
          onClick={onToggleAi}
          aria-pressed={isAiOpen}
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent ${
            isAiOpen
              ? 'bg-ide-accent-muted text-ide-text'
              : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text'
          }`}
        >
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          <span>AI</span>
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Open AI settings"
          className="inline-flex items-center rounded p-0.5 text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
        >
          <Settings className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </footer>
  );
}

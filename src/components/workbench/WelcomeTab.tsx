import { Command, FilePlus2, Folder, FolderOpen, KeyRound, Sparkles } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface WelcomeTabProps {
  recentWorkspaces: string[];
  onNewFile: () => void;
  onOpenFolder: () => void;
  onOpenCommandPalette: () => void;
  onOpenAiSettings: () => void;
  onOpenRecent: (dirPath: string) => void;
}

function getFolderName(dirPath: string): string {
  const parts = dirPath.split(/[\\/]+/).filter(Boolean);
  return parts[parts.length - 1] || dirPath;
}

export function WelcomeTab({
  recentWorkspaces,
  onNewFile,
  onOpenFolder,
  onOpenCommandPalette,
  onOpenAiSettings,
  onOpenRecent,
}: WelcomeTabProps) {
  return (
    <div
      role="region"
      aria-label="Welcome to Barun NexCode Studio"
      className="ide-scroller flex h-full w-full items-center justify-center overflow-y-auto px-8 py-10"
    >
      <div className="w-full max-w-2xl space-y-8">
        {/* Hero */}
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-ide-border bg-ide-surface shadow-lg">
            <BrandLogo className="h-8 w-8" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-ide-text">
              Barun NexCode Studio
            </h1>
            <p className="mt-0.5 text-xs text-ide-muted">
              AI-powered desktop IDE by Barun Mishra — Monaco Editor, integrated terminal, and Open VSX extensions.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Quick Shortcuts */}
          <section aria-label="Start" className="space-y-2.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-ide-subtle">
              Start
            </h2>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={onNewFile}
                className="flex w-full items-center justify-between rounded-md border border-ide-border/80 bg-ide-surface px-3 py-2 text-left text-xs text-ide-text transition-colors hover:border-ide-accent/50 hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <span className="inline-flex items-center gap-2">
                  <FilePlus2 className="h-4 w-4 text-sky-400" aria-hidden="true" />
                  <span>New File</span>
                </span>
                <kbd className="rounded border border-ide-border bg-ide-bg px-1.5 py-0.5 font-mono text-[10px] text-ide-muted">
                  Ctrl+N
                </kbd>
              </button>

              <button
                type="button"
                onClick={onOpenFolder}
                className="flex w-full items-center justify-between rounded-md border border-ide-border/80 bg-ide-surface px-3 py-2 text-left text-xs text-ide-text transition-colors hover:border-ide-accent/50 hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <span className="inline-flex items-center gap-2">
                  <FolderOpen className="h-4 w-4 text-blue-400" aria-hidden="true" />
                  <span>Open Folder...</span>
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="flex w-full items-center justify-between rounded-md border border-ide-border/80 bg-ide-surface px-3 py-2 text-left text-xs text-ide-text transition-colors hover:border-ide-accent/50 hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <span className="inline-flex items-center gap-2">
                  <Command className="h-4 w-4 text-indigo-400" aria-hidden="true" />
                  <span>Command Palette</span>
                </span>
                <kbd className="rounded border border-ide-border bg-ide-bg px-1.5 py-0.5 font-mono text-[10px] text-ide-muted">
                  Ctrl+Shift+P
                </kbd>
              </button>

              <button
                type="button"
                onClick={onOpenAiSettings}
                className="flex w-full items-center justify-between rounded-md border border-ide-border/80 bg-ide-surface px-3 py-2 text-left text-xs text-ide-text transition-colors hover:border-ide-accent/50 hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <span className="inline-flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  <span>Configure AI Settings</span>
                </span>
                <Sparkles className="h-3.5 w-3.5 text-ide-accent" aria-hidden="true" />
              </button>
            </div>
          </section>

          {/* Recent Workspaces */}
          <section aria-label="Recent Workspaces" className="space-y-2.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-ide-subtle">
              Recent Workspaces
            </h2>
            {recentWorkspaces.length === 0 ? (
              <div className="rounded-md border border-dashed border-ide-border px-3 py-4 text-xs text-ide-subtle">
                No recent folders yet. Open a folder to get started.
              </div>
            ) : (
              <div className="space-y-1">
                {recentWorkspaces.map((dirPath) => (
                  <button
                    key={dirPath}
                    type="button"
                    onClick={() => onOpenRecent(dirPath)}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                  >
                    <Folder className="h-3.5 w-3.5 shrink-0 text-blue-400" aria-hidden="true" />
                    <span className="shrink-0 font-medium text-ide-accent">
                      {getFolderName(dirPath)}
                    </span>
                    <span className="min-w-0 truncate font-mono text-[11px] text-ide-subtle">
                      {dirPath}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { CaseSensitive, ChevronDown, ChevronRight, FileCode2, Loader2, Regex, Search } from 'lucide-react';
import type { SearchFileResult } from '@shared/types';
import { bridge } from '../../lib/bridge';

interface SearchPanelProps {
  workspaceRoot: string | null;
  onOpenMatch: (filePath: string, line: number, column: number) => void;
}

export function SearchPanel({ workspaceRoot, onOpenMatch }: SearchPanelProps) {
  const [query, setQuery] = useState('');
  const [isRegex, setIsRegex] = useState(false);
  const [matchCase, setMatchCase] = useState(false);
  const [results, setResults] = useState<SearchFileResult[]>([]);
  const [collapsedFiles, setCollapsedFiles] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workspaceRoot || query.trim().length === 0) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await bridge.fs.search({
          query,
          isRegex,
          matchCase,
        });
        if (!cancelled) {
          setResults(res);
          setCollapsedFiles(new Set());
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setResults([]);
          setError(err instanceof Error ? err.message : 'Search failed.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [workspaceRoot, query, isRegex, matchCase]);

  const toggleFile = (filePath: string) => {
    setCollapsedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(filePath)) {
        next.delete(filePath);
      } else {
        next.add(filePath);
      }
      return next;
    });
  };

  const totalMatches = results.reduce((sum, file) => sum + file.matches.length, 0);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-ide-border px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ide-muted">
          Search
        </span>
      </div>

      <div className="shrink-0 space-y-2 border-b border-ide-border/70 p-2.5">
        <div className="flex items-center gap-1 rounded border border-ide-border bg-ide-bg px-2 py-1 focus-within:border-ide-accent">
          <Search className="h-3.5 w-3.5 shrink-0 text-ide-subtle" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={workspaceRoot ? 'Search in workspace...' : 'Open a folder first'}
            disabled={!workspaceRoot}
            aria-label="Global workspace search"
            className="min-w-0 flex-1 bg-transparent text-xs text-ide-text placeholder:text-ide-subtle focus:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => setMatchCase((v) => !v)}
            aria-pressed={matchCase}
            aria-label="Match Case"
            title="Match Case"
            className={`rounded p-0.5 transition-colors ${
              matchCase
                ? 'bg-ide-accent text-white'
                : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text'
            }`}
          >
            <CaseSensitive className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setIsRegex((v) => !v)}
            aria-pressed={isRegex}
            aria-label="Use Regular Expression"
            title="Use Regular Expression"
            className={`rounded p-0.5 transition-colors ${
              isRegex
                ? 'bg-ide-accent text-white'
                : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text'
            }`}
          >
            <Regex className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {query.trim().length > 0 && !error && (
          <div className="flex items-center justify-between text-[11px] text-ide-subtle">
            <span>
              {loading
                ? 'Searching...'
                : `${totalMatches} result${totalMatches === 1 ? '' : 's'} in ${results.length} file${results.length === 1 ? '' : 's'}`}
            </span>
            {loading && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
          </div>
        )}

        {error && (
          <div className="rounded border border-ide-danger/40 bg-ide-danger/10 px-2 py-1 text-[11px] text-red-300">
            {error}
          </div>
        )}
      </div>

      <div className="ide-scroller min-h-0 flex-1 overflow-y-auto py-1">
        {!workspaceRoot ? (
          <div className="p-4 text-xs text-ide-subtle">
            Open a workspace folder to search across files.
          </div>
        ) : query.trim().length === 0 ? (
          <div className="p-4 text-xs text-ide-subtle">
            Enter text or a regular expression to search across the workspace.
          </div>
        ) : !loading && results.length === 0 && !error ? (
          <div className="p-4 text-xs text-ide-subtle">No results found.</div>
        ) : (
          results.map((file) => {
            const isCollapsed = collapsedFiles.has(file.path);
            return (
              <div key={file.path} className="text-xs">
                <button
                  type="button"
                  onClick={() => toggleFile(file.path)}
                  className="flex w-full items-center gap-1.5 px-2 py-1 text-left font-medium text-ide-text hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ide-muted" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ide-muted" aria-hidden="true" />
                  )}
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-400" aria-hidden="true" />
                  <span className="truncate">{file.name}</span>
                  <span className="ml-auto rounded-full bg-ide-elevated px-1.5 py-0.2 text-[10px] text-ide-muted">
                    {file.matches.length}
                  </span>
                </button>

                {!isCollapsed && (
                  <div className="space-y-0.5 pb-1">
                    {file.matches.map((match, idx) => (
                      <button
                        key={`${file.path}-${match.line}-${match.column}-${idx}`}
                        type="button"
                        onClick={() => onOpenMatch(file.path, match.line, match.column)}
                        className="flex w-full items-baseline gap-2 pl-7 pr-2 py-0.5 text-left font-mono text-[11px] text-ide-muted hover:bg-ide-accent-muted hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                      >
                        <span className="w-7 shrink-0 text-right text-ide-subtle">
                          {match.line}
                        </span>
                        <span className="truncate">{match.lineText.trim()}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

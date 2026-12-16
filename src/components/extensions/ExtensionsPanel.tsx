import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Palette,
  Search,
  Trash2,
} from 'lucide-react';
import type {
  ExtensionsStateView,
  InstalledExtension,
  OpenVsxExtension,
} from '@shared/types';
import { bridge } from '../../lib/bridge';

interface ExtensionsPanelProps {
  extensionsState: ExtensionsStateView;
  onStateChange: (nextState: ExtensionsStateView, logMessage: string) => void;
}

function PuzzleBadgeIcon() {
  return (
    <div
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-ide-border bg-ide-elevated text-ide-accent"
    >
      <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4">
        <path
          d="M19.439 7.85c0-1.08-.87-1.95-1.95-1.95h-3.07c-.27 0-.47-.24-.4-.5.19-.71.06-1.5-.42-2.11-.52-.67-1.36-1.02-2.21-.94-1.26.12-2.21 1.2-2.21 2.47 0 .2.03.4.08.58.07.26-.13.5-.4.5H5.79c-1.08 0-1.95.87-1.95 1.95v3.07c0 .27-.24.47-.5.4-.71-.19-1.5-.06-2.11.42-.67.52-1.02 1.36-.94 2.21.12 1.26 1.2 2.21 2.47 2.21.2 0 .4-.03.58-.08.26-.07.5.13.5.4v3.07c0 1.08.87 1.95 1.95 1.95h3.07c.27 0 .47-.24.4-.5-.19-.71-.06-1.5.42-2.11.52-.67 1.36-1.02 2.21-.94 1.26.12 2.21 1.2 2.21 2.47 0 .2-.03.4-.08.58-.07.26.13.5.4.5h3.07c1.08 0 1.95-.87 1.95-1.95v-3.07c0-.27.24-.47.5-.4.71.19 1.5.06 2.11-.42.67-.52 1.02-1.36.94-2.21-.12-1.26-1.2-2.21-2.47-2.21-.2 0-.4.03-.58.08-.26.07-.5-.13-.5-.4V7.85Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function ExtensionIcon({ iconUrl }: { iconUrl?: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  if (!iconUrl || failed) {
    return <PuzzleBadgeIcon />;
  }

  return (
    <img
      src={iconUrl}
      alt=""
      onError={() => setFailed(true)}
      className="h-7 w-7 shrink-0 rounded border border-ide-border/60 bg-ide-bg object-contain p-0.5"
    />
  );
}

function formatDownloads(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

export function ExtensionsPanel({
  extensionsState,
  onStateChange,
}: ExtensionsPanelProps) {
  const [query, setQuery] = useState('');
  const [marketplace, setMarketplace] = useState<OpenVsxExtension[]>([]);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSearching(true);
    setError(null);

    const timer = window.setTimeout(async () => {
      try {
        const searchTerm = query.trim() || 'theme';
        const results = await bridge.extensions.search(searchTerm);
        if (!cancelled) {
          setMarketplace(results);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : 'Failed to reach Open VSX Marketplace.',
          );
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const installedIds = new Set(extensionsState.installed.map((ext) => ext.id));

  const handleInstall = async (ext: OpenVsxExtension) => {
    setBusyId(ext.id);
    setError(null);
    try {
      const next = await bridge.extensions.install(ext);
      const installedExt = next.installed.find((item) => item.id === ext.id);
      const themeNote =
        installedExt && installedExt.themes.length > 0
          ? ` (applied theme "${installedExt.themes[0].label}")`
          : '';
      onStateChange(next, `Installed ${ext.displayName} (${ext.id})${themeNote}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : `Failed to install ${ext.displayName}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstall = async (ext: InstalledExtension) => {
    setBusyId(ext.id);
    setError(null);
    try {
      const next = await bridge.extensions.uninstall(ext.id);
      onStateChange(next, `Uninstalled ${ext.displayName} (${ext.id})`);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : `Failed to uninstall ${ext.displayName}.`,
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleActivateTheme = async (themeId: string, label: string) => {
    try {
      const next = await bridge.extensions.setActiveTheme(themeId);
      onStateChange(next, `Activated editor theme "${label}"`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to switch theme.');
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-ide-border px-3">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-ide-muted">
          Extensions
        </span>
        {extensionsState.activeThemeId !== 'ide-dark' && (
          <button
            type="button"
            onClick={() => void handleActivateTheme('ide-dark', 'NexCode Dark')}
            className="rounded px-1.5 py-0.5 text-[10px] text-ide-muted hover:bg-ide-hover hover:text-ide-text"
          >
            Reset Theme
          </button>
        )}
      </div>

      <div className="shrink-0 space-y-2 border-b border-ide-border/70 p-2.5">
        <div className="flex items-center gap-1.5 rounded border border-ide-border bg-ide-bg px-2 py-1 focus-within:border-ide-accent">
          <Search className="h-3.5 w-3.5 shrink-0 text-ide-subtle" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Open VSX Marketplace..."
            aria-label="Search Open VSX extensions"
            className="min-w-0 flex-1 bg-transparent text-xs text-ide-text placeholder:text-ide-subtle focus:outline-none"
          />
          {searching && (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-ide-accent" aria-hidden="true" />
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded border border-ide-danger/40 bg-ide-danger/10 px-2 py-1 text-[11px] text-red-300"
          >
            {error}
          </div>
        )}
      </div>

      <div className="ide-scroller min-h-0 flex-1 overflow-y-auto">
        {/* Installed Section */}
        <section aria-label="Installed Extensions" className="border-b border-ide-border/70">
          <div className="flex items-center justify-between bg-ide-elevated/60 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-ide-muted">
            <span>Installed</span>
            <span className="rounded-full bg-ide-active px-1.5 py-0.2 text-[10px]">
              {extensionsState.installed.length}
            </span>
          </div>

          {extensionsState.installed.length === 0 ? (
            <p className="px-3 py-3 text-[11px] text-ide-subtle">
              No extensions installed yet. Install a theme or snippet pack below.
            </p>
          ) : (
            <div className="divide-y divide-ide-border/50">
              {extensionsState.installed.map((ext) => {
                const isBusy = busyId === ext.id;
                const primaryTheme = ext.themes[0];
                const isThemeActive =
                  primaryTheme && extensionsState.activeThemeId === primaryTheme.id;

                return (
                  <div key={ext.id} className="space-y-1.5 p-2.5 hover:bg-ide-hover/50">
                    <div className="flex items-start gap-2">
                      <ExtensionIcon iconUrl={ext.iconUrl} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-semibold text-ide-text">
                            {ext.displayName}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-ide-subtle">
                            v{ext.version}
                          </span>
                        </div>
                        <div className="text-[10px] text-ide-muted">{ext.namespace}</div>
                      </div>
                    </div>

                    <p className="line-clamp-2 text-[11px] text-ide-muted">
                      {ext.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {ext.themes.map((theme) => {
                        const active = extensionsState.activeThemeId === theme.id;
                        return (
                          <button
                            key={theme.id}
                            type="button"
                            onClick={() => void handleActivateTheme(theme.id, theme.label)}
                            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                              active
                                ? 'bg-ide-success/20 text-ide-success border border-ide-success/40'
                                : 'bg-ide-elevated text-ide-text border border-ide-border hover:bg-ide-active'
                            }`}
                          >
                            {active ? (
                              <Check className="h-2.5 w-2.5" aria-hidden="true" />
                            ) : (
                              <Palette className="h-2.5 w-2.5" aria-hidden="true" />
                            )}
                            <span>{ext.themes.length > 1 ? theme.label : isThemeActive ? 'Active Theme' : 'Use Theme'}</span>
                          </button>
                        );
                      })}

                      {ext.snippets.length > 0 && (
                        <span className="rounded bg-ide-elevated px-1.5 py-0.5 text-[10px] text-sky-300">
                          {ext.snippets.length} snippets
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleUninstall(ext)}
                        className="ml-auto inline-flex items-center gap-1 rounded border border-ide-border bg-ide-elevated px-2 py-0.5 text-[10px] font-medium text-ide-muted hover:bg-ide-hover hover:text-red-300 disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-2.5 w-2.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="h-2.5 w-2.5" aria-hidden="true" />
                        )}
                        <span>Uninstall</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Marketplace Section */}
        <section aria-label="Open VSX Marketplace">
          <div className="flex items-center justify-between bg-ide-elevated/60 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-ide-muted">
            <span>Open VSX Marketplace</span>
            <span>{marketplace.length}</span>
          </div>

          {marketplace.length === 0 && !searching ? (
            <p className="px-3 py-4 text-xs text-ide-subtle">
              No matching extensions found.
            </p>
          ) : (
            <div className="divide-y divide-ide-border/50">
              {marketplace.map((ext) => {
                const isInstalled = installedIds.has(ext.id);
                const isBusy = busyId === ext.id;
                const installedMatch = extensionsState.installed.find((i) => i.id === ext.id);

                return (
                  <div key={ext.id} className="space-y-1.5 p-2.5 hover:bg-ide-hover/50">
                    <div className="flex items-start gap-2">
                      <ExtensionIcon iconUrl={ext.iconUrl} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-semibold text-ide-text">
                            {ext.displayName}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-ide-subtle">
                            v{ext.version}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-ide-muted">
                          <span className="truncate">{ext.namespace}</span>
                          <span className="inline-flex shrink-0 items-center gap-0.5 text-ide-subtle">
                            <Download className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>{formatDownloads(ext.downloadCount)}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {ext.description && (
                      <p className="line-clamp-2 text-[11px] leading-relaxed text-ide-muted">
                        {ext.description}
                      </p>
                    )}

                    <div className="flex items-center justify-end">
                      {isInstalled && installedMatch ? (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleUninstall(installedMatch)}
                          className="inline-flex items-center gap-1 rounded border border-ide-border bg-ide-elevated px-2.5 py-0.5 text-[11px] font-medium text-ide-muted hover:bg-ide-hover hover:text-red-300 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          )}
                          <span>Uninstall</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleInstall(ext)}
                          className="inline-flex items-center gap-1 rounded bg-ide-accent px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-ide-accent-hover disabled:opacity-50"
                        >
                          {isBusy ? (
                            <>
                              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              <span>Installing...</span>
                            </>
                          ) : (
                            <span>Install</span>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

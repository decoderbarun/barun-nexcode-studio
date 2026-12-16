import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, FileCode2, Hash, Search } from 'lucide-react';
import type { FileNode } from '@shared/types';

export type PaletteMode = 'commands' | 'files' | 'line';

export interface PaletteCommand {
  id: string;
  label: string;
  category?: string;
  shortcut?: string;
  run: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  mode: PaletteMode;
  commands: PaletteCommand[];
  files: FileNode[];
  hasActiveFile: boolean;
  onClose: () => void;
  onSelectFile: (node: FileNode) => void;
  onGoToLine: (line: number) => void;
}

function flattenFiles(nodes: FileNode[]): FileNode[] {
  const out: FileNode[] = [];
  const walk = (list: FileNode[]) => {
    for (const node of list) {
      if (node.isDirectory) {
        if (node.children) walk(node.children);
      } else {
        out.push(node);
      }
    }
  };
  walk(nodes);
  return out;
}

export function CommandPalette({
  isOpen,
  mode,
  commands,
  files,
  hasActiveFile,
  onClose,
  onSelectFile,
  onGoToLine,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'commands') {
      setQuery('>');
    } else if (mode === 'line') {
      setQuery(':');
    } else {
      setQuery('');
    }
    setSelectedIndex(0);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  }, [isOpen, mode]);

  const effectiveMode: PaletteMode = useMemo(() => {
    if (query.startsWith('>')) return 'commands';
    if (query.startsWith(':')) return 'line';
    return 'files';
  }, [query]);

  const cleanQuery = useMemo(() => {
    if (effectiveMode === 'commands' || effectiveMode === 'line') {
      return query.slice(1).trim().toLowerCase();
    }
    return query.trim().toLowerCase();
  }, [query, effectiveMode]);

  const flatFiles = useMemo(() => flattenFiles(files), [files]);

  const filteredCommands = useMemo(() => {
    if (effectiveMode !== 'commands') return [];
    if (!cleanQuery) return commands;
    return commands.filter((cmd) => {
      const text = `${cmd.category ?? ''} ${cmd.label}`.toLowerCase();
      return text.includes(cleanQuery);
    });
  }, [effectiveMode, commands, cleanQuery]);

  const filteredFiles = useMemo(() => {
    if (effectiveMode !== 'files') return [];
    if (!cleanQuery) return flatFiles.slice(0, 80);
    return flatFiles
      .filter((f) => f.relativePath.toLowerCase().includes(cleanQuery))
      .slice(0, 80);
  }, [effectiveMode, flatFiles, cleanQuery]);

  const parsedLineNumber = useMemo(() => {
    const num = Number.parseInt(cleanQuery, 10);
    return Number.isFinite(num) && num > 0 ? num : null;
  }, [cleanQuery]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const listLength =
    effectiveMode === 'commands'
      ? filteredCommands.length
      : effectiveMode === 'files'
        ? filteredFiles.length
        : 1;

  const handleConfirm = (index = selectedIndex) => {
    if (effectiveMode === 'commands') {
      const target = filteredCommands[index];
      if (!target) return;
      onClose();
      target.run();
    } else if (effectiveMode === 'files') {
      const target = filteredFiles[index];
      if (!target) return;
      onClose();
      onSelectFile(target);
    } else if (effectiveMode === 'line') {
      if (parsedLineNumber && hasActiveFile) {
        onClose();
        onGoToLine(parsedLineNumber);
      }
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, listLength));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + Math.max(1, listLength)) % Math.max(1, listLength));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      handleConfirm();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 pt-14"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="Command Palette"
        className="w-full max-w-xl overflow-hidden rounded-lg border border-ide-border bg-ide-surface shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-ide-border px-3 py-2.5">
          {effectiveMode === 'commands' ? (
            <Command className="h-4 w-4 shrink-0 text-ide-accent" aria-hidden="true" />
          ) : effectiveMode === 'line' ? (
            <Hash className="h-4 w-4 shrink-0 text-ide-accent" aria-hidden="true" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-ide-accent" aria-hidden="true" />
          )}
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type file name, > for commands, : for line number..."
            className="min-w-0 flex-1 bg-transparent text-xs text-ide-text placeholder:text-ide-subtle focus:outline-none"
          />
          <kbd className="rounded border border-ide-border bg-ide-bg px-1.5 py-0.5 font-mono text-[10px] text-ide-subtle">
            Esc
          </kbd>
        </div>

        <div className="ide-scroller max-h-80 overflow-y-auto py-1">
          {effectiveMode === 'line' ? (
            <button
              type="button"
              onClick={() => handleConfirm(0)}
              disabled={!parsedLineNumber || !hasActiveFile}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-xs text-ide-text bg-ide-accent-muted disabled:opacity-50"
            >
              <span>
                {!hasActiveFile
                  ? 'Open a file first to jump to a line.'
                  : parsedLineNumber
                    ? `Go to line ${parsedLineNumber}`
                    : 'Enter a line number (e.g. :42)'}
              </span>
            </button>
          ) : effectiveMode === 'commands' ? (
            filteredCommands.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-ide-subtle">
                No matching commands.
              </div>
            ) : (
              filteredCommands.map((cmd, idx) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => handleConfirm(idx)}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs ${
                    idx === selectedIndex
                      ? 'bg-ide-accent text-white'
                      : 'text-ide-text hover:bg-ide-hover'
                  }`}
                >
                  <span className="truncate">
                    {cmd.category && (
                      <span className="mr-1.5 opacity-70">{cmd.category}:</span>
                    )}
                    {cmd.label}
                  </span>
                  {cmd.shortcut && (
                    <span className="shrink-0 font-mono text-[10px] opacity-75">
                      {cmd.shortcut}
                    </span>
                  )}
                </button>
              ))
            )
          ) : filteredFiles.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-ide-subtle">
              {flatFiles.length === 0
                ? 'Open a folder to search workspace files.'
                : 'No matching files.'}
            </div>
          ) : (
            filteredFiles.map((file, idx) => (
              <button
                key={file.path}
                type="button"
                onClick={() => handleConfirm(idx)}
                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs ${
                  idx === selectedIndex
                    ? 'bg-ide-accent text-white'
                    : 'text-ide-text hover:bg-ide-hover'
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                <span className="truncate font-medium">{file.name}</span>
                <span className="ml-auto truncate font-mono text-[11px] opacity-65">
                  {file.relativePath}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

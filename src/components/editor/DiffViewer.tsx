import { useEffect, useRef } from 'react';
import { DiffEditor, type DiffOnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import { Check, GitCompare, X } from 'lucide-react';

interface DiffViewerProps {
  original: string;
  modified: string;
  language: string;
  themeId: string;
  startLine: number;
  endLine: number;
  onAccept: () => void;
  onReject: () => void;
}

export function DiffViewer({
  original,
  modified,
  language,
  themeId,
  startLine,
  endLine,
  onAccept,
  onReject,
}: DiffViewerProps) {
  const diffEditorRef = useRef<Monaco.editor.IDiffEditor | null>(null);

  useEffect(() => {
    return () => {
      // Parent useEffect cleanups run before child <DiffEditor> cleanups in React 18:
      // detach models from DiffEditorWidget before disposing them to avoid Monaco throwing.
      const diffEditor = diffEditorRef.current;
      if (diffEditor) {
        const model = diffEditor.getModel();
        try {
          diffEditor.setModel(null);
        } catch {
          // Ignore if widget already disposed.
        }
        model?.original?.dispose();
        model?.modified?.dispose();
        diffEditorRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onReject();
      } else if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        onAccept();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onAccept, onReject]);

  const handleDiffMount: DiffOnMount = (diffEditor) => {
    diffEditorRef.current = diffEditor;
    const originalEditor = diffEditor.getOriginalEditor();
    const modifiedEditor = diffEditor.getModifiedEditor();
    originalEditor.revealLineInCenter(startLine);
    modifiedEditor.revealLineInCenter(startLine);
  };

  return (
    <div
      role="region"
      aria-label="Inline AI Diff Review"
      className="absolute inset-0 z-20 flex flex-col bg-ide-bg"
    >
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-ide-border bg-ide-surface px-3">
        <div className="flex items-center gap-2 text-xs">
          <GitCompare className="h-4 w-4 text-ide-accent" aria-hidden="true" />
          <span className="font-medium text-ide-text">
            Inline AI Diff (Lines {startLine}
            {endLine !== startLine ? `–${endLine}` : ''})
          </span>
          <span className="hidden text-[11px] text-ide-subtle sm:inline">
            Ctrl+Enter to accept • Esc to reject
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onReject}
            className="inline-flex items-center gap-1 rounded border border-ide-border bg-ide-elevated px-2.5 py-1 text-xs font-medium text-ide-muted hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            <X className="h-3.5 w-3.5 text-ide-danger" aria-hidden="true" />
            <span>Reject</span>
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="inline-flex items-center gap-1 rounded bg-ide-success/90 px-2.5 py-1 text-xs font-medium text-slate-950 hover:bg-ide-success focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Accept</span>
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1">
        <DiffEditor
          original={original}
          modified={modified}
          language={language}
          theme={themeId}
          keepCurrentOriginalModel
          keepCurrentModifiedModel
          onMount={handleDiffMount}
          options={{
            readOnly: true,
            renderSideBySide: true,
            automaticLayout: true,
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
            fontSize: 13,
            lineHeight: 20,
          }}
        />
      </div>
    </div>
  );
}

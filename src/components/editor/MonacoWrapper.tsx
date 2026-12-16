import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import type { EditorTab } from '@shared/types';
import { bridge } from '../../lib/bridge';
import { InlinePrompt } from './InlinePrompt';
import { DiffViewer } from './DiffViewer';

export type EditorActionName =
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'find'
  | 'replace'
  | 'selectAll'
  | 'expandSelection'
  | 'gotoLine';

export interface MonacoWrapperHandle {
  applyCode: (code: string) => void;
  triggerAction: (action: EditorActionName) => Promise<void>;
  revealLine: (line: number, column?: number) => void;
  focus: () => void;
}

export interface PendingInlineFix {
  id: number;
  filePath: string;
  line: number;
  column: number;
  instruction: string;
}

interface MonacoWrapperProps {
  tab: EditorTab;
  themeId: string;
  pendingInlineFix?: PendingInlineFix | null;
  onConsumePendingInlineFix?: () => void;
  onChangeContent: (path: string, value: string) => void;
  onSaveFile: () => void;
  onCursorChange: (line: number, column: number) => void;
  onSelectionChange: (selection: string) => void;
  onNotify: (message: string) => void;
  onOpenSettings: () => void;
}

interface InlineEditSession {
  sessionId: number;
  tabPath: string;
  selectionRange: Monaco.IRange;
  selectedCode: string;
  startLine: number;
  endLine: number;
  top: number;
  left: number;
  initialInstruction?: string;
  loading: boolean;
  error: string | null;
  proposedCode: string | null;
  proposedFullContent: string | null;
}

function toMonacoFileUri(fsPath: string): string {
  const normalized = fsPath.replace(/\\/g, '/');
  return normalized.startsWith('/') ? `file://${normalized}` : `file:///${normalized}`;
}

function replaceRangeInContent(
  model: Monaco.editor.ITextModel,
  range: Monaco.IRange,
  replacement: string,
): string {
  const startOffset = model.getOffsetAt({
    lineNumber: range.startLineNumber,
    column: range.startColumn,
  });
  const endOffset = model.getOffsetAt({
    lineNumber: range.endLineNumber,
    column: range.endColumn,
  });
  const full = model.getValue();
  return `${full.slice(0, startOffset)}${replacement}${full.slice(endOffset)}`;
}

export const MonacoWrapper = forwardRef<MonacoWrapperHandle, MonacoWrapperProps>(
  function MonacoWrapper(
    {
      tab,
      themeId,
      pendingInlineFix,
      onConsumePendingInlineFix,
      onChangeContent,
      onSaveFile,
      onCursorChange,
      onSelectionChange,
      onNotify,
      onOpenSettings,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);
    const monacoApiRef = useRef<typeof Monaco | null>(null);
    const [inlineSession, setInlineSession] = useState<InlineEditSession | null>(null);
    const [isEditorReady, setIsEditorReady] = useState(false);
    const sessionCounterRef = useRef(0);
    const activeSessionIdRef = useRef<number | null>(null);

    const saveRef = useRef(onSaveFile);
    saveRef.current = onSaveFile;

    const tabRef = useRef(tab);
    tabRef.current = tab;

    const onChangeContentRef = useRef(onChangeContent);
    onChangeContentRef.current = onChangeContent;

    const onNotifyRef = useRef(onNotify);
    onNotifyRef.current = onNotify;

    const onSelectionChangeRef = useRef(onSelectionChange);
    onSelectionChangeRef.current = onSelectionChange;

    const cursorListenerRef = useRef<Monaco.IDisposable | null>(null);
    const selectionListenerRef = useRef<Monaco.IDisposable | null>(null);

    useEffect(() => {
      return () => {
        cursorListenerRef.current?.dispose();
        selectionListenerRef.current?.dispose();
      };
    }, []);

    // Close inline session if user switches tabs.
    useEffect(() => {
      if (inlineSession && inlineSession.tabPath !== tab.path) {
        activeSessionIdRef.current = null;
        setInlineSession(null);
      }
    }, [tab.path, inlineSession]);

    useImperativeHandle(
      ref,
      () => ({
        applyCode(code: string) {
          const editor = editorRef.current;
          const model = editor?.getModel();
          if (!editor || !model) return;

          const selection = editor.getSelection();
          const targetRange =
            selection && !selection.isEmpty() ? selection : model.getFullModelRange();

          editor.pushUndoStop();
          editor.executeEdits('ai-apply-code', [
            {
              range: targetRange,
              text: code,
              forceMoveMarkers: true,
            },
          ]);
          editor.pushUndoStop();
          editor.focus();
          onNotifyRef.current(`Applied code to ${tabRef.current.name}`);
        },
        async triggerAction(action: EditorActionName) {
          const editor = editorRef.current;
          const model = editor?.getModel();
          if (!editor || !model) return;
          editor.focus();

          switch (action) {
            case 'undo':
              editor.trigger('menu', 'undo', null);
              break;
            case 'redo':
              editor.trigger('menu', 'redo', null);
              break;
            case 'selectAll':
              editor.setSelection(model.getFullModelRange());
              break;
            case 'expandSelection':
              editor.trigger('menu', 'editor.action.smartSelect.expand', null);
              break;
            case 'find':
              editor.trigger('menu', 'actions.find', null);
              break;
            case 'replace':
              editor.trigger('menu', 'editor.action.startFindReplaceAction', null);
              break;
            case 'gotoLine':
              editor.trigger('menu', 'editor.action.gotoLine', null);
              break;
            case 'copy': {
              const sel = editor.getSelection();
              if (sel && !sel.isEmpty()) {
                await navigator.clipboard.writeText(model.getValueInRange(sel));
              }
              break;
            }
            case 'cut': {
              const sel = editor.getSelection();
              if (sel && !sel.isEmpty()) {
                await navigator.clipboard.writeText(model.getValueInRange(sel));
                editor.pushUndoStop();
                editor.executeEdits('menu-cut', [
                  { range: sel, text: '', forceMoveMarkers: true },
                ]);
                editor.pushUndoStop();
              }
              break;
            }
            case 'paste': {
              const text = await navigator.clipboard.readText();
              const sel = editor.getSelection();
              if (sel && text) {
                editor.pushUndoStop();
                editor.executeEdits('menu-paste', [
                  { range: sel, text, forceMoveMarkers: true },
                ]);
                editor.pushUndoStop();
              }
              break;
            }
          }
        },
        revealLine(line: number, column = 1) {
          const editor = editorRef.current;
          if (!editor) return;
          editor.revealLineInCenter(line);
          editor.setPosition({ lineNumber: line, column });
          editor.focus();
        },
        focus() {
          editorRef.current?.focus();
        },
      }),
      [],
    );

    const handleChange = useCallback((value: string | undefined) => {
      onChangeContentRef.current(tabRef.current.path, value ?? '');
    }, []);

    const computePromptCoords = useCallback(
      (editor: Monaco.editor.IStandaloneCodeEditor, lineNumber: number, column: number) => {
        const visiblePos = editor.getScrolledVisiblePosition({ lineNumber, column });
        const containerHeight = containerRef.current?.clientHeight ?? 500;
        const containerWidth = containerRef.current?.clientWidth ?? 800;
        const rawTop = visiblePos ? Math.max(12, visiblePos.top - 78) : 24;
        return {
          top: Math.min(rawTop, Math.max(12, containerHeight - 130)),
          left: Math.min(
            Math.max(16, visiblePos?.left ?? 24),
            Math.max(16, containerWidth - 460),
          ),
        };
      },
      [],
    );

    const executeInlineEditRequest = useCallback(
      async (
        sessionId: number,
        selectionRange: Monaco.IRange,
        selectedCode: string,
        startLine: number,
        endLine: number,
        instruction: string,
      ) => {
        const editor = editorRef.current;
        const model = editor?.getModel();
        if (!model) return;

        const currentTab = tabRef.current;

        try {
          const { updatedCode } = await bridge.ai.inlineEdit({
            instruction,
            filePath: currentTab.relativePath || currentTab.path,
            language: currentTab.language,
            fullContent: model.getValue(),
            selectedCode,
            startLine,
            endLine,
          });

          if (activeSessionIdRef.current !== sessionId) return;

          const proposedFullContent = replaceRangeInContent(
            model,
            selectionRange,
            updatedCode,
          );

          setInlineSession((prev) =>
            prev && prev.sessionId === sessionId
              ? {
                  ...prev,
                  loading: false,
                  proposedCode: updatedCode,
                  proposedFullContent,
                }
              : prev,
          );
        } catch (err: unknown) {
          if (activeSessionIdRef.current !== sessionId) return;
          setInlineSession((prev) =>
            prev && prev.sessionId === sessionId
              ? {
                  ...prev,
                  loading: false,
                  error: err instanceof Error ? err.message : 'Inline edit failed.',
                }
              : prev,
          );
        }
      },
      [],
    );

    const openInlinePrompt = useCallback(() => {
      const editor = editorRef.current;
      const model = editor?.getModel();
      if (!editor || !model) return;

      const selection = editor.getSelection();
      if (!selection || selection.isEmpty()) {
        onNotifyRef.current('Select code first, then press Ctrl+K');
        return;
      }

      const selectedCode = model.getValueInRange(selection);
      const { top, left } = computePromptCoords(
        editor,
        selection.startLineNumber,
        selection.startColumn,
      );
      const sessionId = ++sessionCounterRef.current;
      activeSessionIdRef.current = sessionId;

      setInlineSession({
        sessionId,
        tabPath: tabRef.current.path,
        selectionRange: {
          startLineNumber: selection.startLineNumber,
          startColumn: selection.startColumn,
          endLineNumber: selection.endLineNumber,
          endColumn: selection.endColumn,
        },
        selectedCode,
        startLine: selection.startLineNumber,
        endLine: selection.endLineNumber,
        top,
        left,
        initialInstruction: '',
        loading: false,
        error: null,
        proposedCode: null,
        proposedFullContent: null,
      });
    }, [computePromptCoords]);

    const startInlineFixAroundLine = useCallback(
      (line: number, instruction: string) => {
        const editor = editorRef.current;
        const model = editor?.getModel();
        if (!editor || !model) return;

        const totalLines = model.getLineCount();
        const clampedLine = Math.max(1, Math.min(totalLines, line));
        const startLine = Math.max(1, clampedLine - 15);
        const endLine = Math.min(totalLines, clampedLine + 15);
        const endColumn = model.getLineMaxColumn(endLine);

        const selectionRange: Monaco.IRange = {
          startLineNumber: startLine,
          startColumn: 1,
          endLineNumber: endLine,
          endColumn,
        };

        editor.revealLineInCenter(clampedLine);
        editor.setSelection(selectionRange);
        editor.focus();

        const selectedCode = model.getValueInRange(selectionRange);
        const { top, left } = computePromptCoords(editor, clampedLine, 1);
        const sessionId = ++sessionCounterRef.current;
        activeSessionIdRef.current = sessionId;

        setInlineSession({
          sessionId,
          tabPath: tabRef.current.path,
          selectionRange,
          selectedCode,
          startLine,
          endLine,
          top,
          left,
          initialInstruction: instruction,
          loading: true,
          error: null,
          proposedCode: null,
          proposedFullContent: null,
        });

        void executeInlineEditRequest(
          sessionId,
          selectionRange,
          selectedCode,
          startLine,
          endLine,
          instruction,
        );
      },
      [computePromptCoords, executeInlineEditRequest],
    );

    useEffect(() => {
      if (!pendingInlineFix || !isEditorReady) return;
      if (pendingInlineFix.filePath.toLowerCase() !== tab.path.toLowerCase()) return;

      let cancelled = false;
      let rafId: number | null = null;
      let attempts = 0;
      const rawUri = toMonacoFileUri(tab.path);
      const expectedUri = (
        monacoApiRef.current ? monacoApiRef.current.Uri.parse(rawUri).toString() : encodeURI(rawUri)
      ).toLowerCase();

      const tryStart = () => {
        if (cancelled) return;
        const model = editorRef.current?.getModel();
        if (model && model.uri.toString().toLowerCase() === expectedUri) {
          onConsumePendingInlineFix?.();
          startInlineFixAroundLine(pendingInlineFix.line, pendingInlineFix.instruction);
          return;
        }
        attempts += 1;
        if (attempts < 20) {
          rafId = window.requestAnimationFrame(tryStart);
        }
      };

      tryStart();

      return () => {
        cancelled = true;
        if (rafId !== null) window.cancelAnimationFrame(rafId);
      };
    }, [
      isEditorReady,
      onConsumePendingInlineFix,
      pendingInlineFix,
      startInlineFixAroundLine,
      tab.path,
    ]);

    const handleMount: OnMount = (editor, monaco) => {
      editorRef.current = editor;
      monacoApiRef.current = monaco;
      setIsEditorReady(true);

      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
        saveRef.current();
      });

      editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyK, () => {
        openInlinePrompt();
      });

      cursorListenerRef.current?.dispose();
      cursorListenerRef.current = editor.onDidChangeCursorPosition((event) => {
        onCursorChange(event.position.lineNumber, event.position.column);
      });

      selectionListenerRef.current?.dispose();
      selectionListenerRef.current = editor.onDidChangeCursorSelection(() => {
        const model = editor.getModel();
        const selection = editor.getSelection();
        if (model && selection && !selection.isEmpty()) {
          onSelectionChangeRef.current(model.getValueInRange(selection));
        } else {
          onSelectionChangeRef.current('');
        }
      });

      const pos = editor.getPosition();
      if (pos) {
        onCursorChange(pos.lineNumber, pos.column);
      }
      editor.focus();
    };

    const handleInlineSubmit = async (instruction: string) => {
      if (!inlineSession) return;
      setInlineSession((prev) =>
        prev ? { ...prev, loading: true, error: null } : null,
      );
      await executeInlineEditRequest(
        inlineSession.sessionId,
        inlineSession.selectionRange,
        inlineSession.selectedCode,
        inlineSession.startLine,
        inlineSession.endLine,
        instruction,
      );
    };

    const handleAcceptDiff = useCallback(() => {
      if (!inlineSession?.proposedCode) return;
      const editor = editorRef.current;
      if (!editor) return;

      editor.pushUndoStop();
      editor.executeEdits('ai-inline-diff', [
        {
          range: inlineSession.selectionRange,
          text: inlineSession.proposedCode,
          forceMoveMarkers: true,
        },
      ]);
      editor.pushUndoStop();
      activeSessionIdRef.current = null;
      setInlineSession(null);
      editor.focus();
      onNotifyRef.current(`Accepted AI edit in ${tabRef.current.name}`);
    }, [inlineSession]);

    const handleRejectDiff = useCallback(() => {
      activeSessionIdRef.current = null;
      setInlineSession(null);
      editorRef.current?.focus();
    }, []);

    return (
      <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-ide-bg">
        <Editor
          path={toMonacoFileUri(tab.path)}
          language={tab.language}
          value={tab.content}
          theme={themeId}
          onMount={handleMount}
          onChange={handleChange}
          loading={
            <div className="flex h-full w-full items-center justify-center bg-ide-bg text-xs text-ide-muted">
              Loading editor...
            </div>
          }
          options={{
            automaticLayout: true,
            fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
            fontSize: 13,
            lineHeight: 20,
            minimap: { enabled: true },
            scrollBeyondLastLine: false,
            tabSize: 2,
            insertSpaces: true,
            wordWrap: 'off',
            smoothScrolling: true,
            cursorBlinking: 'smooth',
            renderLineHighlight: 'all',
            bracketPairColorization: { enabled: true },
            padding: { top: 8, bottom: 8 },
          }}
        />

        {inlineSession && inlineSession.proposedFullContent === null && (
          <InlinePrompt
            top={inlineSession.top}
            left={inlineSession.left}
            startLine={inlineSession.startLine}
            endLine={inlineSession.endLine}
            initialInstruction={inlineSession.initialInstruction}
            loading={inlineSession.loading}
            error={inlineSession.error}
            onSubmit={(inst) => void handleInlineSubmit(inst)}
            onCancel={handleRejectDiff}
            onOpenSettings={onOpenSettings}
          />
        )}

        {inlineSession && inlineSession.proposedFullContent !== null && (
          <DiffViewer
            original={tab.content}
            modified={inlineSession.proposedFullContent}
            language={tab.language}
            themeId={themeId}
            startLine={inlineSession.startLine}
            endLine={inlineSession.endLine}
            onAccept={handleAcceptDiff}
            onReject={handleRejectDiff}
          />
        )}
      </div>
    );
  },
);

import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import type { InstalledExtension } from '@shared/types';

let initialized = false;
const snippetDisposables: monaco.IDisposable[] = [];
const definedThemeIds = new Set<string>(['ide-dark']);

export function initMonacoEnvironment(): void {
  if (initialized) return;
  initialized = true;

  self.MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
      if (label === 'json') {
        return new jsonWorker();
      }
      if (label === 'css' || label === 'scss' || label === 'less') {
        return new cssWorker();
      }
      if (label === 'html' || label === 'handlebars' || label === 'razor') {
        return new htmlWorker();
      }
      if (label === 'typescript' || label === 'javascript') {
        return new tsWorker();
      }
      return new editorWorker();
    },
  };

  // Bind @monaco-editor/react to the local Vite-bundled monaco-editor (no CDN requests).
  loader.config({ monaco });

  monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
    target: monaco.languages.typescript.ScriptTarget.ES2020,
    allowNonTsExtensions: true,
    moduleResolution: monaco.languages.typescript.ModuleResolutionKind.NodeJs,
    module: monaco.languages.typescript.ModuleKind.ESNext,
    jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
    allowJs: true,
    strict: true,
  });

  monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
    noSemanticValidation: false,
    noSyntaxValidation: false,
  });

  monaco.editor.defineTheme('ide-dark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: '8b949e', fontStyle: 'italic' },
      { token: 'keyword', foreground: 'ff7b72' },
      { token: 'string', foreground: 'a5d6ff' },
      { token: 'number', foreground: '79c0ff' },
      { token: 'type', foreground: 'ffa657' },
    ],
    colors: {
      'editor.background': '#0d1117',
      'editor.foreground': '#e6edf3',
      'editor.lineHighlightBackground': '#161b22',
      'editorLineNumber.foreground': '#6e7681',
      'editorLineNumber.activeForeground': '#e6edf3',
      'editor.selectionBackground': '#264f78',
      'editor.inactiveSelectionBackground': '#1c2b3a',
      'editorCursor.foreground': '#58a6ff',
      'editorIndentGuide.background1': '#21262d',
      'editorIndentGuide.activeBackground1': '#30363d',
      'editorWidget.background': '#161b22',
      'editorWidget.border': '#30363d',
    },
  });
}

export function applyExtensionThemesAndSnippets(
  installed: InstalledExtension[],
  activeThemeId: string,
): string {
  // Dispose previous dynamic snippet providers
  while (snippetDisposables.length > 0) {
    snippetDisposables.pop()?.dispose();
  }

  // Define all extension themes
  for (const ext of installed) {
    for (const theme of ext.themes) {
      monaco.editor.defineTheme(theme.id, {
        base: theme.base,
        inherit: true,
        rules: theme.rules,
        colors: theme.colors,
      });
      definedThemeIds.add(theme.id);
    }

    // Group snippets by language and register completion providers
    const byLang = new Map<string, typeof ext.snippets>();
    for (const snip of ext.snippets) {
      const list = byLang.get(snip.language) ?? [];
      list.push(snip);
      byLang.set(snip.language, list);
    }

    for (const [language, snippets] of byLang.entries()) {
      const disposable = monaco.languages.registerCompletionItemProvider(language, {
        provideCompletionItems(model, position) {
          const word = model.getWordUntilPosition(position);
          const range: monaco.IRange = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          };
          return {
            suggestions: snippets.map((s) => ({
              label: s.prefix,
              kind: monaco.languages.CompletionItemKind.Snippet,
              documentation: s.description || ext.displayName,
              insertText: s.body,
              insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
              range,
            })),
          };
        },
      });
      snippetDisposables.push(disposable);
    }
  }

  const targetTheme = definedThemeIds.has(activeThemeId) ? activeThemeId : 'ide-dark';
  monaco.editor.setTheme(targetTheme);
  return targetTheme;
}

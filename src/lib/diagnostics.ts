import * as monaco from 'monaco-editor';
import type { EditorTab } from '@shared/types';

export interface IdeProblem {
  id: string;
  filePath: string;
  relativePath: string;
  fileName: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
  line: number;
  column: number;
  source?: string;
}

function uriToFsPath(resource: monaco.Uri): string {
  const fsPath = resource.fsPath || resource.path;
  // Normalize Windows leading slash if present on /B:/...
  return /^\/[a-zA-Z]:\//.test(fsPath) ? fsPath.slice(1).replace(/\//g, '\\') : fsPath;
}

export function collectMonacoProblems(tabs: EditorTab[]): {
  problems: IdeProblem[];
  errorCount: number;
  warningCount: number;
} {
  const markers = monaco.editor.getModelMarkers({});
  const problems: IdeProblem[] = [];
  let errorCount = 0;
  let warningCount = 0;

  for (let i = 0; i < markers.length; i += 1) {
    const m = markers[i];
    if (m.severity === monaco.MarkerSeverity.Hint) continue;

    const rawPath = uriToFsPath(m.resource);
    const matchedTab = tabs.find(
      (t) =>
        t.path.toLowerCase() === rawPath.toLowerCase() ||
        m.resource.toString().endsWith(encodeURI(t.relativePath)),
    );

    const filePath = matchedTab?.path ?? rawPath;
    const relativePath = matchedTab?.relativePath ?? rawPath;
    const fileName = matchedTab?.name ?? (rawPath.split(/[\\/]/).pop() || rawPath);

    let severity: IdeProblem['severity'] = 'info';
    if (m.severity === monaco.MarkerSeverity.Error) {
      severity = 'error';
      errorCount += 1;
    } else if (m.severity === monaco.MarkerSeverity.Warning) {
      severity = 'warning';
      warningCount += 1;
    }

    problems.push({
      id: `${filePath}:${m.startLineNumber}:${m.startColumn}:${i}`,
      filePath,
      relativePath,
      fileName,
      severity,
      message: m.message,
      line: m.startLineNumber,
      column: m.startColumn,
      source: m.source,
    });
  }

  return { problems, errorCount, warningCount };
}

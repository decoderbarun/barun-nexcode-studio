import fs from 'node:fs/promises';
import path from 'node:path';
import type { SearchFileResult, SearchMatchLine, SearchOptions } from '@shared/types';
import { getWorkspaceRoot } from './path-guard';

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-electron',
  '.next',
  'coverage',
  '.turbo',
]);

const MAX_SEARCH_FILE_BYTES = 1024 * 1024; // 1 MB per file
const MAX_TOTAL_MATCHES = 400;
const MAX_MATCHES_PER_FILE = 40;

function escapeRegex(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSearchMatcher(options: SearchOptions): RegExp {
  const flags = options.matchCase ? 'g' : 'gi';
  const pattern = options.isRegex ? options.query : escapeRegex(options.query);
  return new RegExp(pattern, flags);
}

async function collectFiles(dirPath: string, out: string[]): Promise<void> {
  if (out.length >= 2000) return;
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    if (out.length >= 2000) break;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        await collectFiles(fullPath, out);
      }
    } else if (entry.isFile()) {
      out.push(fullPath);
    }
  }
}

export async function searchWorkspace(options: SearchOptions): Promise<SearchFileResult[]> {
  const rootPath = getWorkspaceRoot();
  if (!rootPath) {
    return [];
  }

  const query = options.query;
  if (!query || query.length === 0) {
    return [];
  }

  const matcher = buildSearchMatcher(options);
  const files: string[] = [];
  await collectFiles(rootPath, files);

  const results: SearchFileResult[] = [];
  let totalMatches = 0;

  for (const filePath of files) {
    if (totalMatches >= MAX_TOTAL_MATCHES) break;

    try {
      const stat = await fs.stat(filePath);
      if (!stat.isFile() || stat.size > MAX_SEARCH_FILE_BYTES || stat.size === 0) {
        continue;
      }

      const buf = await fs.readFile(filePath);
      const probeLen = Math.min(buf.length, 4096);
      let isBinary = false;
      for (let i = 0; i < probeLen; i += 1) {
        if (buf[i] === 0) {
          isBinary = true;
          break;
        }
      }
      if (isBinary) continue;

      const text = buf.toString('utf8');
      const lines = text.split(/\r?\n/);
      const fileMatches: SearchMatchLine[] = [];

      for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
        if (fileMatches.length >= MAX_MATCHES_PER_FILE || totalMatches >= MAX_TOTAL_MATCHES) {
          break;
        }
        const lineText = lines[lineIdx];
        matcher.lastIndex = 0;
        const match = matcher.exec(lineText);
        if (match) {
          const matchLength = Math.max(1, match[0].length);
          fileMatches.push({
            line: lineIdx + 1,
            column: match.index + 1,
            lineText: lineText.length > 240 ? `${lineText.slice(0, 240)}…` : lineText,
            matchLength,
          });
          totalMatches += 1;
        }
      }

      if (fileMatches.length > 0) {
        results.push({
          path: filePath,
          relativePath: path.relative(rootPath, filePath).split(path.sep).join('/'),
          name: path.basename(filePath),
          matches: fileMatches,
        });
      }
    } catch {
      // Skip unreadable files.
    }
  }

  return results;
}

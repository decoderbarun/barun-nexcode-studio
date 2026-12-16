import fs from 'node:fs/promises';
import path from 'node:path';
import type { FileNode, ReadFileResult, WriteFileResult } from '@shared/types';
import { assertWithinWorkspace, getWorkspaceRoot } from './path-guard';

const MAX_READ_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
const MAX_AUTO_DEPTH = 4;
const DEFERRED_DIRS = new Set(['node_modules', '.git', 'dist', 'dist-electron', '.next', 'coverage']);

const EXTENSION_LANGUAGE_MAP: Record<string, string> = {
  '.ts': 'typescript',
  '.tsx': 'typescript',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascript',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.json': 'json',
  '.jsonc': 'json',
  '.md': 'markdown',
  '.mdx': 'markdown',
  '.css': 'css',
  '.scss': 'scss',
  '.less': 'less',
  '.html': 'html',
  '.htm': 'html',
  '.xml': 'xml',
  '.svg': 'xml',
  '.yml': 'yaml',
  '.yaml': 'yaml',
  '.py': 'python',
  '.rs': 'rust',
  '.go': 'go',
  '.java': 'java',
  '.c': 'c',
  '.h': 'c',
  '.cpp': 'cpp',
  '.hpp': 'cpp',
  '.cs': 'csharp',
  '.sh': 'shell',
  '.bash': 'shell',
  '.zsh': 'shell',
  '.ps1': 'powershell',
  '.sql': 'sql',
  '.toml': 'ini',
  '.ini': 'ini',
  '.env': 'ini',
  '.txt': 'plaintext',
};

export function inferLanguage(filePath: string): string {
  const baseName = path.basename(filePath).toLowerCase();
  if (baseName === 'dockerfile') return 'dockerfile';
  if (baseName === 'makefile') return 'makefile';
  if (baseName.startsWith('.env')) return 'ini';

  const ext = path.extname(baseName);
  return EXTENSION_LANGUAGE_MAP[ext] ?? 'plaintext';
}

function toPosixRelative(rootPath: string, targetPath: string): string {
  return path.relative(rootPath, targetPath).split(path.sep).join('/');
}

/**
 * Recursively lists directory contents up to MAX_AUTO_DEPTH, deferring heavy vendor directories.
 */
export async function readDirectoryTree(
  dirPath: string,
  depth = 0,
  maxDepth = MAX_AUTO_DEPTH,
): Promise<FileNode[]> {
  const canonicalDir = assertWithinWorkspace(dirPath);
  const rootPath = getWorkspaceRoot();
  if (!rootPath) {
    throw new Error('No workspace folder is currently open.');
  }

  const entries = await fs.readdir(canonicalDir, { withFileTypes: true });
  entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) {
      return a.isDirectory() ? -1 : 1;
    }
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  const nodes: FileNode[] = [];
  for (const entry of entries) {
    const fullPath = path.join(canonicalDir, entry.name);
    const relativePath = toPosixRelative(rootPath, fullPath);

    if (entry.isDirectory()) {
      const shouldDefer = DEFERRED_DIRS.has(entry.name) || depth >= maxDepth;
      if (shouldDefer) {
        nodes.push({
          name: entry.name,
          path: fullPath,
          relativePath,
          isDirectory: true,
          needsLoad: true,
          children: [],
        });
      } else {
        let children: FileNode[] = [];
        try {
          children = await readDirectoryTree(fullPath, depth + 1, maxDepth);
        } catch {
          children = [];
        }
        nodes.push({
          name: entry.name,
          path: fullPath,
          relativePath,
          isDirectory: true,
          needsLoad: false,
          children,
        });
      }
    } else if (entry.isFile()) {
      nodes.push({
        name: entry.name,
        path: fullPath,
        relativePath,
        isDirectory: false,
      });
    }
  }

  return nodes;
}

export async function readWorkspaceFile(filePath: string): Promise<ReadFileResult> {
  const canonicalPath = assertWithinWorkspace(filePath);
  const rootPath = getWorkspaceRoot();

  const stat = await fs.stat(canonicalPath);
  if (!stat.isFile()) {
    throw new Error('Selected path is not a regular file.');
  }
  if (stat.size > MAX_READ_BYTES) {
    throw new Error(`File exceeds maximum supported size (${MAX_READ_BYTES / (1024 * 1024)} MB).`);
  }

  const buffer = await fs.readFile(canonicalPath);
  const probeLength = Math.min(buffer.length, 8192);
  for (let i = 0; i < probeLength; i += 1) {
    if (buffer[i] === 0) {
      throw new Error('Binary files cannot be opened in the text editor.');
    }
  }

  return {
    path: canonicalPath,
    relativePath: rootPath ? toPosixRelative(rootPath, canonicalPath) : path.basename(canonicalPath),
    name: path.basename(canonicalPath),
    content: buffer.toString('utf8'),
    language: inferLanguage(canonicalPath),
  };
}

export async function writeWorkspaceFile(
  filePath: string,
  content: string,
): Promise<WriteFileResult> {
  if (typeof content !== 'string') {
    throw new Error('File content must be a string.');
  }

  const canonicalPath = assertWithinWorkspace(filePath);
  await fs.writeFile(canonicalPath, content, 'utf8');

  return {
    path: canonicalPath,
    savedAt: Date.now(),
  };
}

export async function createWorkspaceFile(filePath: string): Promise<{ path: string }> {
  const canonicalPath = assertWithinWorkspace(filePath);
  await fs.writeFile(canonicalPath, '', { encoding: 'utf8', flag: 'wx' });
  return { path: canonicalPath };
}

export async function createWorkspaceFolder(dirPath: string): Promise<{ path: string }> {
  const canonicalPath = assertWithinWorkspace(dirPath);
  await fs.mkdir(canonicalPath, { recursive: false });
  return { path: canonicalPath };
}

export async function renameWorkspacePath(
  oldPath: string,
  newPath: string,
): Promise<{ path: string }> {
  const canonicalOld = assertWithinWorkspace(oldPath);
  const canonicalNew = assertWithinWorkspace(newPath);
  const rootPath = getWorkspaceRoot();
  if (rootPath && canonicalOld === rootPath) {
    throw new Error('Cannot rename the active workspace root.');
  }
  await fs.rename(canonicalOld, canonicalNew);
  return { path: canonicalNew };
}

export async function deleteWorkspacePath(targetPath: string): Promise<void> {
  const canonicalTarget = assertWithinWorkspace(targetPath);
  const rootPath = getWorkspaceRoot();
  if (rootPath && canonicalTarget === rootPath) {
    throw new Error('Cannot delete the active workspace root.');
  }
  await fs.rm(canonicalTarget, { recursive: true, force: false });
}

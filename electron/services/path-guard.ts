import fs from 'node:fs';
import path from 'node:path';

let authorizedRoot: string | null = null;
const authorizedStandaloneFiles = new Set<string>();

function normalizeForComparison(target: string): string {
  const normalized = path.normalize(target);
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

/**
 * Sets the active workspace root after canonicalizing symlinks.
 */
export function setWorkspaceRoot(dirPath: string): string {
  const realRoot = fs.realpathSync(dirPath);
  const stat = fs.statSync(realRoot);
  if (!stat.isDirectory()) {
    throw new Error('Workspace root must be a directory.');
  }
  authorizedRoot = realRoot;
  return realRoot;
}

export function getWorkspaceRoot(): string | null {
  return authorizedRoot;
}

/**
 * Explicitly authorizes a single file selected via native Open / Save-As dialog.
 */
export function authorizeStandaloneFile(filePath: string): string {
  const resolved = path.resolve(filePath);
  const canonical = fs.existsSync(resolved)
    ? fs.realpathSync(resolved)
    : path.join(fs.realpathSync(path.dirname(resolved)), path.basename(resolved));
  authorizedStandaloneFiles.add(normalizeForComparison(canonical));
  return canonical;
}

/**
 * Resolves a target path and guarantees it resides strictly inside the authorized workspace
 * or was explicitly selected via a native Open / Save-As dialog.
 */
export function assertWithinWorkspace(targetPath: string): string {
  if (typeof targetPath !== 'string' || targetPath.trim().length === 0) {
    throw new Error('Invalid file path.');
  }

  const candidate = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : authorizedRoot
      ? path.resolve(authorizedRoot, targetPath)
      : (() => {
          throw new Error('No workspace folder is currently open.');
        })();

  // Resolve symlinks on existing paths, or on parent directory for new files.
  let canonicalTarget: string;
  if (fs.existsSync(candidate)) {
    canonicalTarget = fs.realpathSync(candidate);
  } else {
    const parentDir = path.dirname(candidate);
    if (!fs.existsSync(parentDir)) {
      throw new Error('Target parent directory does not exist.');
    }
    canonicalTarget = path.join(fs.realpathSync(parentDir), path.basename(candidate));
  }

  const targetCmp = normalizeForComparison(canonicalTarget);
  if (authorizedStandaloneFiles.has(targetCmp)) {
    return canonicalTarget;
  }

  if (!authorizedRoot) {
    throw new Error('No workspace folder is currently open.');
  }

  const rootCmp = normalizeForComparison(authorizedRoot);
  const prefix = rootCmp.endsWith(path.sep) ? rootCmp : `${rootCmp}${path.sep}`;

  if (targetCmp !== rootCmp && !targetCmp.startsWith(prefix)) {
    throw new Error('Access denied: path escapes the active workspace.');
  }

  return canonicalTarget;
}

import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  File,
  FileCode2,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  Pencil,
  Trash2,
} from 'lucide-react';
import type { FileNode } from '@shared/types';

interface FileTreeItemProps {
  node: FileNode;
  depth: number;
  expandedPaths: Set<string>;
  loadingPaths: Set<string>;
  dirtyPaths: Set<string>;
  activeFilePath: string | null;
  selectedPath: string | null;
  renamingPath: string | null;
  onToggleDir: (node: FileNode) => void;
  onSelectFile: (node: FileNode) => void;
  onSelectNode: (node: FileNode) => void;
  onStartRename: (node: FileNode) => void;
  onConfirmRename: (node: FileNode, newName: string) => void;
  onCancelRename: () => void;
  onDeleteNode: (node: FileNode) => void;
}

function getFileIcon(name: string) {
  const lower = name.toLowerCase();
  if (lower.endsWith('.json') || lower.endsWith('.jsonc')) {
    return <FileJson className="h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />;
  }
  if (
    lower.endsWith('.ts') ||
    lower.endsWith('.tsx') ||
    lower.endsWith('.js') ||
    lower.endsWith('.jsx') ||
    lower.endsWith('.py') ||
    lower.endsWith('.rs') ||
    lower.endsWith('.go') ||
    lower.endsWith('.css') ||
    lower.endsWith('.html')
  ) {
    return <FileCode2 className="h-4 w-4 shrink-0 text-sky-400" aria-hidden="true" />;
  }
  if (lower.endsWith('.md') || lower.endsWith('.txt')) {
    return <FileText className="h-4 w-4 shrink-0 text-ide-muted" aria-hidden="true" />;
  }
  return <File className="h-4 w-4 shrink-0 text-ide-muted" aria-hidden="true" />;
}

export function FileTreeItem({
  node,
  depth,
  expandedPaths,
  loadingPaths,
  dirtyPaths,
  activeFilePath,
  selectedPath,
  renamingPath,
  onToggleDir,
  onSelectFile,
  onSelectNode,
  onStartRename,
  onConfirmRename,
  onCancelRename,
  onDeleteNode,
}: FileTreeItemProps) {
  const isExpanded = node.isDirectory && expandedPaths.has(node.path);
  const isLoading = node.isDirectory && loadingPaths.has(node.path);
  const isActive = !node.isDirectory && activeFilePath === node.path;
  const isSelected = selectedPath === node.path;
  const isDirty = !node.isDirectory && dirtyPaths.has(node.path);
  const isRenaming = renamingPath === node.path;

  const [renameValue, setRenameValue] = useState(node.name);
  const paddingLeft = 10 + depth * 14;

  const handleClick = () => {
    onSelectNode(node);
    if (node.isDirectory) {
      onToggleDir(node);
    } else {
      onSelectFile(node);
    }
  };

  return (
    <li
      role="treeitem"
      aria-expanded={node.isDirectory ? isExpanded : undefined}
      aria-selected={isActive || isSelected}
      className="select-none"
    >
      <div
        style={{ paddingLeft: `${paddingLeft}px` }}
        className={`group flex w-full items-center gap-1 pr-1.5 text-[13px] leading-5 transition-colors ${
          isActive || isSelected
            ? 'bg-ide-accent-muted text-ide-text font-medium'
            : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text'
        }`}
      >
        {isRenaming ? (
          <form
            className="flex flex-1 items-center gap-1.5 py-0.5"
            onSubmit={(e) => {
              e.preventDefault();
              onConfirmRename(node, renameValue);
            }}
          >
            {node.isDirectory ? (
              <Folder className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
            ) : (
              getFileIcon(node.name)
            )}
            <input
              type="text"
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onBlur={() => onCancelRename()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  onCancelRename();
                }
              }}
              aria-label={`Rename ${node.name}`}
              className="min-w-0 flex-1 rounded border border-ide-accent bg-ide-bg px-1.5 py-0.5 text-xs text-ide-text focus:outline-none"
            />
          </form>
        ) : (
          <>
            <button
              type="button"
              onClick={handleClick}
              className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
            >
              {node.isDirectory ? (
                <>
                  {isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-ide-muted" aria-hidden="true" />
                  ) : isExpanded ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ide-muted" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ide-muted" aria-hidden="true" />
                  )}
                  {isExpanded ? (
                    <FolderOpen className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
                  ) : (
                    <Folder className="h-4 w-4 shrink-0 text-blue-400/90" aria-hidden="true" />
                  )}
                </>
              ) : (
                <>
                  <span className="w-3.5 shrink-0" aria-hidden="true" />
                  {getFileIcon(node.name)}
                </>
              )}
              <span className="truncate">{node.name}</span>
              {isDirty && (
                <span className="ml-1 shrink-0 text-amber-400" aria-label="Modified">
                  •
                </span>
              )}
            </button>

            <div className="hidden shrink-0 items-center gap-0.5 group-hover:flex group-focus-within:flex">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenameValue(node.name);
                  onStartRename(node);
                }}
                aria-label={`Rename ${node.name}`}
                title="Rename"
                className="rounded p-0.5 text-ide-muted hover:bg-ide-active hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteNode(node);
                }}
                aria-label={`Delete ${node.name}`}
                title="Delete"
                className="rounded p-0.5 text-ide-muted hover:bg-ide-active hover:text-red-300 focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </>
        )}
      </div>

      {node.isDirectory && isExpanded && node.children && node.children.length > 0 && (
        <ul role="group">
          {node.children.map((child) => (
            <FileTreeItem
              key={child.path}
              node={child}
              depth={depth + 1}
              expandedPaths={expandedPaths}
              loadingPaths={loadingPaths}
              dirtyPaths={dirtyPaths}
              activeFilePath={activeFilePath}
              selectedPath={selectedPath}
              renamingPath={renamingPath}
              onToggleDir={onToggleDir}
              onSelectFile={onSelectFile}
              onSelectNode={onSelectNode}
              onStartRename={onStartRename}
              onConfirmRename={onConfirmRename}
              onCancelRename={onCancelRename}
              onDeleteNode={onDeleteNode}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

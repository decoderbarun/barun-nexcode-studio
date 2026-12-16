import type { FileNode } from '@shared/types';
import { FileTreeItem } from './FileTreeItem';

interface FileTreeProps {
  nodes: FileNode[];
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

export function FileTree({
  nodes,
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
}: FileTreeProps) {
  if (nodes.length === 0) {
    return (
      <div className="px-4 py-6 text-xs text-ide-subtle">
        This folder is empty.
      </div>
    );
  }

  return (
    <ul role="tree" aria-label="Workspace files" className="py-1">
      {nodes.map((node) => (
        <FileTreeItem
          key={node.path}
          node={node}
          depth={0}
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
  );
}

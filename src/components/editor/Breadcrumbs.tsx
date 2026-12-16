import { ChevronRight, FileCode2, Folder } from 'lucide-react';

interface BreadcrumbsProps {
  workspaceName: string | null;
  workspaceRoot: string | null;
  relativePath: string;
  onSelectFolder: (folderPath: string) => void;
  onSelectFile: () => void;
}

export function Breadcrumbs({
  workspaceName,
  workspaceRoot,
  relativePath,
  onSelectFolder,
  onSelectFile,
}: BreadcrumbsProps) {
  const parts = relativePath.split('/').filter(Boolean);
  if (parts.length === 0) return null;

  const sep = workspaceRoot && workspaceRoot.includes('\\') ? '\\' : '/';

  const buildFolderPath = (indexInclusive: number): string => {
    const sub = parts.slice(0, indexInclusive + 1).join(sep);
    if (!workspaceRoot) return sub;
    return workspaceRoot.endsWith(sep) ? `${workspaceRoot}${sub}` : `${workspaceRoot}${sep}${sub}`;
  };

  return (
    <nav
      aria-label="File Breadcrumbs"
      className="flex h-6 shrink-0 items-center gap-1 overflow-x-auto border-b border-ide-border/70 bg-ide-bg px-3 text-[11px] text-ide-muted"
    >
      {workspaceName && workspaceRoot && (
        <>
          <button
            type="button"
            onClick={() => onSelectFolder(workspaceRoot)}
            className="inline-flex shrink-0 items-center gap-1 rounded px-1 py-0.5 hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
          >
            <Folder className="h-3 w-3 text-blue-400" aria-hidden="true" />
            <span>{workspaceName}</span>
          </button>
          <ChevronRight className="h-3 w-3 shrink-0 text-ide-subtle" aria-hidden="true" />
        </>
      )}

      {parts.map((segment, index) => {
        const isLast = index === parts.length - 1;
        return (
          <div key={`${segment}-${index}`} className="flex shrink-0 items-center gap-1">
            {isLast ? (
              <button
                type="button"
                onClick={onSelectFile}
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 font-medium text-ide-text hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
              >
                <FileCode2 className="h-3 w-3 text-sky-400" aria-hidden="true" />
                <span>{segment}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSelectFolder(buildFolderPath(index))}
                  className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-ide-hover hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
                >
                  <span>{segment}</span>
                </button>
                <ChevronRight className="h-3 w-3 shrink-0 text-ide-subtle" aria-hidden="true" />
              </>
            )}
          </div>
        );
      })}
    </nav>
  );
}

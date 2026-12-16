import { Save, X } from 'lucide-react';
import type { EditorTab } from '@shared/types';

interface EditorTabsProps {
  tabs: EditorTab[];
  activeTabPath: string | null;
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
  onSaveActive: () => void;
}

export function EditorTabs({
  tabs,
  activeTabPath,
  onSelectTab,
  onCloseTab,
  onSaveActive,
}: EditorTabsProps) {
  const activeTab = tabs.find((t) => t.path === activeTabPath) ?? null;

  return (
    <div className="flex h-9 shrink-0 items-center justify-between border-b border-ide-border bg-ide-surface">
      <div
        role="tablist"
        aria-label="Open files"
        className="ide-scroller flex h-full flex-1 items-center overflow-x-auto"
      >
        {tabs.map((tab) => {
          const isActive = tab.path === activeTabPath;
          return (
            <div
              key={tab.path}
              className={`group flex h-full max-w-[220px] shrink-0 items-center border-r border-ide-border ${
                isActive
                  ? 'border-t-2 border-t-ide-accent bg-ide-bg text-ide-text'
                  : 'border-t-2 border-t-transparent bg-ide-surface text-ide-muted hover:bg-ide-hover hover:text-ide-text'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectTab(tab.path)}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    onCloseTab(tab.path);
                  }
                }}
                className="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-3 pr-1.5 text-xs focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ide-accent"
              >
                <span className="truncate">{tab.name}</span>
                {tab.isDirty && (
                  <span
                    className="shrink-0 text-sm leading-none text-amber-400"
                    aria-label="Unsaved changes"
                    title="Unsaved changes"
                  >
                    •
                  </span>
                )}
              </button>
              <button
                type="button"
                aria-label={`Close ${tab.name}`}
                onClick={() => onCloseTab(tab.path)}
                className={`mr-1.5 flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors hover:bg-ide-active focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent ${
                  isActive || tab.isDirty ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                }`}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {activeTab && (
        <div className="flex shrink-0 items-center border-l border-ide-border px-2">
          <button
            type="button"
            onClick={onSaveActive}
            disabled={!activeTab.isDirty}
            className={`inline-flex items-center gap-1.5 rounded px-2 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent ${
              activeTab.isDirty
                ? 'bg-ide-accent text-white hover:bg-ide-accent-hover'
                : 'text-ide-subtle opacity-60 cursor-default'
            }`}
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Save</span>
          </button>
        </div>
      )}
    </div>
  );
}

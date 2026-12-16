import { Blocks, Files, Search, Settings } from 'lucide-react';

export type ActivityView = 'explorer' | 'search' | 'extensions';

interface ActivityBarProps {
  activeView: ActivityView;
  isSidebarOpen: boolean;
  onSelectView: (view: ActivityView) => void;
  onOpenSettings: () => void;
}

const TOP_ITEMS: Array<{ id: ActivityView; label: string; icon: typeof Files }> = [
  { id: 'explorer', label: 'Explorer', icon: Files },
  { id: 'search', label: 'Global Search', icon: Search },
  { id: 'extensions', label: 'Extensions', icon: Blocks },
];

export function ActivityBar({
  activeView,
  isSidebarOpen,
  onSelectView,
  onOpenSettings,
}: ActivityBarProps) {
  return (
    <nav
      aria-label="Activity Bar"
      className="flex w-12 shrink-0 flex-col items-center justify-between border-r border-ide-border bg-[#0b0f14] py-2"
    >
      <div className="flex w-full flex-col items-center gap-1">
        {TOP_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = isSidebarOpen && activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-label={item.label}
              aria-pressed={isActive}
              title={item.label}
              className={`relative flex h-11 w-full items-center justify-center transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ide-accent ${
                isActive
                  ? 'text-ide-text'
                  : 'text-ide-subtle hover:text-ide-text'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-ide-accent"
                />
              )}
              <Icon className="h-5 w-5" aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <div className="flex w-full flex-col items-center">
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Settings"
          title="Settings"
          className="flex h-11 w-full items-center justify-center text-ide-subtle transition-colors hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ide-accent"
        >
          <Settings className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}

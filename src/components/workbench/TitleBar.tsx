import { useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  Copy,
  Minus,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Search,
  Square,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export interface MenuActionItem {
  id: string;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onSelect?: () => void;
  submenu?: MenuActionItem[];
}

export interface MenuSeparatorItem {
  type: 'separator';
}

export type MenuEntry = MenuActionItem | MenuSeparatorItem;

export interface TopMenuDefinition {
  id: string;
  label: string;
  items: MenuEntry[];
}

interface TitleBarProps {
  workspaceName: string | null;
  menus: TopMenuDefinition[];
  isSidebarOpen: boolean;
  isTerminalOpen: boolean;
  isAiOpen: boolean;
  onOpenCommandPalette: () => void;
  onToggleSidebar: () => void;
  onToggleTerminal: () => void;
  onToggleAi: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onCloseWindow: () => void;
  isMaximized: boolean;
}

function isSeparator(entry: MenuEntry): entry is MenuSeparatorItem {
  return 'type' in entry && entry.type === 'separator';
}

export function TitleBar({
  workspaceName,
  menus,
  isSidebarOpen,
  isTerminalOpen,
  isAiOpen,
  onOpenCommandPalette,
  onToggleSidebar,
  onToggleTerminal,
  onToggleAi,
  onMinimize,
  onToggleMaximize,
  onCloseWindow,
  isMaximized,
}: TitleBarProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [activeTriggerIdx, setActiveTriggerIdx] = useState(0);
  const [openSubmenuId, setOpenSubmenuId] = useState<string | null>(null);

  const barRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) {
        setOpenMenuId(null);
        setOpenSubmenuId(null);
      }
    };
    const onWindowBlur = () => {
      setOpenMenuId(null);
      setOpenSubmenuId(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && openMenuId) {
        event.preventDefault();
        setOpenMenuId(null);
        setOpenSubmenuId(null);
        triggerRefs.current[activeTriggerIdx]?.focus();
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenuId, activeTriggerIdx]);

  const moveTriggerFocus = (nextIdx: number, keepOpen: boolean) => {
    const wrapped = (nextIdx + menus.length) % menus.length;
    setActiveTriggerIdx(wrapped);
    setOpenSubmenuId(null);
    if (keepOpen) {
      setOpenMenuId(menus[wrapped].id);
    }
    triggerRefs.current[wrapped]?.focus({ preventScroll: true });
  };

  const focusFirstMenuItem = () => {
    window.requestAnimationFrame(() => {
      const firstBtn = menuPanelRef.current?.querySelector<HTMLButtonElement>(
        'button[role="menuitem"]:not([disabled])',
      );
      firstBtn?.focus({ preventScroll: true });
    });
  };

  const handleTriggerKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveTriggerFocus(idx + 1, openMenuId !== null);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveTriggerFocus(idx - 1, openMenuId !== null);
    } else if (event.key === 'ArrowDown' || event.key === 'Home') {
      event.preventDefault();
      setOpenMenuId(menus[idx].id);
      setOpenSubmenuId(null);
      focusFirstMenuItem();
    }
  };

  const handleMenuPanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(
      menuPanelRef.current?.querySelectorAll<HTMLButtonElement>(
        ':scope > button[role="menuitem"]:not([disabled]), :scope > div > button[role="menuitem"]:not([disabled])',
      ) ?? [],
    );
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      const next = items[(currentIdx + 1) % Math.max(1, items.length)];
      next?.focus({ preventScroll: true });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      const prev =
        items[(currentIdx - 1 + items.length) % Math.max(1, items.length)];
      prev?.focus({ preventScroll: true });
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveTriggerFocus(activeTriggerIdx + 1, true);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveTriggerFocus(activeTriggerIdx - 1, true);
    } else if (event.key === 'Tab') {
      setOpenMenuId(null);
      setOpenSubmenuId(null);
    }
  };

  const executeItem = (item: MenuActionItem) => {
    if (item.disabled || !item.onSelect) return;
    setOpenMenuId(null);
    setOpenSubmenuId(null);
    item.onSelect();
  };

  return (
    <header
      ref={barRef}
      className="titlebar-drag relative z-40 flex h-9 shrink-0 select-none items-center justify-between border-b border-ide-border bg-[#0b0f14] px-2"
    >
      {/* Left: App Icon + Native-Style Menu Bar */}
      <div className="titlebar-no-drag flex items-center gap-1">
        <div className="flex items-center gap-1.5 px-1.5" title="Barun NexCode Studio">
          <BrandLogo className="h-4 w-4" />
        </div>

        <nav aria-label="Application Menu">
          <div role="menubar" aria-label="IDE Commands" className="flex items-center">
            {menus.map((menu, idx) => {
              const isOpen = openMenuId === menu.id;
              return (
                <div key={menu.id} className="relative">
                  <button
                    ref={(el) => {
                      triggerRefs.current[idx] = el;
                    }}
                    type="button"
                    role="menuitem"
                    aria-haspopup="menu"
                    aria-expanded={isOpen}
                    tabIndex={activeTriggerIdx === idx ? 0 : -1}
                    onClick={() => {
                      setActiveTriggerIdx(idx);
                      setOpenSubmenuId(null);
                      setOpenMenuId((prev) => (prev === menu.id ? null : menu.id));
                    }}
                    onPointerEnter={() => {
                      if (openMenuId !== null && openMenuId !== menu.id) {
                        setActiveTriggerIdx(idx);
                        setOpenSubmenuId(null);
                        setOpenMenuId(menu.id);
                      }
                    }}
                    onKeyDown={(e) => handleTriggerKeyDown(e, idx)}
                    className={`rounded px-2 py-1 text-xs transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent ${
                      isOpen
                        ? 'bg-ide-active text-ide-text'
                        : 'text-ide-muted hover:bg-ide-hover hover:text-ide-text'
                    }`}
                  >
                    {menu.label}
                  </button>

                  {isOpen && (
                    <div
                      ref={menuPanelRef}
                      role="menu"
                      aria-label={menu.label}
                      onKeyDown={handleMenuPanelKeyDown}
                      className="absolute left-0 top-full mt-1 min-w-[240px] rounded-md border border-ide-border bg-ide-surface py-1 shadow-2xl"
                    >
                      {menu.items.map((entry, entryIdx) => {
                        if (isSeparator(entry)) {
                          return (
                            <div
                              key={`sep-${entryIdx}`}
                              role="separator"
                              className="my-1 border-t border-ide-border/80"
                            />
                          );
                        }

                        const hasSubmenu = Boolean(entry.submenu);
                        const submenuOpen = openSubmenuId === entry.id;

                        return (
                          <div
                            key={entry.id}
                            className="relative"
                            onPointerEnter={() => {
                              setOpenSubmenuId(hasSubmenu ? entry.id : null);
                            }}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              aria-haspopup={hasSubmenu ? 'menu' : undefined}
                              aria-expanded={hasSubmenu ? submenuOpen : undefined}
                              disabled={entry.disabled}
                              onClick={() => {
                                if (hasSubmenu) {
                                  setOpenSubmenuId((prev) =>
                                    prev === entry.id ? null : entry.id,
                                  );
                                } else {
                                  executeItem(entry);
                                }
                              }}
                              className="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-xs text-ide-text transition-colors hover:bg-ide-accent hover:text-white disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ide-text focus:bg-ide-accent focus:text-white focus:outline-none"
                            >
                              <span className="truncate">{entry.label}</span>
                              {hasSubmenu ? (
                                <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                              ) : entry.shortcut ? (
                                <span className="shrink-0 font-mono text-[10px] opacity-70">
                                  {entry.shortcut}
                                </span>
                              ) : null}
                            </button>

                            {hasSubmenu && submenuOpen && entry.submenu && (
                              <div
                                role="menu"
                                aria-label={entry.label}
                                className="absolute left-full top-0 ml-0.5 min-w-[260px] max-w-[340px] rounded-md border border-ide-border bg-ide-surface py-1 shadow-2xl"
                              >
                                {entry.submenu.map((sub) => (
                                  <button
                                    key={sub.id}
                                    type="button"
                                    role="menuitem"
                                    disabled={sub.disabled}
                                    onClick={() => executeItem(sub)}
                                    className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-xs text-ide-text transition-colors hover:bg-ide-accent hover:text-white disabled:cursor-not-allowed disabled:opacity-40 focus:bg-ide-accent focus:text-white focus:outline-none"
                                  >
                                    <span className="truncate">{sub.label}</span>
                                    {sub.shortcut && (
                                      <span className="shrink-0 font-mono text-[10px] opacity-70">
                                        {sub.shortcut}
                                      </span>
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Center: Command Palette Search Pill */}
      <button
        type="button"
        onClick={onOpenCommandPalette}
        aria-label="Open Command Palette"
        className="titlebar-no-drag hidden md:flex h-6 w-80 lg:w-96 items-center justify-center gap-2 rounded-md border border-ide-border/80 bg-ide-surface/90 px-3 text-xs text-ide-muted transition-colors hover:border-ide-accent/60 hover:bg-ide-elevated hover:text-ide-text focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent"
      >
        <Search className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span className="truncate">
          {workspaceName ? `${workspaceName} — Barun NexCode Studio` : 'Barun NexCode Studio'}
        </span>
        <kbd className="ml-auto rounded border border-ide-border bg-ide-bg px-1 py-0.2 font-mono text-[10px] text-ide-subtle">
          Ctrl+P
        </kbd>
      </button>

      {/* Right: Quick Panel Toggles & Window Controls */}
      <div className="titlebar-no-drag flex items-center gap-1">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label="Toggle Primary Sidebar"
          aria-pressed={isSidebarOpen}
          className={`rounded p-1 transition-colors hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent ${
            isSidebarOpen ? 'text-ide-text' : 'text-ide-subtle'
          }`}
        >
          <PanelLeft className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleTerminal}
          aria-label="Toggle Bottom Terminal"
          aria-pressed={isTerminalOpen}
          className={`rounded p-1 transition-colors hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent ${
            isTerminalOpen ? 'text-ide-text' : 'text-ide-subtle'
          }`}
        >
          <PanelBottom className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleAi}
          aria-label="Toggle AI Assistant"
          aria-pressed={isAiOpen}
          className={`rounded p-1 transition-colors hover:bg-ide-hover focus:outline-none focus-visible:ring-1 focus-visible:ring-ide-accent ${
            isAiOpen ? 'text-ide-accent' : 'text-ide-subtle'
          }`}
        >
          <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <div className="mx-1 h-4 w-px bg-ide-border/80" aria-hidden="true" />

        <button
          type="button"
          onClick={onMinimize}
          aria-label="Minimize window"
          className="flex h-7 w-8 items-center justify-center rounded text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none"
        >
          <Minus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onToggleMaximize}
          aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
          className="flex h-7 w-8 items-center justify-center rounded text-ide-muted transition-colors hover:bg-ide-hover hover:text-ide-text focus:outline-none"
        >
          {isMaximized ? (
            <Copy className="h-3 w-3" aria-hidden="true" />
          ) : (
            <Square className="h-3 w-3" aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          onClick={onCloseWindow}
          aria-label="Close window"
          className="flex h-7 w-8 items-center justify-center rounded text-ide-muted transition-colors hover:bg-red-600 hover:text-white focus:outline-none"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
}

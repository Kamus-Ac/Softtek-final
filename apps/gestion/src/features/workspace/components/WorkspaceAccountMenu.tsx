'use client';

import {
  ChevronDown,
  CircleHelp,
  LogOut,
  Mail,
  Settings,
  Store,
  UsersRound,
} from 'lucide-react';
import { useRef } from 'react';
import { labels } from '@/config/navigation';
import type { Tab } from '@/types/domain';
import type { Workspace } from '../hooks/use-workspace';

const accountIcons = {
  restaurants: Store,
  users: UsersRound,
  mail: Mail,
  settings: Settings,
};

export function isAccountTab(id: Tab): id is keyof typeof accountIcons {
  return Object.hasOwn(accountIcons, id);
}

const itemClass =
  'flex min-h-10 w-full items-center gap-3 rounded-md bg-transparent px-2.5 py-2 text-left text-sm text-ink hover:bg-subtle aria-[current=page]:bg-primary-fill aria-[current=page]:font-semibold aria-[current=page]:text-white';

export function WorkspaceAccountMenu({
  c,
  tabs,
  navigate,
  onToggle,
}: {
  c: Workspace;
  tabs: [Tab, string][];
  navigate: (id: Tab, section?: string) => void;
  onToggle: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const user = c.session!.user;
  const initials =
    user.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((word) => Array.from(word)[0])
      .join('')
      .toLocaleUpperCase('es') || '?';

  return (
    <>
      <button
        type="button"
        className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg bg-panel px-1.5 py-1 text-left hover:bg-subtle sm:px-2"
        popoverTarget="workspace-account"
        aria-controls="workspace-account"
        aria-label={'Menú de cuenta de ' + user.name}
        onClick={onToggle}
      >
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-full bg-selected text-xs font-semibold text-ink"
        >
          {initials}
        </span>
        <span className="hidden min-w-0 max-w-32 sm:grid">
          <span className="truncate text-xs font-semibold leading-4 text-ink">
            {user.name}
          </span>
          <span className="truncate text-[0.6875rem] leading-4 text-muted">
            {labels[user.role]}
          </span>
        </span>
        <ChevronDown className="size-3.5 shrink-0 text-muted" aria-hidden />
      </button>
      <div
        id="workspace-account"
        ref={panel}
        popover="auto"
        role="group"
        aria-label="Opciones de cuenta"
        className="fixed inset-auto top-[3.75rem] right-3 m-0 max-h-[calc(100dvh-4.5rem)] w-64 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl bg-panel p-1.5 text-ink shadow-lg sm:right-[max(1.5rem,calc((100vw-100rem)/2+1.5rem))]"
      >
        <div className="rounded-lg bg-subtle px-2.5 py-2.5">
          <div className="text-sm font-semibold wrap-break-word">
            {user.name}
          </div>
          <div className="mt-0.5 text-xs text-muted">{labels[user.role]}</div>
        </div>
        <ul className="m-0 list-none p-0 py-1">
          {Object.keys(accountIcons).map((id) => {
            const option = tabs.find(([tab]) => tab === id);
            if (!option || !isAccountTab(option[0])) return null;
            const [tab, label] = option;
            const Icon = accountIcons[tab];
            return (
              <li key={tab}>
                {tab === 'settings' && (
                  <button
                    type="button"
                    className={itemClass}
                    onClick={() => {
                      panel.current?.hidePopover();
                      navigate('settings', 'help');
                    }}
                  >
                    <CircleHelp
                      className="size-4 shrink-0 text-muted"
                      aria-hidden
                    />{' '}
                    Ayuda y soporte
                  </button>
                )}
                <button
                  type="button"
                  className={itemClass}
                  aria-current={c.tab === tab ? 'page' : undefined}
                  onClick={() => {
                    panel.current?.hidePopover();
                    navigate(tab);
                  }}
                >
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {label}
                </button>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          className="action-danger flex min-h-10 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-semibold"
          disabled={c.busy}
          onClick={() => {
            panel.current?.hidePopover();
            void c.run(c.logout);
          }}
        >
          <LogOut className="size-4 shrink-0" aria-hidden /> Cerrar sesión
        </button>
      </div>
    </>
  );
}

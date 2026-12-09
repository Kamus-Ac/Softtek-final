'use client';

import { useSyncExternalStore } from 'react';
import { themeKey } from '@/lib/appearance';

type Theme = 'system' | 'light' | 'dark';

function currentTheme(): Theme {
  const theme = document.documentElement.dataset.theme;
  return theme === 'light' || theme === 'dark' ? theme : 'system';
}

function applyTheme(theme: string | null) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  } else {
    delete document.documentElement.dataset.theme;
  }
}

function subscribe(listener: () => void) {
  const storageChanged = (event: StorageEvent) => {
    if (event.key === themeKey || event.key === null) {
      applyTheme(event.newValue);
      listener();
    }
  };
  window.addEventListener(themeKey, listener);
  window.addEventListener('storage', storageChanged);
  return () => {
    window.removeEventListener(themeKey, listener);
    window.removeEventListener('storage', storageChanged);
  };
}

export function ThemePreference() {
  const theme = useSyncExternalStore(subscribe, currentTheme, () => 'system');
  return (
    <label className="max-w-xs text-sm">
      <span className="font-medium">Tema</span>
      <select
        className="min-h-10 w-full"
        value={theme}
        onChange={(event) => {
          const next = event.target.value;
          applyTheme(next);
          try {
            localStorage.setItem(themeKey, next);
          } catch {
            // The preference still applies to this page if storage is unavailable.
          }
          window.dispatchEvent(new Event(themeKey));
        }}
      >
        <option value="system">Sistema</option>
        <option value="light">Claro</option>
        <option value="dark">Oscuro</option>
      </select>
    </label>
  );
}

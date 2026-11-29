import type { ReactNode } from "react";

export function EditorShell({ children }: { children: ReactNode }) {
  return <div className="space-y-3 px-4 py-4 sm:px-6">{children}</div>;
}

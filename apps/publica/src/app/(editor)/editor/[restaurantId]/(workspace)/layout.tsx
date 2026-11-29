import type { Metadata } from "next";
import { EditorShell } from "@/components/layout/EditorShell";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function EditorLayout({
  children,
}: LayoutProps<"/editor/[restaurantId]">) {
  return <EditorShell>{children}</EditorShell>;
}

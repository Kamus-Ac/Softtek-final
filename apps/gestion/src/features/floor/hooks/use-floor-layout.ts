'use client';
import { useEffect, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import type { FloorLayout } from '../types';
import { errorMessage } from '@/lib/format';

export function useFloorLayout(c: Workspace) {
  const key = c.rid + '/' + c.revision;
  const [result, setResult] = useState<{
    key: string;
    layout?: FloorLayout;
    error?: string;
  }>({ key: '' });
  const { api, base, offline } = c;
  useEffect(() => {
    const controller = new AbortController();
    if (offline) return () => controller.abort();
    void api
      .request<FloorLayout>(base + '/floor-layout', {
        signal: controller.signal,
        cache: 'no-store',
      })
      .then((layout) => {
        if (layout.schemaVersion !== 1 || !Array.isArray(layout.areas))
          throw new Error('Versión del plano no compatible.');
        if (!controller.signal.aborted) setResult({ key, layout });
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setResult((previous) => ({
            key,
            layout: previous.layout,
            error: errorMessage(error),
          }));
      });
    return () => controller.abort();
  }, [key, api, base, offline]);
  return { ...result, loading: !offline && key !== result.key };
}
